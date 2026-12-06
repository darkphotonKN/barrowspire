package game

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/metadata"
)

// debitCall is one call the fake wallet took.
type debitCall struct {
	key    string
	amount int64
	auth   []string
	// traced is the trace value the call's context carried, if any
	traced any
}

// traceKey is a context value standing in for tracing's, carried from the
// server's context into each debit.
type traceKey struct{}

/**
* fakeWallet is wallet-service's debit as a test drives it: it records every
* call's key, amount and forwarded token, and answers each with answer(n), n
* counted from 0 (nil: paid). With gate set, every call blocks until the gate
* is closed or the call's context ends.
**/
type fakeWallet struct {
	mu     sync.Mutex
	calls  []debitCall
	answer func(n int) error
	gate   chan struct{}
}

func (f *fakeWallet) Debit(ctx context.Context, amount int64, key string) (bool, error) {
	md, _ := metadata.FromOutgoingContext(ctx)
	f.mu.Lock()
	n := len(f.calls)
	f.calls = append(f.calls, debitCall{key: key, amount: amount, auth: md.Get("authorization"), traced: ctx.Value(traceKey{})})
	f.mu.Unlock()

	if f.gate != nil {
		select {
		case <-f.gate:
		case <-ctx.Done():
			return false, fmt.Errorf("%w: %w", types.ErrWalletTransient, ctx.Err())
		}
	}
	if f.answer != nil {
		if err := f.answer(n); err != nil {
			return false, err
		}
	}
	return true, nil
}

func (f *fakeWallet) taken() []debitCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]debitCall(nil), f.calls...)
}

// shop is a merchant's floor with one delver standing beside him, the floor
// cleared of monsters, a fake wallet and the delver's token held.
type shop struct {
	s        *Session
	sender   *recordingSender
	wallet   *fakeWallet
	buyer    uuid.UUID
	merchant *ecs.Entity
	wares    *components.MerchantComponent
}

const buyerToken = "the-buyers-token"

func newShop(t *testing.T, delvers int) *shop {
	t.Helper()
	return newShopOffering(t, delvers, 0)
}

// newShopOffering is newShop whose merchant offers the tome at tomeChance.
func newShopOffering(t *testing.T, delvers int, tomeChance float64) *shop {
	t.Helper()
	s, ids := merchantRun(t, 6, delvers, 5, tomeChance)
	for _, m := range monstersInWorld(s.EntityManager) {
		s.EntityManager.RemoveEntity(m.ID)
	}
	wallet := &fakeWallet{}
	s.UseWallet(context.Background(), wallet)
	s.purchaseRetry = purchaseRetry{budget: 2 * time.Second, first: time.Millisecond, most: 5 * time.Millisecond}
	merchant, wares := theMerchant(t, s)
	at := transformOf(t, merchant)
	for i, id := range ids {
		s.KeepToken(id, types.BearerToken(fmt.Sprintf("%s-%d", buyerToken, i)))
		body := transformOf(t, delverEntity(t, s, id))
		body.X, body.Y = at.X+float64(10*(i+1)), at.Y
	}
	s.KeepToken(ids[0], buyerToken)
	return &shop{s: s, sender: s.sender.(*recordingSender), wallet: wallet, buyer: ids[0], merchant: merchant, wares: wares}
}

// buyReplies are the buy replies sent to member.
func (sh *shop) buyReplies(member uuid.UUID) []map[string]interface{} {
	var replies []map[string]interface{}
	for _, m := range sh.sender.to(member) {
		if m.Action == string(constants.ActionBuy) {
			replies = append(replies, m.Payload)
		}
	}
	return replies
}

// settleUntil ticks until done holds, failing after a second.
func (sh *shop) settleUntil(t *testing.T, what string, done func() bool) {
	t.Helper()
	require.Eventually(t, func() bool {
		tick(sh.s)
		return done()
	}, 2*time.Second, time.Millisecond, what)
}

// replied ticks until member has n buy replies, and returns the last.
func (sh *shop) replied(t *testing.T, member uuid.UUID, n int) map[string]interface{} {
	t.Helper()
	sh.settleUntil(t, "the buy is answered", func() bool { return len(sh.buyReplies(member)) >= n })
	replies := sh.buyReplies(member)
	return replies[n-1]
}

func (sh *shop) bag(t *testing.T, member uuid.UUID) []uuid.UUID {
	t.Helper()
	bag, ok := bagOf(delverEntity(t, sh.s, member))
	require.True(t, ok)
	return bag.ItemIDs
}

// FS-9JV5K §B R7-R10 (the TDD seed): a buy for a ware with stock reserves it
// on the tick (left drops by one) and calls the debit, as the buyer, with
// purchase:<run>:<member>:1; a later tick grants the potion as an unsafe find
// on the end of the bag and replies { success: true, ware }.
func TestBuy_ReservesDebitsAsTheBuyerAndGrantsOnALaterTick(t *testing.T) {
	sh := newShop(t, 1)
	potion := sh.wares.Ware(components.WareGreaterHealthPotion)
	bagBefore := len(sh.bag(t, sh.buyer))

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	assert.Equal(t, MerchantGreaterPotionStock-1, potion.Left, "reserved on the tick")

	reply := sh.replied(t, sh.buyer, 1)
	assert.Equal(t, map[string]interface{}{"success": true, "ware": "greater_health_potion"}, reply)
	calls := sh.wallet.taken()
	require.Len(t, calls, 1)
	assert.Equal(t, fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, sh.buyer), calls[0].key)
	assert.Equal(t, MerchantGreaterPotionPrice, calls[0].amount)
	assert.Equal(t, []string{"Bearer " + buyerToken}, calls[0].auth)

	bag := sh.bag(t, sh.buyer)
	require.Len(t, bag, bagBefore+1)
	item := itemOf(t, sh.s, bag[len(bag)-1])
	assert.Equal(t, "Greater Heal Potion", item.Name)
	assert.True(t, item.Unsafe, "a bought ware is an unsafe find")
	assert.Equal(t, MerchantGreaterPotionStock-1, potion.Left, "the reserve is a sale")
}

// FS-9JV5K §Change: Pouch and potion sizes at the merchant P1-P2: a bought
// potion is its size's template at Normal, item level 1, no level needed,
// carrying the size's heal percent, so it drinks as any potion of its size;
// its price is debited.
func TestBuy_APotionSize_GrantedAtNormalWithItsHealPercent(t *testing.T) {
	tests := []struct {
		ware    components.WareKind
		name    string
		price   int64
		percent int
	}{
		{components.WareGreaterHealthPotion, "Greater Heal Potion", 60, 30},
		{components.WareSuperiorHealthPotion, "Superior Heal Potion", 120, 50},
	}
	for _, tt := range tests {
		t.Run(string(tt.ware), func(t *testing.T) {
			sh := newShop(t, 1)

			sh.s.buy(sh.buyer, sh.merchant.ID, tt.ware)

			assert.Equal(t, map[string]interface{}{"success": true, "ware": string(tt.ware)}, sh.replied(t, sh.buyer, 1))
			calls := sh.wallet.taken()
			require.Len(t, calls, 1)
			assert.Equal(t, tt.price, calls[0].amount)
			bag := sh.bag(t, sh.buyer)
			item := itemOf(t, sh.s, bag[len(bag)-1])
			assert.Equal(t, tt.name, item.Name)
			assert.Equal(t, rarityNormal, item.RarityCode)
			assert.Equal(t, 1, item.ItemLevel)
			assert.Equal(t, 1, item.RequiredLevel)
			assert.Equal(t, tt.percent, item.HealPercent)
		})
	}
}

// FS-9JV5K §Change: The Restoring Draught D2: the draught is bought as any bag
// ware: 50 gold debited, one reserved of its 3, and a Restoring Draught at the
// end of the bag.
func TestBuy_RestoringDraught_DebitsFiftyAndPutsOneInTheBag(t *testing.T) {
	sh := newShop(t, 1)
	draught := sh.wares.Ware(components.WareRestoringDraught)
	require.NotNil(t, draught)
	bagBefore := len(sh.bag(t, sh.buyer))

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareRestoringDraught)

	assert.Equal(t, map[string]interface{}{"success": true, "ware": "restoring_draught"}, sh.replied(t, sh.buyer, 1))
	calls := sh.wallet.taken()
	require.Len(t, calls, 1)
	assert.Equal(t, int64(50), calls[0].amount)
	bag := sh.bag(t, sh.buyer)
	require.Len(t, bag, bagBefore+1)
	assert.Equal(t, types.RestoringDraughtName, itemOf(t, sh.s, bag[len(bag)-1]).Name)
	assert.Equal(t, 2, draught.Left)
}

// FS-9JV5K §B R6: each refusal replies at once with its reason, reserves
// nothing and calls no wallet.
func TestBuy_RefusalsAtOnce_NoReserveNoWalletCall(t *testing.T) {
	cases := []struct {
		reason string
		ware   components.WareKind
		set    func(t *testing.T, sh *shop) uuid.UUID // the merchant id bought from
	}{
		{RefusalNotInPlay, components.WareGreaterHealthPotion, func(t *testing.T, sh *shop) uuid.UUID {
			healthComponentOf(delverEntity(t, sh.s, sh.buyer)).CurrentHealth = 0
			return sh.merchant.ID
		}},
		{RefusalOutOfReach, components.WareGreaterHealthPotion, func(t *testing.T, sh *shop) uuid.UUID {
			transformOf(t, delverEntity(t, sh.s, sh.buyer)).X += 500
			return sh.merchant.ID
		}},
		{RefusalOutOfReach, components.WareGreaterHealthPotion, func(*testing.T, *shop) uuid.UUID { return uuid.New() }},
		{RefusalSoldOut, components.WareAntidote, func(_ *testing.T, sh *shop) uuid.UUID {
			sh.wares.Ware(components.WareAntidote).Left = 0
			return sh.merchant.ID
		}},
		{RefusalSoldOut, components.WareTomeOfFilth, func(_ *testing.T, sh *shop) uuid.UUID { return sh.merchant.ID }},
		{RefusalSoldOut, "a_crown", func(_ *testing.T, sh *shop) uuid.UUID { return sh.merchant.ID }},
		// the retired smallest size is an unknown ware (FS-9JV5K §Change:
		// Pouch and potion sizes at the merchant P3)
		{RefusalSoldOut, "health_potion", func(_ *testing.T, sh *shop) uuid.UUID { return sh.merchant.ID }},
		{RefusalBagFull, components.WareGreaterHealthPotion, func(t *testing.T, sh *shop) uuid.UUID {
			bag, _ := bagOf(delverEntity(t, sh.s, sh.buyer))
			for len(bag.ItemIDs) < BagCapacity {
				bag.ItemIDs = append(bag.ItemIDs, uuid.New())
			}
			return sh.merchant.ID
		}},
		// a carried key takes a bag space (FS-310T5 §F R30)
		{RefusalBagFull, components.WareGreaterHealthPotion, func(t *testing.T, sh *shop) uuid.UUID {
			bag, _ := bagOf(delverEntity(t, sh.s, sh.buyer))
			for len(bag.ItemIDs) < BagCapacity-1 {
				bag.ItemIDs = append(bag.ItemIDs, uuid.New())
			}
			carryStairKey(sh.s, false)
			return sh.merchant.ID
		}},
		{RefusalTomeHeld, components.WareTomeOfFilth, func(_ *testing.T, sh *shop) uuid.UUID {
			sh.wares.Wares = append(sh.wares.Wares, components.Ware{Kind: components.WareTomeOfFilth, Price: MerchantTomePrice, Left: 1})
			sh.s.setTomePlan(2, 3)
			plan, _ := sh.s.tomePlan()
			plan.Carried = true
			return sh.merchant.ID
		}},
		{RefusalTomeHeld, components.WareTomeOfFilth, func(_ *testing.T, sh *shop) uuid.UUID {
			sh.wares.Wares = append(sh.wares.Wares, components.Ware{Kind: components.WareTomeOfFilth, Price: MerchantTomePrice, Left: 1})
			sh.s.setTomePlan(2, 3)
			plan, _ := sh.s.tomePlan()
			plan.Burned = true
			return sh.merchant.ID
		}},
		// R6 (amended 2026-11-25): tome_held is checked before stock
		{RefusalTomeHeld, components.WareTomeOfFilth, func(_ *testing.T, sh *shop) uuid.UUID {
			sh.wares.Wares = append(sh.wares.Wares, components.Ware{Kind: components.WareTomeOfFilth, Price: MerchantTomePrice, Left: 0})
			sh.s.setTomePlan(2, 3)
			plan, _ := sh.s.tomePlan()
			plan.Carried = true
			return sh.merchant.ID
		}},
		{RefusalTomeHeld, components.WareTomeOfFilth, func(_ *testing.T, sh *shop) uuid.UUID {
			sh.s.setTomePlan(2, 3)
			plan, _ := sh.s.tomePlan()
			plan.Carried = true
			return sh.merchant.ID
		}},
	}
	for _, tc := range cases {
		t.Run(tc.reason+" "+string(tc.ware), func(t *testing.T) {
			sh := newShop(t, 1)
			merchantID := tc.set(t, sh)
			before := stockOf(sh.wares)

			sh.s.buy(sh.buyer, merchantID, tc.ware)

			replies := sh.buyReplies(sh.buyer)
			require.Len(t, replies, 1, "replied at once, on the same tick")
			assert.Equal(t, false, replies[0]["success"])
			assert.Equal(t, tc.reason, replies[0]["reason"])
			assert.Equal(t, before, stockOf(sh.wares), "nothing reserved")
			ticks(sh.s, 3)
			assert.Empty(t, sh.wallet.taken(), "no wallet call")
		})
	}
}

// stockOf is each ware's left, by kind.
func stockOf(m *components.MerchantComponent) map[components.WareKind]int {
	left := map[components.WareKind]int{}
	for _, w := range m.Wares {
		left[w.Kind] = w.Left
	}
	return left
}

// FS-9JV5K §B R6, Edge States "A buyer clicks Buy twice": a second buy while
// the first is in flight is refused purchase_pending, and the tick never
// blocks on a wallet that does not answer (R7).
func TestBuy_TheTickNeverBlocksOnAStuckWallet(t *testing.T) {
	sh := newShop(t, 1)
	sh.wallet.gate = make(chan struct{})
	potion := sh.wares.Ware(components.WareGreaterHealthPotion)

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	require.Eventually(t, func() bool { return len(sh.wallet.taken()) == 1 }, time.Second, time.Millisecond)

	stepped := make(chan struct{})
	go func() {
		ticks(sh.s, 30)
		close(stepped)
	}()
	select {
	case <-stepped:
	case <-time.After(time.Second):
		t.Fatal("the tick waited on the wallet")
	}
	assert.Equal(t, MerchantGreaterPotionStock-1, potion.Left, "still reserved")
	assert.Empty(t, sh.buyReplies(sh.buyer), "nothing answered yet")

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)
	replies := sh.buyReplies(sh.buyer)
	require.Len(t, replies, 1)
	assert.Equal(t, RefusalPurchasePending, replies[0]["reason"])
	assert.Equal(t, MerchantAntidoteStock, sh.wares.Ware(components.WareAntidote).Left)

	close(sh.wallet.gate)
	assert.Equal(t, true, sh.replied(t, sh.buyer, 2)["success"])
}

// FS-9JV5K §B R9: a transient failure is retried with the same key until the
// debit lands.
func TestBuy_TransientFailureRetriedWithTheSameKey(t *testing.T) {
	sh := newShop(t, 1)
	sh.wallet.answer = func(n int) error {
		if n < 2 {
			return fmt.Errorf("%w: unavailable", types.ErrWalletTransient)
		}
		return nil
	}

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)

	assert.Equal(t, map[string]interface{}{"success": true, "ware": "antidote"}, sh.replied(t, sh.buyer, 1))
	calls := sh.wallet.taken()
	require.Len(t, calls, 3)
	for _, c := range calls {
		assert.Equal(t, calls[0].key, c.key, "the key is stable across retries")
	}
	bag := sh.bag(t, sh.buyer)
	assert.Equal(t, types.AntidoteName, itemOf(t, sh.s, bag[len(bag)-1]).Name)
}

// FS-9JV5K §B R9-R10 (amended 2026-11-25), Edge States "The wallet is
// down": retries stop once the budget is spent; a debit tried and never
// answered may have landed, so the buyer is told outcome_unknown, never that
// nothing was taken, and the reserve is released.
func TestBuy_WalletDownForTheWholeBudget_OutcomeUnknown(t *testing.T) {
	sh := newShop(t, 1)
	sh.s.purchaseRetry = purchaseRetry{budget: 60 * time.Millisecond, first: 5 * time.Millisecond, most: 10 * time.Millisecond}
	sh.wallet.answer = func(int) error { return fmt.Errorf("%w: unavailable", types.ErrWalletTransient) }
	bagBefore := len(sh.bag(t, sh.buyer))
	started := time.Now()

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)

	reply := sh.replied(t, sh.buyer, 1)
	assert.Equal(t, RefusalOutcomeUnknown, reply["reason"])
	assert.Less(t, time.Since(started), time.Second, "bounded by the budget")
	calls := sh.wallet.taken()
	assert.Greater(t, len(calls), 1, "retried")
	for _, c := range calls {
		assert.Equal(t, calls[0].key, c.key)
	}
	assert.Equal(t, MerchantGreaterPotionStock, sh.wares.Ware(components.WareGreaterHealthPotion).Left, "released")
	assert.Len(t, sh.bag(t, sh.buyer), bagBefore, "nothing granted")
}

// A debit runs on the server's context without its cancellation: its values
// (tracing's) carry into the call, and a server shutting down does not cut
// a debit in flight, which would leave its outcome unknown. FS-9JV5K §B R9.
func TestBuy_DebitCarriesTheServersContextButNotItsCancel(t *testing.T) {
	sh := newShop(t, 1)
	server, stop := context.WithCancel(context.WithValue(context.Background(), traceKey{}, "trace-1"))
	sh.s.UseWallet(server, sh.wallet)
	sh.wallet.gate = make(chan struct{})

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)
	require.Eventually(t, func() bool { return len(sh.wallet.taken()) == 1 }, time.Second, time.Millisecond)
	stop()
	time.Sleep(20 * time.Millisecond)
	close(sh.wallet.gate)

	assert.Equal(t, true, sh.replied(t, sh.buyer, 1)["success"], "not cancelled with the server")
	calls := sh.wallet.taken()
	require.Len(t, calls, 1)
	assert.Equal(t, "trace-1", calls[0].traced)
}

// The default budget is 10 s in all. FS-9JV5K §B R9.
func TestDefaultPurchaseRetry_TenSecondsInAll(t *testing.T) {
	assert.Equal(t, 10*time.Second, defaultPurchaseRetry.budget)
}

// FS-9JV5K §B R10 (amended 2026-11-25): a refusal releases the reserve,
// grants nothing and replies the mapped reason; a refusal is not retried. An
// unauthenticated or malformed call took nothing (wallet_unavailable); a
// failure after the debit may have committed is outcome_unknown.
func TestBuy_RefusalReleasesTheReserveAndRepliesTheReason(t *testing.T) {
	cases := []struct {
		err    error
		reason string
	}{
		{fmt.Errorf("%w: short", types.ErrNotEnoughGold), RefusalNotEnoughGold},
		{fmt.Errorf("%w: none", types.ErrNoWallet), RefusalNoWallet},
		{fmt.Errorf("%w: unauthenticated", types.ErrWalletRefused), RefusalWalletUnavailable},
		{fmt.Errorf("%w: invalid argument", types.ErrWalletRefused), RefusalWalletUnavailable},
		{errors.New("rpc error: code = Internal"), RefusalOutcomeUnknown},
	}
	for _, tc := range cases {
		t.Run(tc.reason, func(t *testing.T) {
			sh := newShop(t, 1)
			sh.wallet.answer = func(int) error { return tc.err }
			bagBefore := len(sh.bag(t, sh.buyer))

			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)

			reply := sh.replied(t, sh.buyer, 1)
			assert.Equal(t, false, reply["success"])
			assert.Equal(t, tc.reason, reply["reason"])
			assert.Len(t, sh.wallet.taken(), 1, "not retried")
			assert.Equal(t, MerchantAntidoteStock, sh.wares.Ware(components.WareAntidote).Left, "released")
			assert.Len(t, sh.bag(t, sh.buyer), bagBefore)
		})
	}
}

// FS-9JV5K Edge States "Two buyers, one potion left": the first reserves it,
// the second is refused sold_out at once; the first's refusal returns it.
func TestBuy_TwoBuyersOnePotion(t *testing.T) {
	sh := newShop(t, 2)
	other := otherDelver(t, sh)
	sh.wallet.gate = make(chan struct{})
	sh.wallet.answer = func(int) error { return fmt.Errorf("%w: short", types.ErrNotEnoughGold) }
	potion := sh.wares.Ware(components.WareGreaterHealthPotion)
	potion.Left = 1

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	sh.s.buy(other, sh.merchant.ID, components.WareGreaterHealthPotion)
	assert.Equal(t, RefusalSoldOut, sh.buyReplies(other)[0]["reason"])

	close(sh.wallet.gate)
	assert.Equal(t, RefusalNotEnoughGold, sh.replied(t, sh.buyer, 1)["reason"])
	assert.Equal(t, 1, potion.Left, "the potion returns to stock")
}

// otherDelver is the shop's second delver.
func otherDelver(t *testing.T, sh *shop) uuid.UUID {
	t.Helper()
	for id := range sh.s.playerIDToEntitiesID {
		if id != sh.buyer {
			return id
		}
	}
	t.Fatal("the shop has one delver")
	return uuid.Nil
}

// FS-9JV5K §B R7, ADR-0009: the purchase key is unique per buyer purchase:
// a buyer's next purchase is :2, another buyer's first is their own :1.
func TestBuy_PurchaseKeyUniquePerBuyerPurchase(t *testing.T) {
	sh := newShop(t, 2)
	other := otherDelver(t, sh)

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	sh.replied(t, sh.buyer, 1)
	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	sh.replied(t, sh.buyer, 2)
	sh.s.buy(other, sh.merchant.ID, components.WareAntidote)
	sh.replied(t, other, 1)

	calls := sh.wallet.taken()
	require.Len(t, calls, 3)
	assert.Equal(t, fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, sh.buyer), calls[0].key)
	assert.Equal(t, fmt.Sprintf("purchase:%s:%s:2", sh.s.ID, sh.buyer), calls[1].key)
	assert.Equal(t, fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, other), calls[2].key)
	assert.Equal(t, []string{fmt.Sprintf("Bearer %s-1", buyerToken)}, calls[2].auth, "each as their own buyer")
}

// FS-9JV5K §B R10: a bag that filled while paying gets the ware dropped at
// the buyer's feet in a drop pile; a key taken meanwhile fills it as an item
// does (FS-310T5 §F R30).
func TestBuy_BagFilledWhilePaying_DroppedAtTheFeet(t *testing.T) {
	tests := []struct {
		name  string
		items int
		carry func(*Session)
	}{
		{"filled with items", BagCapacity, func(*Session) {}},
		{"filled by a carried key", BagCapacity - 1, carryCageKey},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			sh := newShop(t, 1)
			sh.wallet.gate = make(chan struct{})
			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
			body := delverEntity(t, sh.s, sh.buyer)
			bag, _ := bagOf(body)
			for len(bag.ItemIDs) < tt.items {
				bag.ItemIDs = append(bag.ItemIDs, uuid.New())
			}
			tt.carry(sh.s)
			piles := len(entityIDsWith(sh.s, ecs.ComponentTypeContainer))

			close(sh.wallet.gate)
			assert.Equal(t, true, sh.replied(t, sh.buyer, 1)["success"])

			assert.Len(t, bag.ItemIDs, tt.items)
			require.Len(t, entityIDsWith(sh.s, ecs.ComponentTypeContainer), piles+1)
			pile, held := dropPileHolding(t, sh.s, body)
			require.Len(t, held, 1)
			assert.Equal(t, "Greater Heal Potion", itemOf(t, sh.s, held[0]).Name)
			assert.Equal(t, transformOf(t, body).X, transformOf(t, pile).X, "at the buyer's feet")
		})
	}
}

// dropPileHolding is the drop pile at body's feet and what it holds.
func dropPileHolding(t *testing.T, s *Session, body *ecs.Entity) (*ecs.Entity, []uuid.UUID) {
	t.Helper()
	at := transformOf(t, body)
	for _, e := range s.EntityManager.GetAllEntities() {
		cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
		if !ok || cc.(*components.ContainerComponent).Kind != components.ContainerKindDropPile {
			continue
		}
		if p := transformOf(t, e); p.X == at.X && p.Y == at.Y {
			lc, _ := e.GetComponent(ecs.ComponentTypeItemIDList)
			return e, lc.(*components.ItemIDListComponent).ItemIDs
		}
	}
	t.Fatal("no drop pile at the buyer's feet")
	return nil, nil
}

// logBuffer is a log sink safe to write from the debit goroutines.
type logBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *logBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

func captureWarnings(t *testing.T) *logBuffer {
	t.Helper()
	logs := &logBuffer{}
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelWarn})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return logs
}

// FS-9JV5K §B R11: a buyer who died while paying is granted nothing, sent
// nothing, and the spent purchase is logged at warn with its key, buyer,
// ware and price.
func TestBuy_BuyerGoneAtGrant_LoggedNothingGranted(t *testing.T) {
	logs := captureWarnings(t)
	sh := newShop(t, 1)
	sh.wallet.gate = make(chan struct{})
	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	bagBefore := len(sh.bag(t, sh.buyer))
	healthComponentOf(delverEntity(t, sh.s, sh.buyer)).CurrentHealth = 0
	key := fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, sh.buyer)

	close(sh.wallet.gate)
	sh.settleUntil(t, "the gone buyer's purchase is logged", func() bool {
		return bytes.Contains([]byte(logs.String()), []byte("Purchase paid but not granted"))
	})

	line := logs.String()
	assert.Contains(t, line, "purchase_key="+key)
	assert.Contains(t, line, "buyer="+sh.buyer.String())
	assert.Contains(t, line, "ware=greater_health_potion")
	assert.Contains(t, line, "price=60")
	assert.NotContains(t, line, buyerToken, "the token is never logged")
	assert.Empty(t, sh.buyReplies(sh.buyer), "no reply to a buyer who is gone")
	assert.Len(t, sh.bag(t, sh.buyer), bagBefore, "nothing granted")
}

// FS-9JV5K §B R10 (amended 2026-11-25): an unknown outcome, the retries run
// out or the wallet failing after it may have committed, is logged at warn
// with the purchase key, buyer, ware and price, so support can make it good;
// a definite refusal is not.
func TestBuy_OutcomeUnknown_LoggedForSupport(t *testing.T) {
	cases := []struct {
		name   string
		err    error
		logged bool
	}{
		{"retries ran out", fmt.Errorf("%w: unavailable", types.ErrWalletTransient), true},
		{"internal", errors.New("rpc error: code = Internal"), true},
		{"not enough gold", fmt.Errorf("%w: short", types.ErrNotEnoughGold), false},
		{"unauthenticated", fmt.Errorf("%w: unauthenticated", types.ErrWalletRefused), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			logs := captureWarnings(t)
			sh := newShop(t, 1)
			sh.s.purchaseRetry = purchaseRetry{budget: 30 * time.Millisecond, first: 5 * time.Millisecond, most: 10 * time.Millisecond}
			sh.wallet.answer = func(int) error { return tc.err }

			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)
			sh.replied(t, sh.buyer, 1)

			line := logs.String()
			if !tc.logged {
				assert.NotContains(t, line, "Purchase outcome unknown")
				return
			}
			assert.Contains(t, line, "level=WARN msg=\"Purchase outcome unknown\"")
			assert.Contains(t, line, fmt.Sprintf("purchase_key=purchase:%s:%s:1", sh.s.ID, sh.buyer))
			assert.Contains(t, line, "buyer="+sh.buyer.String())
			assert.Contains(t, line, "ware=antidote")
			assert.Contains(t, line, fmt.Sprintf("price=%d", MerchantAntidotePrice))
			assert.NotContains(t, line, buyerToken, "the token is never logged")
		})
	}
}

// FS-9JV5K §B R11: a run that ends before a paid purchase is applied logs it.
func TestBuy_RunEndsBeforeTheGrant_Logged(t *testing.T) {
	logs := captureWarnings(t)
	sh := newShop(t, 1)
	sh.s.isRunning = true // as a started world is, so Shutdown closes it
	sh.wallet.gate = make(chan struct{})
	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)

	sh.s.Shutdown()
	close(sh.wallet.gate)

	require.Eventually(t, func() bool {
		return bytes.Contains([]byte(logs.String()), []byte("Purchase paid but not granted"))
	}, time.Second, time.Millisecond)
	assert.Contains(t, logs.String(), "purchase_key=purchase:"+sh.s.ID.String())
}

// FS-9JV5K §B R10-R11 (amended 2026-11-25): an unknown outcome that lands
// after the run ended is logged for support too.
func TestBuy_RunEndsBeforeAnUnknownOutcome_Logged(t *testing.T) {
	logs := captureWarnings(t)
	sh := newShop(t, 1)
	sh.s.isRunning = true // as a started world is, so Shutdown closes it
	sh.wallet.gate = make(chan struct{})
	sh.wallet.answer = func(int) error { return errors.New("rpc error: code = Internal") }
	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)

	sh.s.Shutdown()
	close(sh.wallet.gate)

	require.Eventually(t, func() bool {
		return bytes.Contains([]byte(logs.String()), []byte("Purchase outcome unknown"))
	}, time.Second, time.Millisecond)
	assert.Contains(t, logs.String(), "purchase_key=purchase:"+sh.s.ID.String())
}

// FS-9JV5K §B R12: after a floor change a paid bag ware is still granted on
// the new floor; a refusal puts the ware back in the kept merchant's stock,
// right on return, and the new merchant's stock is his own (FS-2A6D8 §E R27,
// AC 15).
func TestBuy_FloorChangeBeforeTheResult(t *testing.T) {
	t.Run("paid: granted on the new floor", func(t *testing.T) {
		sh := newShop(t, 1)
		sh.wallet.gate = make(chan struct{})
		sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
		require.NoError(t, sh.s.stepFloor(components.StairsUp))
		bagBefore := len(sh.bag(t, sh.buyer))

		close(sh.wallet.gate)
		assert.Equal(t, true, sh.replied(t, sh.buyer, 1)["success"])
		assert.Len(t, sh.bag(t, sh.buyer), bagBefore+1)
	})
	t.Run("refused: released to the kept merchant", func(t *testing.T) {
		sh := newShop(t, 1)
		sh.wallet.gate = make(chan struct{})
		sh.wallet.answer = func(int) error { return fmt.Errorf("%w: short", types.ErrNotEnoughGold) }
		sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
		require.Equal(t, MerchantGreaterPotionStock-1, sh.wares.Ware(components.WareGreaterHealthPotion).Left, "reserved")
		require.NoError(t, sh.s.stepFloor(components.StairsUp))
		_, next := theMerchant(t, sh.s)

		close(sh.wallet.gate)
		assert.Equal(t, RefusalNotEnoughGold, sh.replied(t, sh.buyer, 1)["reason"])
		assert.Equal(t, MerchantGreaterPotionStock, next.Ware(components.WareGreaterHealthPotion).Left, "the new merchant's stock is his own")
		assert.Equal(t, MerchantGreaterPotionStock, sh.wares.Ware(components.WareGreaterHealthPotion).Left, "back in the kept merchant's stock")

		require.NoError(t, sh.s.changeFloor(currentFloor(t, sh.s).Depth-1))
		_, restored := theMerchant(t, sh.s)
		assert.Same(t, sh.wares, restored, "the kept merchant, restored")
		assert.Equal(t, MerchantGreaterPotionStock, restored.Ware(components.WareGreaterHealthPotion).Left, "the stock right on return")
	})
}

// FS-9JV5K §B R8: the token held is replaced on reconnect; a member never
// seated has none kept.
func TestKeepToken_ReplacesASeatedMembersToken(t *testing.T) {
	sh := newShop(t, 1)
	sh.s.KeepToken(sh.buyer, "renewed")
	stranger := uuid.New()
	sh.s.KeepToken(stranger, "theirs")

	assert.Equal(t, types.BearerToken("renewed"), sh.s.tokens.of(sh.buyer))
	assert.Equal(t, types.BearerToken(""), sh.s.tokens.of(stranger))

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareAntidote)
	sh.replied(t, sh.buyer, 1)
	assert.Equal(t, []string{"Bearer renewed"}, sh.wallet.taken()[0].auth)
}

// A buy routed through the message goroutine is parsed and applied on the
// tick. FS-9JV5K §B R5.
func TestBuy_RoutedAsARunAction(t *testing.T) {
	sh := newShop(t, 1)
	sh.s.MessageCh <- types.ClientPackage{PlayerID: sh.buyer, Message: types.Message{
		Action:  string(constants.ActionBuy),
		Payload: map[string]interface{}{"merchant_id": sh.merchant.ID.String(), "ware": "antidote"},
	}}
	go sh.s.manageClientMessages()
	t.Cleanup(func() { close(sh.s.stopChan) })

	assert.Equal(t, map[string]interface{}{"success": true, "ware": "antidote"}, sh.replied(t, sh.buyer, 1))
}

// FS-9JV5K §B R8: only a run keeps its members' tokens, as only a run has a
// merchant to pay; the hub and the fields hold none, seated or renewed.
func TestTokens_KeptOnlyInARun(t *testing.T) {
	warrior := types.CharacterInPlay{ID: uuid.New(), Name: "Kaelen", Class: "warrior", Level: 5}
	worlds := []struct {
		name string
		s    *Session
		kept bool
	}{
		{"run", unstartedRun(t), true},
		{"hub", newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, HubBounds()), false},
		{"field", newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(GentleMeadows())), false},
	}
	for _, w := range worlds {
		t.Run(w.name, func(t *testing.T) {
			seated, placed := uuid.New(), uuid.New()
			w.s.AddPlayer(seated, warrior, "seated-token")
			w.s.AddPlayerAt(placed, warrior, "placed-token", 100, 100)
			w.s.KeepToken(seated, "renewed-token")

			if w.kept {
				assert.Equal(t, types.BearerToken("renewed-token"), w.s.tokens.of(seated))
				assert.Equal(t, types.BearerToken("placed-token"), w.s.tokens.of(placed))
				return
			}
			assert.Empty(t, w.s.tokens.of(seated))
			assert.Empty(t, w.s.tokens.of(placed))
		})
	}
}

/**
* A buy or use_item whose id is not an entity id is judged on the tick as a
* valid id is: outside a run, and out of play, it is ignored quietly; in a
* run, in play, it is refused as an id that names nothing (out_of_reach,
* not_in_bag). Never refused from the message goroutine. FS-9JV5K §B R5-R6,
* §D R17.
**/
func TestMalformedIDs_JudgedOnTheTickAsAValidID(t *testing.T) {
	hub := func(t *testing.T) *Session {
		return newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, HubBounds())
	}
	run := func(t *testing.T) *Session { return coopRun(t) }
	buy := types.Message{Action: string(constants.ActionBuy), Payload: map[string]interface{}{"merchant_id": "not-an-id", "ware": "antidote"}}
	use := types.Message{Action: string(constants.ActionUseItem), Payload: map[string]interface{}{"item_entity_id": "not-an-id"}}
	cases := []struct {
		name   string
		world  func(t *testing.T) *Session
		dead   bool
		msg    types.Message
		reason string // "" when ignored quietly
	}{
		{"buy in the hub", hub, false, buy, ""},
		{"use_item in the hub", hub, false, use, ""},
		{"buy out of play", run, true, buy, RefusalNotInPlay},
		{"use_item out of play", run, true, use, ""},
		{"buy in play", run, false, buy, RefusalOutOfReach},
		{"use_item in play", run, false, use, RefusalNotInBag},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := tc.world(t)
			sender := &recordingSender{}
			s.sender = sender
			playerID, delver := seatedDelver(t, s, "warrior", 500, 500)
			if tc.dead {
				kill(t, delver)
			}
			go s.manageClientMessages()
			t.Cleanup(func() { close(s.stopChan) })

			s.MessageCh <- types.ClientPackage{PlayerID: playerID, Message: tc.msg}

			// the replies to this action: a death sends its settlement too
			replies := func() []types.Message {
				var out []types.Message
				for _, m := range sender.to(playerID) {
					if m.Action == tc.msg.Action {
						out = append(out, m)
					}
				}
				return out
			}
			if tc.reason == "" {
				assert.Never(t, func() bool {
					tick(s)
					return len(replies()) > 0
				}, 100*time.Millisecond, 5*time.Millisecond, "ignored quietly")
				return
			}
			require.Eventually(t, func() bool {
				tick(s)
				return len(replies()) > 0
			}, time.Second, time.Millisecond)
			assert.Equal(t, tc.reason, replies()[0].Payload["reason"])
		})
	}
}

// A ware the merchant has no such kind of is refused sold_out on the wire,
// and logged at debug, since no client sends one but a broken one.
// FS-9JV5K §B R6.
func TestBuy_UnknownWare_SoldOutAndLoggedAtDebug(t *testing.T) {
	logs := &logBuffer{}
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	sh := newShop(t, 1)

	sh.s.buy(sh.buyer, sh.merchant.ID, "a_crown")

	replies := sh.buyReplies(sh.buyer)
	require.Len(t, replies, 1)
	assert.Equal(t, RefusalSoldOut, replies[0]["reason"])
	assert.Contains(t, logs.String(), "level=DEBUG msg=\"Refusing buy of an unknown ware\"")
	assert.Contains(t, logs.String(), "ware=a_crown")
}

/*
	Paying: the pouch first (FS-9JV5K §Change: Pouch and potion sizes at the
	merchant P4–P11, ADR-0104).
*/

// fillPouchOf gives member's body a pouch of gold and one diamond, the gem
// there to show no sale ever spends one.
func (sh *shop) fillPouchOf(t *testing.T, member uuid.UUID, gold int) {
	t.Helper()
	fillPouch(delverEntity(t, sh.s, member), components.RunCurrency{Gold: gold, Diamonds: 1})
}

// pouchOf is member's run currency as it stands.
func (sh *shop) pouchOf(t *testing.T, member uuid.UUID) components.RunCurrency {
	t.Helper()
	return heldRunCurrency(delverEntity(t, sh.s, member))
}

// ADR-0104's pinned test: a refused or unknown remainder puts the pouch back
// as it was before the sale, with the stock; the reason is replied.
func TestBuy_PouchShare_RestoredWithTheStockOnARefusedRemainder(t *testing.T) {
	cases := []struct {
		err    error
		reason string
	}{
		{fmt.Errorf("%w: short", types.ErrNotEnoughGold), RefusalNotEnoughGold},
		{fmt.Errorf("%w: none", types.ErrNoWallet), RefusalNoWallet},
		{fmt.Errorf("%w: unauthenticated", types.ErrWalletRefused), RefusalWalletUnavailable},
		{errors.New("rpc error: code = Internal"), RefusalOutcomeUnknown},
	}
	for _, tc := range cases {
		t.Run(tc.reason, func(t *testing.T) {
			sh := newShop(t, 1)
			sh.wallet.gate = make(chan struct{})
			sh.wallet.answer = func(int) error { return tc.err }
			sh.fillPouchOf(t, sh.buyer, 50)

			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
			assert.Equal(t, components.RunCurrency{Gold: 0, Diamonds: 1}, sh.pouchOf(t, sh.buyer), "the whole pouch taken on the tick")

			close(sh.wallet.gate)
			assert.Equal(t, tc.reason, sh.replied(t, sh.buyer, 1)["reason"])
			calls := sh.wallet.taken()
			require.Len(t, calls, 1)
			assert.Equal(t, int64(10), calls[0].amount, "only the remainder is debited")
			assert.Equal(t, components.RunCurrency{Gold: 50, Diamonds: 1}, sh.pouchOf(t, sh.buyer))
			assert.Equal(t, MerchantGreaterPotionStock, sh.wares.Ware(components.WareGreaterHealthPotion).Left)
		})
	}
}

// A pouch that covers the price pays it all on the tick: no wallet call, the
// ware granted and success replied on that same tick, nothing left in flight;
// the same on a run with no wallet. P5, Edge States "Pouch exactly the price".
func TestBuy_PouchCoversThePrice_GrantedOnTheTickWithNoWalletCall(t *testing.T) {
	cases := []struct {
		name     string
		pouch    int
		left     int
		noWallet bool
	}{
		{"pouch 100", 100, 40, false},
		{"pouch exactly the price", 60, 0, false},
		{"pouch 100, no wallet", 100, 40, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sh := newShop(t, 1)
			if tc.noWallet {
				sh.s.wallet = nil
			}
			sh.fillPouchOf(t, sh.buyer, tc.pouch)
			bagBefore := len(sh.bag(t, sh.buyer))

			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)

			replies := sh.buyReplies(sh.buyer)
			require.Len(t, replies, 1, "answered on the same tick")
			assert.Equal(t, map[string]interface{}{"success": true, "ware": "greater_health_potion"}, replies[0])
			assert.Equal(t, components.RunCurrency{Gold: tc.left, Diamonds: 1}, sh.pouchOf(t, sh.buyer))
			assert.Len(t, sh.bag(t, sh.buyer), bagBefore+1)
			assert.Equal(t, MerchantGreaterPotionStock-1, sh.wares.Ware(components.WareGreaterHealthPotion).Left)
			assert.False(t, sh.s.purchases.pending(sh.buyer), "nothing in flight")
			ticks(sh.s, 3)
			assert.Empty(t, sh.wallet.taken(), "no wallet call")
		})
	}
}

// Every sale counts toward its buyer's key, a pouch-paid one too: a
// pouch-paid sale then a wallet sale carry …:1 and …:2. P7.
func TestBuy_PouchPaidSaleCountsTowardTheKey(t *testing.T) {
	logs := &logBuffer{}
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelInfo})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	sh := newShop(t, 1)
	sh.fillPouchOf(t, sh.buyer, 60)

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	sh.replied(t, sh.buyer, 2)

	first := fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, sh.buyer)
	assert.Contains(t, logs.String(), "msg=\"Purchase paid from the pouch\" session_id="+sh.s.ID.String()+" purchase_key="+first)
	calls := sh.wallet.taken()
	require.Len(t, calls, 1)
	assert.Equal(t, fmt.Sprintf("purchase:%s:%s:2", sh.s.ID, sh.buyer), calls[0].key)
	assert.Equal(t, MerchantGreaterPotionPrice, calls[0].amount, "an empty pouch: the full price debited")
}

// A pouch short of the price gives all it holds on the tick and the wallet is
// debited only the remainder; paid, the ware is granted and the pouch stays
// empty. P4, P6.
func TestBuy_PouchShort_RemainderDebitedAndGranted(t *testing.T) {
	sh := newShop(t, 1)
	sh.wallet.gate = make(chan struct{})
	sh.fillPouchOf(t, sh.buyer, 50)
	bagBefore := len(sh.bag(t, sh.buyer))

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
	assert.Equal(t, components.RunCurrency{Diamonds: 1}, sh.pouchOf(t, sh.buyer), "pouch 0 on the tick")

	close(sh.wallet.gate)
	assert.Equal(t, true, sh.replied(t, sh.buyer, 1)["success"])
	calls := sh.wallet.taken()
	require.Len(t, calls, 1)
	assert.Equal(t, debitCall{key: fmt.Sprintf("purchase:%s:%s:1", sh.s.ID, sh.buyer), amount: 10, auth: []string{"Bearer " + buyerToken}}, calls[0])
	assert.Len(t, sh.bag(t, sh.buyer), bagBefore+1)
	assert.Equal(t, components.RunCurrency{Diamonds: 1}, sh.pouchOf(t, sh.buyer), "the pouch stays 0")
}

// A run with no wallet refuses a sale its pouch cannot cover before anything
// is taken: the pouch and the stock are untouched. P6.
func TestBuy_NoWalletPouchShort_RefusedWithNothingTaken(t *testing.T) {
	sh := newShop(t, 1)
	sh.s.wallet = nil
	sh.fillPouchOf(t, sh.buyer, 50)

	sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)

	replies := sh.buyReplies(sh.buyer)
	require.Len(t, replies, 1)
	assert.Equal(t, RefusalWalletUnavailable, replies[0]["reason"])
	assert.Equal(t, components.RunCurrency{Gold: 50, Diamonds: 1}, sh.pouchOf(t, sh.buyer))
	assert.Equal(t, MerchantGreaterPotionStock, sh.wares.Ware(components.WareGreaterHealthPotion).Left)
}

// A refused remainder adds the share back on top of what the pouch gained
// while the debit was pending; after a floor change the share is still
// restored, as the pouch travels with the buyer, though no stock is
// released. P8, Edge States "The pouch grows while pending".
func TestBuy_RefusedRemainder_ShareAddedBackToThePouchAsItStands(t *testing.T) {
	refuse := func(int) error { return fmt.Errorf("%w: short", types.ErrNotEnoughGold) }
	t.Run("a take of 12 while pending", func(t *testing.T) {
		sh := newShop(t, 1)
		sh.wallet.gate = make(chan struct{})
		sh.wallet.answer = refuse
		sh.fillPouchOf(t, sh.buyer, 50)
		sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)

		at := transformOf(t, delverEntity(t, sh.s, sh.buyer))
		sh.s.holdRunCurrency(Plunder{Gold: 12}, plunderSource{X: at.X, Y: at.Y})
		require.NoError(t, sh.s.takeCurrency(sh.buyer, allDropPiles(sh.s)[0].ID, types.CurrencyPartGold))
		close(sh.wallet.gate)
		sh.replied(t, sh.buyer, 1)

		assert.Equal(t, components.RunCurrency{Gold: 62, Diamonds: 1}, sh.pouchOf(t, sh.buyer))
	})
	t.Run("a floor change while pending", func(t *testing.T) {
		sh := newShop(t, 1)
		sh.wallet.gate = make(chan struct{})
		sh.wallet.answer = refuse
		sh.fillPouchOf(t, sh.buyer, 50)
		sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)
		require.NoError(t, sh.s.stepFloor(components.StairsUp))
		_, next := theMerchant(t, sh.s)
		next.Ware(components.WareGreaterHealthPotion).Left = 1

		close(sh.wallet.gate)
		assert.Equal(t, RefusalNotEnoughGold, sh.replied(t, sh.buyer, 1)["reason"])

		assert.Equal(t, components.RunCurrency{Gold: 50, Diamonds: 1}, sh.pouchOf(t, sh.buyer))
		assert.Equal(t, 1, next.Ware(components.WareGreaterHealthPotion).Left, "no stock released")
	})
}

/**
* A buyer gone before a refused or unknown answer has lost the pouch share:
* it was out of the pouch when they left, so an escape's settlement banks the
* pouch without it, and the answer puts it back in nobody's pouch. It is
* logged at warn with the key, buyer, ware, price, share and remainder, never
* the token. The same for a buyer who died, and for a run that ended. P9.
**/
func TestBuy_BuyerGoneBeforeARefusal_ShareLostAndLogged(t *testing.T) {
	cases := []struct {
		name  string
		leave func(t *testing.T, sh *shop)
	}{
		{"escaped", func(_ *testing.T, sh *shop) { sh.s.handlePlayerEscape(sh.buyer) }},
		{"died", func(t *testing.T, sh *shop) {
			kill(t, delverEntity(t, sh.s, sh.buyer))
			sh.s.settleDeath(sh.buyer)
		}},
		{"the run ended", func(_ *testing.T, sh *shop) {
			sh.s.isRunning = true // as a started world is, so Shutdown closes it
			sh.s.Shutdown()
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			logs := captureWarnings(t)
			sh := newShop(t, 2)
			mate := otherDelver(t, sh)
			emitter := &settlementsEmitter{}
			sh.s.eventEmitter = emitter
			sh.wallet.gate = make(chan struct{})
			sh.wallet.answer = func(int) error { return fmt.Errorf("%w: short", types.ErrNotEnoughGold) }
			sh.fillPouchOf(t, sh.buyer, 50)
			sh.fillPouchOf(t, mate, 5)
			sh.s.buy(sh.buyer, sh.merchant.ID, components.WareGreaterHealthPotion)

			tc.leave(t, sh)
			close(sh.wallet.gate)
			require.Eventually(t, func() bool {
				tick(sh.s)
				return bytes.Contains([]byte(logs.String()), []byte("Purchase pouch share lost"))
			}, 2*time.Second, time.Millisecond)

			line := logs.String()
			assert.Contains(t, line, fmt.Sprintf("purchase_key=purchase:%s:%s:1", sh.s.ID, sh.buyer))
			assert.Contains(t, line, "buyer="+sh.buyer.String())
			assert.Contains(t, line, "ware=greater_health_potion price=60 pouch_share=50 remainder=10")
			assert.NotContains(t, line, buyerToken, "the token is never logged")
			assert.Zero(t, sh.pouchOf(t, sh.buyer).Gold, "restored to nobody")
			assert.Equal(t, components.RunCurrency{Gold: 5, Diamonds: 1}, sh.pouchOf(t, mate), "nor to a teammate")
			if tc.name == "escaped" {
				require.Len(t, emitter.settlements, 1)
				assert.Equal(t, components.RunCurrency{Diamonds: 1}, emitter.settlements[0].Player.RunCurrency, "banked without the share")
			}
		})
	}
}
