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

// testResetGoldPerLevel is the rate a priced reset is tested at: 5 gold a
// level, while the live rate is 0.
const testResetGoldPerLevel = 5

// memberToken is the bearer token the rig's member connected with.
const memberToken types.BearerToken = "the-members-token"

// priced has the rig's server charge testResetGoldPerLevel a level for a
// reset, from a purse of gold, as the member connected with memberToken.
func (r *spendRig) priced(t *testing.T, gold int64) *fakePurse {
	t.Helper()
	purse := newFakePurse(gold, func() int { return len(r.characters.resetCalls()) })
	r.server.mu.Lock()
	r.server.purse = purse
	r.server.resetPrice.set(func(level int32) int64 { return int64(level) * testResetGoldPerLevel })
	for _, record := range r.server.everyRecordOf(r.server.players[r.player.ID]) {
		record.Token = memberToken
	}
	r.server.mu.Unlock()
	return purse
}

// resetKey is the wallet key of the rig's character's reset resetID (U10).
func (r *spendRig) resetKey(resetID uuid.UUID) string {
	return "passive-reset:" + r.character.ID.String() + ":" + resetID.String()
}

// Acceptance: with a non-zero price, the debit is made once, as the member
// (their bearer token outgoing), keyed passive-reset:<character id>:<reset
// id>, before the reset; the reset only after it succeeds (U9–U11).
func TestResetPassiveTree_Priced_DebitsAsTheMemberBeforeTheReset(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	resetID := uuid.New()

	require.NoError(t, rig.reset(resetID, 20))

	debits := purse.callsOf("debit")
	require.Len(t, debits, 1)
	assert.Equal(t, int64(20), debits[0].amount)
	assert.Equal(t, rig.resetKey(resetID), debits[0].key)
	assert.Equal(t, []string{"Bearer " + string(memberToken)}, debits[0].auth)
	assert.Zero(t, debits[0].resetsBefore, "the debit comes before the reset")
	assert.Equal(t, []resetCall{{rig.player.ID, rig.character.ID, resetID}}, rig.characters.resetCalls())
	assert.Empty(t, purse.callsOf("credit"))
	assert.Equal(t, int64(80), purse.gold)
	assert.Empty(t, rig.recordRanks(t))
}

// Acceptance: price 0 makes no wallet call, a purse or not (U14).
func TestResetPassiveTree_PriceZero_MakesNoWalletCall(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
	purse := rig.priced(t, 100)
	rig.server.resetPrice.set(func(int32) int64 { return 0 })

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

			rig.sendReset(uuid.New(), 20)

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

		require.NoError(t, rig.reset(resetID, 20))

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

	rig.sendReset(resetID, 20)

	message, reason := rig.awaitResetRefusal(t)
	assert.Equal(t, "Could not reset. Your gold is returned.", message)
	assert.Equal(t, "refunded", reason)
	credits := purse.callsOf("credit")
	require.Len(t, credits, 1)
	assert.Equal(t, int64(20), credits[0].amount)
	assert.Equal(t, rig.resetKey(resetID), credits[0].key, "the debit's key")
	assert.Equal(t, []string{"Bearer " + string(memberToken)}, credits[0].auth)
	assert.Equal(t, int64(100), purse.gold, "given back")
	assert.Equal(t, held, rig.recordRanks(t))

	t.Run("the credit failing", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, held)
		purse := rig.priced(t, 100)
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })

		rig.sendReset(uuid.New(), 20)

		message, reason := rig.awaitResetRefusal(t)
		assert.Equal(t, "Could not reset. Try again.", message)
		assert.Equal(t, "failed", reason)
		assert.Len(t, purse.callsOf("credit"), 1, "never retried")
		assert.Equal(t, int64(80), purse.gold)
	})
}

// Acceptance: reset cleared = false after a debit: credited, the record
// emptied, refused "Nothing to unlearn."; the credit failing, "Could not
// reset. Try again.", the record emptied all the same (U15, U16).
func TestResetPassiveTree_Priced_AStaleRecordIsRefunded(t *testing.T) {
	for _, creditFails := range []bool{false, true} {
		t.Run(fmt.Sprintf("credit fails %v", creditFails), func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
			purse := rig.priced(t, 100)
			if creditFails {
				purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrNoWallet) })
			}
			rig.characters.set(func(f *fakeCharacters) {
				f.resetScripted = &types.PassiveReset{Applied: true, Cleared: false, Ranks: passivetree.Ranks{}}
			})

			err := rig.reset(uuid.New(), 20)

			message, reason := resetRefusalOf(err)
			if creditFails {
				assert.Equal(t, "Could not reset. Try again.", message)
				assert.Equal(t, "failed", reason)
			} else {
				assert.Equal(t, "Nothing to unlearn.", message)
				assert.Equal(t, "nothing_held", reason)
				assert.Equal(t, int64(100), purse.gold)
			}
			assert.Len(t, purse.callsOf("credit"), 1)
			assert.Empty(t, rig.recordRanks(t), "the record empties")
			assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
		})
	}
}

// Acceptance: reset outcome unknown after a debit: no credit (a refund of a
// reset that landed would be a free one), refused "Could not reset. Try
// again." (failed). Edge "character-service down or slow" (U15).
func TestResetPassiveTree_Priced_AResetOfUnknownOutcomeIsNotRefunded(t *testing.T) {
	held := warriorRanks(map[string]int{"r1": 1})
	rig := newSpendRig(t, "warrior", 4, held)
	purse := rig.priced(t, 100)
	rig.characters.set(func(f *fakeCharacters) { f.resetErr = errors.New("rpc error: code = Unavailable") })

	err := rig.reset(uuid.New(), 20)

	message, reason := resetRefusalOf(err)
	assert.Equal(t, "Could not reset. Try again.", message)
	assert.Equal(t, "failed", reason)
	assert.Empty(t, purse.callsOf("credit"))
	assert.Equal(t, int64(80), purse.gold)
	assert.Equal(t, held, rig.recordRanks(t))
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

	require.NoError(t, rig.reset(uuid.New(), 20))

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
	err := rig.server.ResetPassiveTree(ctx, rig.conn, uuid.New(), 20)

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
// U17). The second send is the player's re-send from the same card.
func TestResetPassiveTree_Priced_AReSentIDConverges(t *testing.T) {
	lost := fmt.Errorf("rpc error: code = Unavailable: %w", types.ErrWalletTransient)
	cases := []struct {
		name                       string
		lose                       func(rig *spendRig, purse *fakePurse)
		charged, applied, refunded int
		firstReason, secondReason  string
	}{
		{
			name:    "the debit's answer lost",
			lose:    func(_ *spendRig, p *fakePurse) { p.set(func(p *fakePurse) { p.debitLost = lost }) },
			charged: 1, applied: 1, refunded: 0,
			firstReason: "purse_unanswered",
		},
		{
			name: "the reset's answer lost",
			lose: func(rig *spendRig, _ *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetLost = errors.New("rpc error: code = DeadlineExceeded") })
			},
			charged: 1, applied: 1, refunded: 0,
			firstReason: "failed",
		},
		{
			name: "the credit's answer lost",
			lose: func(rig *spendRig, p *fakePurse) {
				rig.characters.set(func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) })
				p.set(func(p *fakePurse) { p.creditLost = lost })
			},
			charged: 1, applied: 0, refunded: 1,
			firstReason: "failed", secondReason: "refunded",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
			purse := rig.priced(t, 100)
			tc.lose(rig, purse)
			resetID := uuid.New()

			_, first := resetRefusalOf(rig.reset(resetID, 20))
			assert.Equal(t, tc.firstReason, first)
			err := rig.reset(resetID, 20)
			if tc.secondReason == "" {
				require.NoError(t, err, "the re-send completes it")
			} else {
				_, second := resetRefusalOf(err)
				assert.Equal(t, tc.secondReason, second)
			}

			assert.Equal(t, tc.charged, purse.charged(), "charged")
			assert.Equal(t, tc.applied, rig.characters.appliedResets(), "reset")
			assert.Equal(t, tc.refunded, purse.refunded(), "refunded")
			assert.Equal(t, int64(100-20*tc.charged+20*tc.refunded), purse.gold)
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
// order.
var resetLineFields = regexp.MustCompile(`msg="[^"]+" session_id=\S+ member_id=\S+ reset_id=\S+ character_id=\S+ level=\d+ price=\d+ stage=(\w+)`)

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
				_ = rig.reset(resetID, 20)
			}
			_ = rig.reset(other, 20)

			lines := resetLines(sink, resetID)
			assert.Equal(t, flow.stages, stagesOf(t, lines))
			for _, line := range lines {
				assert.Contains(t, line, "member_id="+rig.player.ID.String())
				assert.Contains(t, line, "character_id="+rig.character.ID.String())
				assert.Contains(t, line, "level=4 price=20")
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

		_ = rig.reset(resetID, 20)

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
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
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

	rig.sendReset(uuid.New(), 20)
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

// S1 (amended 2026-12-02, review): a refund that failed is retried by the
// same id re-sent, however the record moved since. At a price above 0 no
// "Nothing to unlearn." is decided before calling out: the debit (found
// taken), the reset (found recorded, cleared false as recorded) and the
// credit under the same key run again, so every re-send converges (U16).
func TestResetPassiveTree_Priced_AFailedRefundIsRetriedByTheSameID(t *testing.T) {
	t.Run("the credit fails, then lands on the re-send", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		rig.stale()
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		resetID := uuid.New()

		_, first := resetRefusalOf(rig.reset(resetID, 20))
		require.Equal(t, "failed", first)
		require.Empty(t, rig.recordRanks(t), "the record empties all the same")
		purse.set(func(p *fakePurse) { p.creditErr = nil })

		message, second := resetRefusalOf(rig.reset(resetID, 20))

		assert.Equal(t, "Nothing to unlearn.", message)
		assert.Equal(t, "nothing_held", second)
		assert.Len(t, purse.callsOf("credit"), 2, "the credit tried again")
		assert.Equal(t, 1, purse.charged(), "charged once")
		assert.Equal(t, 1, purse.refunded(), "refunded once")
		assert.Equal(t, int64(100), purse.gold)
	})

	t.Run("the record gained ranks before the re-send", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
		purse := rig.priced(t, 100)
		rig.stale()
		purse.set(func(p *fakePurse) { p.creditErr = fmt.Errorf("credit: %w", types.ErrWalletTransient) })
		resetID := uuid.New()
		_ = rig.reset(resetID, 20)
		purse.set(func(p *fakePurse) { p.creditErr = nil })
		// a spend in another tab
		require.NoError(t, rig.spend("warrior.r1", 1))

		_, reason := resetRefusalOf(rig.reset(resetID, 20))

		assert.Equal(t, "nothing_held", reason)
		assert.Equal(t, 1, purse.refunded(), "still refunded: the reset recorded cleared nothing")
		assert.Equal(t, int64(100), purse.gold)
		assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t), "the spend kept")
		assert.Equal(t, 1, rig.characters.appliedResets(), "reset once")
	})

	t.Run("a known id that cleared ranks is never refunded", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
		purse := rig.priced(t, 100)
		resetID := uuid.New()
		require.NoError(t, rig.reset(resetID, 20))
		require.NoError(t, rig.spend("warrior.r1", 1))

		require.NoError(t, rig.reset(resetID, 20), "a re-send of a reset that landed is a success")

		assert.Empty(t, purse.callsOf("credit"))
		assert.Equal(t, int64(80), purse.gold)
		assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t))
	})
}

// N3 (amended 2026-12-02, review): a line's level and its price are the
// server's price once known, never the client's word: a claimed price above
// a price of 0 logs at Debug, a claimed 0 under a price above 0 at Info.
func TestResetPassiveTree_TheServersPriceDecidesTheLog(t *testing.T) {
	t.Run("claimed above a price of 0", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1}))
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
		assert.Contains(t, lines[0], "level=4 price=20 ")
	})
}
