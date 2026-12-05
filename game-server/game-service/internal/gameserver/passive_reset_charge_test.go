package gameserver

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/metadata"
)

// FS-8RZ51 §Change: A reset at the Confessor U9–U20, U27, §Edge States,
// §API surface (debit, refund). I-8RZ51-27: the reset's charge.

// purseCall is one call the fake purse took.
type purseCall struct {
	op     string // "debit" or "credit"
	amount int64
	key    string
	// the bearer token the call went out with
	auth []string
	// how many resets character-service had been asked for when it came
	resetsBefore int
	// the call's context: done already, and how long it had left
	ctxErr   error
	deadline time.Duration
}

/**
* fakePurse is wallet-service's Debit and Credit as a reset reaches them,
* idempotent per key as wallet-service is: a key debited again answers
* applied false, and takes nothing (U13), a key credited again the same
* (U16).
**/
type fakePurse struct {
	mu       sync.Mutex
	gold     int64
	debited  map[string]bool
	credited map[string]bool
	calls    []purseCall
	// refuse every debit or credit with this error, nothing done
	debitErr, creditErr error
	// the next debit or credit lands and its answer is lost: this error
	// instead, once
	debitLost, creditLost error
	// what the debit's resetsBefore is read from
	resets func() int
	// holds every debit until the call's context is done, as a wallet that
	// never answers
	debitHang bool
}

func newFakePurse(gold int64, resets func() int) *fakePurse {
	return &fakePurse{gold: gold, debited: map[string]bool{}, credited: map[string]bool{}, resets: resets}
}

func (p *fakePurse) record(ctx context.Context, op string, amount int64, key string) {
	md, _ := metadata.FromOutgoingContext(ctx)
	call := purseCall{op: op, amount: amount, key: key, auth: md.Get("authorization"), ctxErr: ctx.Err()}
	if at, ok := ctx.Deadline(); ok {
		call.deadline = time.Until(at)
	}
	if p.resets != nil {
		call.resetsBefore = p.resets()
	}
	p.calls = append(p.calls, call)
}

func (p *fakePurse) Debit(ctx context.Context, amount int64, key string) (bool, error) {
	p.mu.Lock()
	p.record(ctx, "debit", amount, key)
	hang := p.debitHang
	p.mu.Unlock()
	if hang {
		<-ctx.Done()
		return false, fmt.Errorf("debit %d gold: %w: %w", amount, types.ErrWalletTransient, ctx.Err())
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	if p.debitErr != nil {
		return false, p.debitErr
	}
	applied := false
	if !p.debited[key] {
		if p.gold < amount {
			return false, fmt.Errorf("debit %d gold: %w", amount, types.ErrNotEnoughGold)
		}
		p.gold -= amount
		p.debited[key] = true
		applied = true
	}
	if lost := p.debitLost; lost != nil {
		p.debitLost = nil
		return false, lost
	}
	return applied, nil
}

func (p *fakePurse) Credit(ctx context.Context, amount int64, key string) (bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.record(ctx, "credit", amount, key)
	if p.creditErr != nil {
		return false, p.creditErr
	}
	applied := false
	if !p.credited[key] {
		p.gold += amount
		p.credited[key] = true
		applied = true
	}
	if lost := p.creditLost; lost != nil {
		p.creditLost = nil
		return false, lost
	}
	return applied, nil
}

// callsOf is every call of op the purse took.
func (p *fakePurse) callsOf(op string) []purseCall {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []purseCall
	for _, c := range p.calls {
		if c.op == op {
			out = append(out, c)
		}
	}
	return out
}

// charged and refunded are how many keys were debited and credited.
func (p *fakePurse) charged() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.debited)
}

func (p *fakePurse) refunded() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.credited)
}

func (p *fakePurse) set(change func(p *fakePurse)) {
	p.mu.Lock()
	defer p.mu.Unlock()
	change(p)
}

func (f *fakeCharacters) set(change func(f *fakeCharacters)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change(f)
}

func (f *fakeCharacters) appliedResets() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.resetsApplied
}

// memberToken is the bearer token the rig's member connected with.
const memberToken types.BearerToken = "the-members-token"

// priced gives the rig's server a purse of gold to charge a reset from, as
// the member connected with memberToken. The price is production's,
// passivetree.ResetPrice: one gold for every point held (§Change: Reset price
// by points spent P2).
func (r *spendRig) priced(t *testing.T, gold int64) *fakePurse {
	t.Helper()
	purse := newFakePurse(gold, func() int { return len(r.characters.resetCalls()) })
	r.server.mu.Lock()
	r.server.purse = purse
	for _, record := range r.server.everyRecordOf(r.server.players[r.player.ID]) {
		record.Token = memberToken
	}
	r.server.mu.Unlock()
	return purse
}

// free has the rig's server price every reset at 0, whatever is held: the
// reset alone, with no wallet (U14).
func (r *spendRig) free() *spendRig {
	r.server.resetPrice.set(func(passivetree.Ranks) int64 { return 0 })
	return r
}

// resetKey is the wallet key of the rig's character's reset resetID (U10).
func (r *spendRig) resetKey(resetID uuid.UUID) string {
	return "passive-reset:" + r.character.ID.String() + ":" + resetID.String()
}

// sevenPoints is a warrior holding seven points, the tree ability among
// them, by slot.
var sevenPoints = map[string]int{"r1": 1, "r2": 1, "ua1": 1, "m1": 1, "m2": 1, "t3": 1, "m3": 1}

// Acceptance: the debit is made once, as the member (their bearer token
// outgoing), keyed passive-reset:<character id>:<reset id>, before the reset;
// the reset only after it succeeds (U9–U11). With the production price
// function and 7 points held, the debit is 7 (§Change: Reset price by points
// spent P2, P7).
func TestResetPassiveTree_Priced_DebitsAsTheMemberBeforeTheReset(t *testing.T) {
	rig := newSpendRig(t, "warrior", 12, warriorRanks(sevenPoints))
	purse := rig.priced(t, 100)
	resetID := uuid.New()

	require.NoError(t, rig.reset(resetID, 7))

	debits := purse.callsOf("debit")
	require.Len(t, debits, 1)
	assert.Equal(t, int64(7), debits[0].amount)
	assert.Equal(t, rig.resetKey(resetID), debits[0].key)
	assert.Equal(t, []string{"Bearer " + string(memberToken)}, debits[0].auth)
	assert.Zero(t, debits[0].resetsBefore, "the debit comes before the reset")
	assert.Equal(t, []resetCall{{rig.player.ID, rig.character.ID, resetID}}, rig.characters.resetCalls())
	assert.Empty(t, purse.callsOf("credit"))
	assert.Equal(t, int64(93), purse.gold)
	assert.Empty(t, rig.recordRanks(t))
}

// Acceptance (P1, P3): the price follows the points, never the level: a
// specialization is a point like any other, and two characters of different
// levels holding the same ranks are charged the same.
func TestResetPassiveTree_Priced_ThePriceIsThePointsHeldAtAnyLevel(t *testing.T) {
	tests := []struct {
		name  string
		level int
		held  map[string]int
		price int64
	}{
		{"one point at level 4", 4, map[string]int{"r1": 1}, 1},
		{"one point at level 20", 20, map[string]int{"r1": 1}, 1},
		{"a specialization is one point", 20, map[string]int{"r1": 1, "t6b": 1}, 2},
		{"every rank of a node", 9, map[string]int{"r1": 1, "r2": 1, "ua1": 1, "t2a": 3}, 6},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", tc.level, warriorRanks(tc.held))
			purse := rig.priced(t, 100)

			_, reason := resetRefusalOf(rig.reset(uuid.New(), tc.price+1))
			assert.Equal(t, "price_changed", reason, "another price is not the server's")
			require.NoError(t, rig.reset(uuid.New(), tc.price))

			debits := purse.callsOf("debit")
			require.Len(t, debits, 1)
			assert.Equal(t, tc.price, debits[0].amount)
		})
	}
}

// Acceptance (P6): no rank held is refused "Nothing to unlearn."
// (nothing_held) with no wallet call and no reset call, at the production
// rate, whatever price is shown; so is the same id sent again after its
// reset landed (P9): nothing is charged or wiped twice.
func TestResetPassiveTree_Priced_NothingHeldIsRefusedBeforeAnyCall(t *testing.T) {
	for _, shown := range []int64{0, 1} {
		t.Run(fmt.Sprintf("never spent, shown %d", shown), func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 4, nil)
			purse := rig.priced(t, 100)

			message, reason := resetRefusalOf(rig.reset(uuid.New(), shown))

			assert.Equal(t, "Nothing to unlearn.", message)
			assert.Equal(t, "nothing_held", reason)
			assert.Empty(t, purse.callsOf("debit"))
			assert.Empty(t, rig.characters.resetCalls())
		})
	}

	// whatever the rate: a price function answering above 0 for no ranks
	// never meets the wallet either
	t.Run("at a price above 0", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, nil)
		purse := rig.priced(t, 100)
		rig.server.resetPrice.set(func(passivetree.Ranks) int64 { return 5 })

		message, reason := resetRefusalOf(rig.reset(uuid.New(), 5))

		assert.Equal(t, "Nothing to unlearn.", message)
		assert.Equal(t, "nothing_held", reason)
		assert.Empty(t, purse.callsOf("debit"))
		assert.Empty(t, rig.characters.resetCalls())
	})

	t.Run("a landed reset's id sent again", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		resetID := uuid.New()
		require.NoError(t, rig.reset(resetID, 1))

		message, reason := resetRefusalOf(rig.reset(resetID, 1))

		assert.Equal(t, "Nothing to unlearn.", message)
		assert.Equal(t, "nothing_held", reason)
		assert.Len(t, purse.callsOf("debit"), 1, "no second wallet call")
		assert.Empty(t, purse.callsOf("credit"))
		assert.Len(t, rig.characters.resetCalls(), 1, "no second reset call")
		assert.Equal(t, int64(99), purse.gold, "charged once")
	})
}

// Acceptance (P6, U14): ranks held under ids the tree no longer knows count
// no point but are not nothing: the reset runs at price 0 with no wallet
// call.
func TestResetPassiveTree_Priced_UnknownIDsAloneResetFree(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, passivetree.Ranks{"warrior.t1a": 2})
	purse := rig.priced(t, 100)

	require.NoError(t, rig.reset(uuid.New(), 0))

	assert.Empty(t, purse.callsOf("debit"))
	assert.Empty(t, purse.callsOf("credit"))
	assert.Len(t, rig.characters.resetCalls(), 1)
	assert.Empty(t, rig.recordRanks(t))
}

// Acceptance (P12, owner-accepted 2026-12-02): the debit's outcome unknown at
// N, a spend lands, the same id re-sent at the shown N: priced afresh, the
// price has changed, nothing is called. The first debit stays out, logged.
func TestResetPassiveTree_Priced_AReSendAfterASpendIsRefusedThePriceChanged(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	purse.set(func(p *fakePurse) { p.debitLost = fmt.Errorf("debit: %w", types.ErrWalletTransient) })
	resetID := uuid.New()
	_, first := resetRefusalOf(rig.reset(resetID, 1))
	require.Equal(t, "purse_unanswered", first)
	require.NoError(t, rig.spend("warrior.r2", 1))

	message, reason := resetRefusalOf(rig.reset(resetID, 1))

	assert.Equal(t, "The price has changed.", message)
	assert.Equal(t, "price_changed", reason)
	assert.Len(t, purse.callsOf("debit"), 1, "no wallet call")
	assert.Empty(t, purse.callsOf("credit"))
	assert.Empty(t, rig.characters.resetCalls(), "no reset call")
	assert.Equal(t, int64(99), purse.gold, "the first debit stays out")
	assert.Equal(t, warriorRanks(map[string]int{"r1": 1, "r2": 1}), rig.recordRanks(t))
}

// Acceptance: price 0 makes no wallet call, a purse or not (U14).
func TestResetPassiveTree_PriceZero_MakesNoWalletCall(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	rig.free()

	require.NoError(t, rig.reset(uuid.New(), 0))

	assert.Empty(t, purse.callsOf("debit"))
	assert.Empty(t, purse.callsOf("credit"))
	assert.Len(t, rig.characters.resetCalls(), 1)
}

// Acceptance: each answer of the debit (U13). Not enough gold, a definite
// non-debit and an unknown outcome reset nothing and credit nothing; already
// taken (applied false) lets the reset go ahead.
func TestResetPassiveTree_Priced_TheDebitsAnswers(t *testing.T) {
	refusals := []struct {
		name            string
		purseless       bool
		debitErr        error
		message, reason string
	}{
		{name: "not enough gold", debitErr: fmt.Errorf("debit: %w", types.ErrNotEnoughGold),
			message: "Your purse is too light for this penance.", reason: "not_enough_gold"},
		{name: "no wallet", debitErr: fmt.Errorf("debit: %w", types.ErrNoWallet),
			message: "Could not reset. Try again.", reason: "failed"},
		{name: "refused", debitErr: fmt.Errorf("debit: %w", types.ErrWalletRefused),
			message: "Could not reset. Try again.", reason: "failed"},
		{name: "none configured", purseless: true,
			message: "Could not reset. Try again.", reason: "failed"},
		{name: "transient", debitErr: fmt.Errorf("debit: %w", types.ErrWalletTransient),
			message: "Your purse did not answer. Try again.", reason: "purse_unanswered"},
		{name: "internal", debitErr: fmt.Errorf("debit: %w", errors.New("rpc error: code = Internal")),
			message: "Your purse did not answer. Try again.", reason: "purse_unanswered"},
	}
	for _, tc := range refusals {
		t.Run(tc.name, func(t *testing.T) {
			held := warriorRanks(map[string]int{"r1": 1})
			rig := newSpendRig(t, "warrior", 4, held)
			purse := rig.priced(t, 100)
			purse.set(func(p *fakePurse) { p.debitErr = tc.debitErr })
			if tc.purseless {
				rig.server.purse = nil
			}

			rig.sendReset(uuid.New(), 1)

			message, reason := rig.awaitResetRefusal(t)
			assert.Equal(t, tc.message, message)
			assert.Equal(t, tc.reason, reason)
			assert.Empty(t, rig.characters.resetCalls(), "no reset")
			assert.Empty(t, purse.callsOf("credit"), "no credit")
			assert.Equal(t, held, rig.recordRanks(t))
		})
	}

	t.Run("already taken", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		resetID := uuid.New()
		purse.set(func(p *fakePurse) { p.debited[rig.resetKey(resetID)] = true })

		require.NoError(t, rig.reset(resetID, 1))

		assert.Len(t, rig.characters.resetCalls(), 1, "the reset goes ahead")
		assert.Equal(t, int64(100), purse.gold, "nothing taken twice")
		assert.Empty(t, rig.recordRanks(t))
	})
}

// Acceptance: reset NotFound after a debit is credited under the same key, as
// the member, and refused "Could not reset. Your gold is returned."
// (refunded); the credit failing is refused "Could not reset. Try again."
// (failed). Edge "Character deleted mid-session" (U15, U16).
func TestResetPassiveTree_Priced_AResetNotFoundIsRefunded(t *testing.T) {
	held := warriorRanks(map[string]int{"r1": 1})
	rig := newSpendRig(t, "warrior", 4, held)
	purse := rig.priced(t, 100)
	rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
	resetID := uuid.New()

	rig.sendReset(resetID, 1)

	message, reason := rig.awaitResetRefusal(t)
	assert.Equal(t, "Could not reset. Your gold is returned.", message)
	assert.Equal(t, "refunded", reason)
	credits := purse.callsOf("credit")
	require.Len(t, credits, 1)
	assert.Equal(t, int64(1), credits[0].amount)
	assert.Equal(t, rig.resetKey(resetID), credits[0].key, "the debit's key")
	assert.Equal(t, []string{"Bearer " + string(memberToken)}, credits[0].auth)
	assert.Equal(t, int64(100), purse.gold, "given back")
	assert.Equal(t, held, rig.recordRanks(t))

	t.Run("the credit failing", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, held)
		purse := rig.priced(t, 100)
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })

		rig.sendReset(uuid.New(), 1)

		message, reason := rig.awaitResetRefusal(t)
		assert.Equal(t, "Could not reset. Try again.", message)
		assert.Equal(t, "failed", reason)
		assert.Len(t, purse.callsOf("credit"), 1, "never retried")
		assert.Equal(t, int64(99), purse.gold)
	})
}

// Acceptance (§Change: Reset price by points spent P10): reset cleared =
// false after a debit: the credit first. Landed, the record and the HUB body
// empty, refused "Nothing to unlearn.". Failed, they are left as they were,
// the Warn "charged but not reset" line, refused "Could not reset. Try
// again." (U15, U16).
func TestResetPassiveTree_Priced_AStaleRecordEmptiesOnlyOnceRefunded(t *testing.T) {
	stale := func(t *testing.T) (*spendRig, *fakePurse) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		rig.characters.set(func(f *fakeCharacters) {
			f.resetScripted = &types.PassiveReset{Applied: true, Cleared: false, Ranks: passivetree.Ranks{}}
		})
		return rig, purse
	}

	t.Run("the credit lands", func(t *testing.T) {
		rig, purse := stale(t)

		message, reason := resetRefusalOf(rig.reset(uuid.New(), 1))

		assert.Equal(t, "Nothing to unlearn.", message)
		assert.Equal(t, "nothing_held", reason)
		credits := purse.callsOf("credit")
		require.Len(t, credits, 1)
		assert.Equal(t, int64(1), credits[0].amount)
		assert.Equal(t, int64(100), purse.gold)
		assert.Empty(t, rig.recordRanks(t), "the record empties")
		assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
	})

	t.Run("the credit fails", func(t *testing.T) {
		held := warriorRanks(map[string]int{"r1": 1})
		rig, purse := stale(t)
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrNoWallet) })
		sink := captureLogs(t)
		resetID := uuid.New()

		message, reason := resetRefusalOf(rig.reset(resetID, 1))

		assert.Equal(t, "Could not reset. Try again.", message)
		assert.Equal(t, "failed", reason)
		assert.Len(t, purse.callsOf("credit"), 1, "never retried")
		assert.Equal(t, int64(99), purse.gold)
		assert.Equal(t, held, rig.recordRanks(t), "the record as it was")
		assert.Equal(t, held, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)), "the body as it was")
		warns := warnLinesWith(sink, "reset_id="+resetID.String())
		require.Len(t, warns, 1)
		assert.Contains(t, warns[0], `msg="Reset charged but not reset"`)
		assert.Contains(t, warns[0], "price=1")
	})
}

// Acceptance (P8): a send is priced once, before the debit, and the credit is
// that figure: a reset refused for certain after a debit of N is credited N,
// whatever the price function answers by then.
func TestResetPassiveTree_Priced_TheRefundIsTheAmountDebited(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	// the price moves under the send, between its debit and its credit
	rig.server.characters = &repricingNotFound{fakeCharacters: rig.characters, server: rig.server}

	message, reason := resetRefusalOf(rig.reset(uuid.New(), 1))

	assert.Equal(t, "Could not reset. Your gold is returned.", message)
	assert.Equal(t, "refunded", reason)
	debits, credits := purse.callsOf("debit"), purse.callsOf("credit")
	require.Len(t, debits, 1)
	require.Len(t, credits, 1)
	assert.Equal(t, int64(1), debits[0].amount)
	assert.Equal(t, debits[0].amount, credits[0].amount, "never priced again")
	assert.Equal(t, int64(100), purse.gold)
}

// repricingNotFound answers every reset NotFound, the server's price function
// changed first.
type repricingNotFound struct {
	*fakeCharacters
	server *Server
}

func (r *repricingNotFound) ResetPassiveRanks(_ context.Context, _, characterID, _ uuid.UUID) (types.PassiveReset, error) {
	r.server.resetPrice.set(func(passivetree.Ranks) int64 { return 999 })
	return types.PassiveReset{}, fmt.Errorf("reset %s: %w", characterID, types.ErrResetRefused)
}

// Acceptance: reset outcome unknown after a debit, the re-read still
// answering ranks or not answering: no credit (a refund of a reset that
// landed would be a free one), refused "Could not reset. Try again."
// (failed). Edge "character-service down or slow" (U15, P11).
func TestResetPassiveTree_Priced_AResetOfUnknownOutcomeIsNotRefunded(t *testing.T) {
	for _, reRead := range []string{"answering ranks", "not answering"} {
		t.Run("the re-read "+reRead, func(t *testing.T) {
			held := warriorRanks(map[string]int{"r1": 1})
			rig := newSpendRig(t, "warrior", 4, held)
			purse := rig.priced(t, 100)
			rig.characters.set(func(f *fakeCharacters) {
				f.resetErr = errors.New("rpc error: code = Unavailable")
				f.down = reRead == "not answering"
			})

			err := rig.reset(uuid.New(), 1)

			message, reason := resetRefusalOf(err)
			assert.Equal(t, "Could not reset. Try again.", message)
			assert.Equal(t, "failed", reason)
			assert.Empty(t, purse.callsOf("credit"))
			assert.Equal(t, int64(99), purse.gold)
			assert.Equal(t, held, rig.recordRanks(t))
		})
	}
}

// Acceptance (P11): reset outcome unknown after a debit, the re-read
// answering no rank: the reset landed. The send succeeds, the record and the
// HUB body are empty, nothing is credited, "Reset applied" carries
// resynced: true and the Warn "outcome unknown" line is written.
func TestResetPassiveTree_Priced_AnUnansweredResetFoundLandedIsASuccess(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	rig.characters.set(func(f *fakeCharacters) { f.resetLost = errors.New("rpc error: code = Unavailable") })
	sink := captureLogs(t)
	resetID := uuid.New()

	require.NoError(t, rig.reset(resetID, 1), "answered as a reset that landed")

	assert.Empty(t, purse.callsOf("credit"), "nothing credited")
	assert.Equal(t, int64(99), purse.gold)
	assert.Empty(t, rig.recordRanks(t))
	assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
	lines := resetLines(sink, resetID)
	assert.Equal(t, []string{"level=INFO charged", "level=WARN outcome_unknown", "level=INFO resynced", "level=INFO applied"},
		stagesOf(t, lines))
	require.NotEmpty(t, lines)
	assert.Contains(t, lines[len(lines)-1], `msg="Reset applied"`)
	assert.Contains(t, lines[len(lines)-1], "resynced=true")
	assert.Contains(t, strings.Join(lines, "\n"), `msg="Reset outcome unknown"`)
}

// Acceptance: reset applied = false after a debit, recorded as having cleared
// ranks, is a success with no credit; the record takes the ranks answered
// (U15, U26).
func TestResetPassiveTree_Priced_AResetAlreadyLandedIsASuccess(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
	purse := rig.priced(t, 100)
	answered := warriorRanks(map[string]int{"r1": 1})
	rig.characters.set(func(f *fakeCharacters) {
		f.resetScripted = &types.PassiveReset{Applied: false, Cleared: true, Ranks: answered}
	})

	require.NoError(t, rig.reset(uuid.New(), 2))

	assert.Empty(t, purse.callsOf("credit"))
	assert.Equal(t, answered, rig.recordRanks(t))
}

// Acceptance: the refund runs on its own context: a reset that used up its
// budget is still refunded (U16, U27).
func TestResetPassiveTree_Priced_TheRefundOutlivesTheResetsBudget(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	// held until the budget runs out, then answered NotFound: a definite
	// failure at the last moment
	notFound := &budgetSpentNotFound{fakeCharacters: rig.characters}
	rig.server.characters = notFound

	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	err := rig.server.ResetPassiveTree(ctx, rig.conn, uuid.New(), 1)

	_, reason := resetRefusalOf(err)
	assert.Equal(t, "refunded", reason)
	credits := purse.callsOf("credit")
	require.Len(t, credits, 1)
	assert.NoError(t, credits[0].ctxErr, "the refund's context is its own")
	assert.InDelta(t, resetRefundTimeout.Seconds(), credits[0].deadline.Seconds(), 0.5, "3 s of its own")
	assert.Equal(t, int64(100), purse.gold)
}

// budgetSpentNotFound answers every reset NotFound once its context is done.
type budgetSpentNotFound struct {
	*fakeCharacters
}

func (b *budgetSpentNotFound) ResetPassiveRanks(ctx context.Context, _, characterID, _ uuid.UUID) (types.PassiveReset, error) {
	<-ctx.Done()
	return types.PassiveReset{}, fmt.Errorf("reset %s: %w", characterID, types.ErrResetRefused)
}

// Acceptance: the same reset id sent twice, the first answer lost after each
// step in turn (debit, reset, credit), ends charged at most once, reset at
// most once, refunded at most once, the fakes holding their own dedup (U16,
// U17). The second send is the player's re-send from the same card, priced
// afresh, with nothing remembered of the first (P9): an empty reason is a
// send that succeeded.
func TestResetPassiveTree_Priced_AReSentIDConverges(t *testing.T) {
	lost := fmt.Errorf("rpc error: code = Unavailable: %w", types.ErrWalletTransient)
	cases := []struct {
		name string
		lose func(rig *spendRig, purse *fakePurse)
		// what is put right before the re-send
		mend                       func(rig *spendRig, purse *fakePurse)
		charged, applied, refunded int
		firstReason, secondReason  string
		// the re-send calls nothing: the reset is known landed by the record
		secondCallsNothing bool
		// the re-send makes no credit call
		secondCreditsNothing bool
	}{
		{
			name:    "the debit's answer lost",
			lose:    func(_ *spendRig, p *fakePurse) { p.set(func(p *fakePurse) { p.debitLost = lost }) },
			charged: 1, applied: 1, refunded: 0,
			firstReason: "purse_unanswered",
		},
		{
			name: "the reset's answer lost, found landed by the re-read",
			lose: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetLost = errors.New("rpc error: code = DeadlineExceeded") })
			},
			charged: 1, applied: 1, refunded: 0,
			secondReason: "nothing_held", secondCallsNothing: true,
		},
		{
			name: "the reset's answer lost, the re-read not answering",
			lose: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) {
					f.resetLost = errors.New("rpc error: code = DeadlineExceeded")
					f.down = true
				})
			},
			mend:    func(rig *spendRig, _ *fakePurse) { rig.characters.set(func(f *fakeCharacters) { f.down = false }) },
			charged: 1, applied: 1, refunded: 0,
			firstReason: "failed",
		},
		{
			name: "the reset unanswered and not landed, the re-read answering ranks",
			lose: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = errors.New("rpc error: code = Unavailable") })
			},
			mend:    func(rig *spendRig, _ *fakePurse) { rig.characters.set(func(f *fakeCharacters) { f.resetErr = nil }) },
			charged: 1, applied: 1, refunded: 0,
			firstReason: "failed",
		},
		{
			name: "the credit's answer lost",
			lose: func(rig *spendRig, p *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
				p.set(func(p *fakePurse) { p.creditLost = lost })
			},
			// the credit landed unheard; the re-send's debit takes nothing, so
			// its refused reset is not credited again (S1, review): refunded
			// once, and never told so
			charged: 1, applied: 0, refunded: 1,
			firstReason: "failed", secondReason: "failed", secondCreditsNothing: true,
		},
	}
	reasonOf := func(err error) string {
		if err == nil {
			return ""
		}
		_, reason := resetRefusalOf(err)
		return reason
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
			purse := rig.priced(t, 100)
			tc.lose(rig, purse)
			resetID := uuid.New()

			assert.Equal(t, tc.firstReason, reasonOf(rig.reset(resetID, 2)), "the first send")
			if tc.mend != nil {
				tc.mend(rig, purse)
			}
			walletCalls, resetCalls := len(purse.callsOf("debit"))+len(purse.callsOf("credit")), len(rig.characters.resetCalls())
			assert.Equal(t, tc.secondReason, reasonOf(rig.reset(resetID, 2)), "the re-send")

			if tc.secondCreditsNothing {
				assert.Len(t, purse.callsOf("credit"), 1, "the first send's credit alone")
			}
			if tc.secondCallsNothing {
				assert.Equal(t, walletCalls, len(purse.callsOf("debit"))+len(purse.callsOf("credit")), "no wallet call")
				assert.Len(t, rig.characters.resetCalls(), resetCalls, "no reset call")
			}
			assert.Equal(t, tc.charged, purse.charged(), "charged")
			assert.Equal(t, tc.applied, rig.characters.appliedResets(), "reset")
			assert.Equal(t, tc.refunded, purse.refunded(), "refunded")
			assert.Equal(t, int64(100-2*tc.charged+2*tc.refunded), purse.gold)
			assert.Equal(t, rig.characters.heldRanks(rig.player.ID, rig.character.ID), rig.recordRanks(t),
				"the record ends equal to character-service")
		})
	}
}

// resetLines is every captured log line carrying resetID.
func resetLines(sink *lockedLog, resetID uuid.UUID) []string {
	var out []string
	for _, line := range strings.Split(sink.String(), "\n") {
		if strings.Contains(line, "reset_id="+resetID.String()) {
			out = append(out, line)
		}
	}
	return out
}

// resetLineFields are U20's fields first on every line, in the merchant's
// order, then points, the points the price was worked out from (P13).
var resetLineFields = regexp.MustCompile(`msg="[^"]+" session_id=\S+ member_id=\S+ reset_id=\S+ character_id=\S+ level=\d+ price=\d+ stage=(\w+) points=\d+`)

// stagesOf is each line's level and stage, after checking its fields lead.
func stagesOf(t *testing.T, lines []string) []string {
	t.Helper()
	var out []string
	for _, line := range lines {
		match := resetLineFields.FindStringSubmatch(line)
		require.NotNil(t, match, "U20's fields first, in order: %s", line)
		level := strings.Fields(line)[1]
		out = append(out, level+" "+match[1])
	}
	return out
}

// Acceptance (U20): the captured log of one priced reset, end to end, found
// line by line by its reset_id, its fields first in the merchant's order, the
// money stages at Info and the two Warns; no line carries the bearer token.
func TestResetPassiveTree_Priced_EveryStageIsLoggedByItsResetID(t *testing.T) {
	flows := []struct {
		name   string
		setup  func(rig *spendRig, purse *fakePurse)
		sends  int
		stages []string
	}{
		{
			name:   "charged, applied",
			setup:  func(*spendRig, *fakePurse) {},
			sends:  1,
			stages: []string{"level=INFO charged", "level=INFO applied"},
		},
		{
			name: "charged, refunded, refused",
			setup: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
			},
			sends:  1,
			stages: []string{"level=INFO charged", "level=INFO refunded", "level=INFO refused"},
		},
		{
			name: "unknown, re-sent, applied",
			setup: func(_ *spendRig, p *fakePurse) {
				p.set(func(p *fakePurse) { p.debitLost = fmt.Errorf("debit: %w", types.ErrWalletTransient) })
			},
			sends: 2,
			stages: []string{"level=WARN outcome_unknown", "level=INFO refused",
				"level=INFO resent", "level=INFO applied"},
		},
		{
			name: "charged, the reset unknown, refused",
			setup: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = errors.New("rpc error: code = Unavailable") })
			},
			sends:  1,
			stages: []string{"level=INFO charged", "level=WARN outcome_unknown", "level=INFO resynced", "level=INFO refused"},
		},
		{
			name: "charged, charged but not reset, refused",
			setup: func(rig *spendRig, p *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
				p.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
			},
			sends:  1,
			stages: []string{"level=INFO charged", "level=WARN charged_not_reset", "level=INFO refused"},
		},
	}
	for _, flow := range flows {
		t.Run(flow.name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
			purse := rig.priced(t, 100)
			flow.setup(rig, purse)
			sink := captureLogs(t)
			resetID, other := uuid.New(), uuid.New()

			for range flow.sends {
				_ = rig.reset(resetID, 1)
			}
			_ = rig.reset(other, 1)

			lines := resetLines(sink, resetID)
			assert.Equal(t, flow.stages, stagesOf(t, lines))
			for _, line := range lines {
				assert.Contains(t, line, "member_id="+rig.player.ID.String())
				assert.Contains(t, line, "character_id="+rig.character.ID.String())
				assert.Contains(t, line, "level=4 price=1 stage=")
				assert.Contains(t, line, " points=1")
			}
			assert.NotContains(t, sink.String(), string(memberToken), "never the bearer token")
		})
	}

	t.Run("what support needs on the Warns", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		sink := captureLogs(t)
		resetID := uuid.New()

		_ = rig.reset(resetID, 1)

		warns := warnLinesWith(sink, "reset_id="+resetID.String())
		require.Len(t, warns, 1)
		assert.Contains(t, warns[0], `msg="Reset charged but not reset"`)
		assert.Contains(t, warns[0], "why=")
		assert.Contains(t, warns[0], "error=")
	})
}

// Acceptance (U20): a reset at price 0 writes only applied or refused, at
// Debug, and no money stage.
func TestResetPassiveTree_PriceZero_LogsAtDebugOnly(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1})).free()
	sink := captureLogs(t)
	applied, refused := uuid.New(), uuid.New()

	require.NoError(t, rig.reset(applied, 0))
	_ = rig.reset(refused, 0)

	assert.Equal(t, []string{"level=DEBUG applied"}, stagesOf(t, resetLines(sink, applied)))
	assert.Equal(t, []string{"level=DEBUG refused"}, stagesOf(t, resetLines(sink, refused)))
}

// Acceptance: the reset runs off the loop: a wallet that does not answer does
// not delay another connection's messages (U27), and it is answered as an
// unknown outcome when the budget runs out.
func TestResetPassiveTree_Priced_ASlowWalletRunsOffTheLoop(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	purse.set(func(p *fakePurse) { p.debitHang = true })

	rig.sendReset(uuid.New(), 1)
	require.Eventually(t, func() bool { return len(purse.callsOf("debit")) == 1 }, forfeitSettle, 5*time.Millisecond)

	other := &websocket.Conn{}
	registerTestConn(rig.server, other, &types.Player{ID: uuid.New(), Username: "Kaelen"})
	otherInbox := startSoloListen(t, rig.server, other)
	rig.server.serverChan <- types.ClientPackage{Conn: other, Message: types.Message{Action: string(constants.ActionLeaveRun)}}

	_, answered := otherInbox.awaitWithin(time.Second, string(constants.ActionLeaveRun))
	assert.True(t, answered, "the loop is held by the reset's debit")
	assert.Empty(t, rig.characters.resetCalls())
}

// The pod's wallet client reaches the server as its purse (U18).
func TestWithResetPurse_GivesTheServerItsPurse(t *testing.T) {
	purse := newFakePurse(0, nil)

	server := bootedServer(t, WithResetPurse(purse))

	assert.Same(t, purse, server.purse)
	assert.Nil(t, bootedServer(t).purse, "none unless given")
}

// stale has character-service hold nothing for the rig's character while the
// record still holds its ranks: a record gone stale (U15).
func (r *spendRig) stale() {
	r.characters.set(func(f *fakeCharacters) {
		character := f.owned[r.player.ID][r.character.ID]
		character.PassiveRanks = passivetree.Ranks{}
		f.owned[r.player.ID][r.character.ID] = character
	})
}

// P10 (§Change: Reset price by points spent; it replaces S1's rule, amended
// 2026-12-02): a stale record's refund that failed is retried by the same id
// re-sent, with nothing remembered between the sends. The record keeps its
// ranks until the credit lands, so the re-send is priced the same: the debit
// (found taken), the reset (found recorded, cleared false as recorded) and
// the credit under the same key run again, and only then the record empties.
func TestResetPassiveTree_Priced_AFailedRefundIsRetriedByTheSameID(t *testing.T) {
	t.Run("the credit fails, then lands on the re-send", func(t *testing.T) {
		held := warriorRanks(map[string]int{"r1": 1})
		rig := newSpendRig(t, "warrior", 4, held)
		purse := rig.priced(t, 100)
		rig.stale()
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		resetID := uuid.New()

		_, first := resetRefusalOf(rig.reset(resetID, 1))
		require.Equal(t, "failed", first)
		require.Equal(t, held, rig.recordRanks(t), "the record keeps its ranks until the refund lands")
		require.Equal(t, held, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
		require.Equal(t, int64(99), purse.gold)
		purse.set(func(p *fakePurse) { p.creditErr = nil })

		message, second := resetRefusalOf(rig.reset(resetID, 1))

		assert.Equal(t, "Nothing to unlearn.", message)
		assert.Equal(t, "nothing_held", second)
		debits, credits := purse.callsOf("debit"), purse.callsOf("credit")
		require.Len(t, debits, 2, "the debit found taken")
		require.Len(t, credits, 2, "the credit tried again")
		assert.Equal(t, int64(1), credits[1].amount, "the amount debited")
		assert.Equal(t, rig.resetKey(resetID), credits[1].key)
		assert.Equal(t, 1, purse.charged(), "charged once")
		assert.Equal(t, 1, purse.refunded(), "refunded once")
		assert.Equal(t, int64(100), purse.gold)
		assert.Equal(t, 1, rig.characters.appliedResets(), "the reset found recorded")
		assert.Empty(t, rig.recordRanks(t), "the record empties once refunded")
		assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
	})

	// Edge "A modded client replays an old reset id whose reset landed": the
	// honest card's price is stale and refused; at the new price the debit is
	// found taken and character-service answers the known id, wiping nothing.
	t.Run("a known id that cleared ranks is never refunded", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
		purse := rig.priced(t, 100)
		resetID := uuid.New()
		require.NoError(t, rig.reset(resetID, 2))
		require.NoError(t, rig.spend("warrior.r1", 1))

		_, stale := resetRefusalOf(rig.reset(resetID, 2))
		assert.Equal(t, "price_changed", stale, "the card's old price")
		require.NoError(t, rig.reset(resetID, 1), "a re-send of a reset that landed is a success")

		assert.Empty(t, purse.callsOf("credit"))
		assert.Equal(t, int64(98), purse.gold, "no gold moves")
		assert.Equal(t, 1, rig.characters.appliedResets(), "no rank wiped")
		assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t))
	})
}

// S1 (amended 2026-12-02, review of §Change: Reset price by points spent): a
// reset refused for certain is refunded only when this send's own debit took
// the gold. An old id whose reset landed and was paid for, re-sent with ranks
// held now while character-service refuses the reset (the character deleted
// under a body still seated), finds its debit already taken: nothing is
// credited, it is refused "Could not reset. Try again." (failed), and one
// Warn line says so for support.
func TestResetPassiveTree_Priced_ARefusedReSendThatDebitedNothingIsNotRefunded(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
	purse := rig.priced(t, 100)
	resetID := uuid.New()
	require.NoError(t, rig.reset(resetID, 2), "the reset lands, paid for")
	require.NoError(t, rig.spend("warrior.r1", 1))
	held := warriorRanks(map[string]int{"r1": 1})
	rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
	sink := captureLogs(t)

	message, reason := resetRefusalOf(rig.reset(resetID, 1))

	assert.Equal(t, "Could not reset. Try again.", message)
	assert.Equal(t, "failed", reason)
	assert.Empty(t, purse.callsOf("credit"), "no credit with no debit of this send behind it")
	assert.Equal(t, int64(98), purse.gold, "no gold moves")
	assert.Equal(t, held, rig.recordRanks(t))
	lines := resetLines(sink, resetID)
	assert.Equal(t, []string{"level=INFO resent", "level=WARN refused_not_refunded", "level=INFO refused"}, stagesOf(t, lines))
	warns := warnLinesWith(sink, "reset_id="+resetID.String())
	require.Len(t, warns, 1)
	assert.Contains(t, warns[0], `msg="Reset refused on a re-sent id, not refunded"`)
	assert.Contains(t, warns[0], "price=1 stage=refused_not_refunded points=1")
	assert.Contains(t, warns[0], "why=")
	assert.Contains(t, warns[0], "reset_error=")
}

// N3 (amended 2026-12-02, review): a line's level and its price are the
// server's price once known, never the client's word: a claimed price above
// a price of 0 logs at Debug, a claimed 0 under a price above 0 at Info.
func TestResetPassiveTree_TheServersPriceDecidesTheLog(t *testing.T) {
	t.Run("claimed above a price of 0", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1})).free()
		sink := captureLogs(t)
		resetID := uuid.New()

		_ = rig.reset(resetID, 999)

		lines := resetLines(sink, resetID)
		assert.Equal(t, []string{"level=DEBUG refused"}, stagesOf(t, lines))
		require.Len(t, lines, 1)
		assert.Contains(t, lines[0], "level=4 price=0 ")
	})

	t.Run("claimed 0 under a price above 0", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		rig.priced(t, 100)
		sink := captureLogs(t)
		resetID := uuid.New()

		_ = rig.reset(resetID, 0)

		lines := resetLines(sink, resetID)
		assert.Equal(t, []string{"level=INFO refused"}, stagesOf(t, lines))
		require.Len(t, lines, 1)
		assert.Contains(t, lines[0], "level=4 price=1 ")
	})
}
