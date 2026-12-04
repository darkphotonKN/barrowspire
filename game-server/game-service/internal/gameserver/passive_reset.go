package gameserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"sync/atomic"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

// reset_passive_tree (FS-8RZ51 §Change: A reset at the Confessor U9–U29).
//
// The connection's player (ADR-0079) unlearns their character in play's whole
// tree, in town only, at the price the server works out from the HUB world
// body's ranks with the function the frame shows it from (U12, U23; §Change:
// Reset price by points spent P4). Every send is priced once, afresh, and
// nothing about a reset id is kept between sends (P8, P9, ADR-0112). A price
// above 0 is debited from the member's purse first and refunded if the
// reset then certainly failed or cleared nothing, both under one wallet key
// built from the reset id, never retried by the server (U9–U19, ADR-0093,
// ADR-0096); every stage is logged by the reset id (U20). character-service
// resets it under the client's reset id, idempotently (U6–U8). On success the
// record and the HUB world body take the ranks answered at once, replaced,
// never merged; nothing is sent, the next state shows it (U26). A reset of
// unknown outcome re-reads the ranks instead (U15). Each of a member's passive
// writes holds their guard (U28), the charge included.

// PassiveResetter resets a character's whole passive tree at
// character-service under resetID, its idempotency key, and answers what was
// done (types.PassiveReset). A reset turned away (the character not the
// member's, an id it could not read) is types.ErrResetRefused, a reset that
// certainly did not land; anything else means it could not answer, and the
// reset may have landed (U15).
type PassiveResetter interface {
	ResetPassiveRanks(ctx context.Context, memberID, characterID, resetID uuid.UUID) (types.PassiveReset, error)
}

/**
* ResetPurse is wallet-service as a paid reset reaches it, as the member whose
* bearer token ctx carries outgoing (U9, U18): Debit takes amount once per key,
* before the reset; Credit gives it back once per key, after a reset that
* certainly failed. applied false is a key already debited or credited, a
* success too. A failure wraps types.ErrNotEnoughGold (a debit only),
* types.ErrNoWallet or types.ErrWalletRefused, all of them nothing done;
* anything else, types.ErrWalletTransient included, may have landed.
**/
type ResetPurse interface {
	Debit(ctx context.Context, amount int64, key string) (applied bool, err error)
	Credit(ctx context.Context, amount int64, key string) (applied bool, err error)
}

/**
* resetPricing is the reset's price for the ranks held, one function read by
* the reset's check and by every world's serializer for the wire alike, so the
* price shown is the price checked (U23, P4). passivetree.ResetPrice in
* production; a test swaps another in while worlds serialize, so it is read
* and set atomically.
**/
type resetPricing struct {
	price atomic.Pointer[func(held passivetree.Ranks) int64]
}

func newResetPricing(price func(held passivetree.Ranks) int64) *resetPricing {
	p := &resetPricing{}
	p.set(price)
	return p
}

// of is the reset's price for held.
func (p *resetPricing) of(held passivetree.Ranks) int64 {
	return (*p.price.Load())(held)
}

// set has every later read price a reset with price.
func (p *resetPricing) set(price func(held passivetree.Ranks) int64) {
	p.price.Store(&price)
}

// passiveResetTimeout bounds one reset: the guard's wait, the queue read and
// character-service together, the charge's debit with them; it runs off the
// message hub's loop (U27).
const passiveResetTimeout = 6 * time.Second

// resetRefundTimeout bounds a refund, on a context of its own, so a reset that
// spent passiveResetTimeout is still refunded (U16, U27).
const resetRefundTimeout = 3 * time.Second

// The refusals, word for word (U29).
const (
	resetNotInTown    = "Paths are unlearned in town."
	resetQueued       = "Leave the queue to reset."
	resetNothingHeld  = "Nothing to unlearn."
	resetPriceChanged = "The price has changed."
	resetPurseLight   = "Your purse is too light for this penance."
	// never says nothing was taken: the debit may have landed (ADR-0096)
	resetPurseUnanswered = "Your purse did not answer. Try again."
	resetRefunded        = "Could not reset. Your gold is returned."
	resetFailed          = "Could not reset. Try again."
)

// Why a reset was refused, beside its words, so the client knows whether a
// retry is the same reset (U25).
const (
	resetReasonNotInTown       = "not_in_town"
	resetReasonQueued          = "queued"
	resetReasonNothingHeld     = "nothing_held"
	resetReasonPriceChanged    = "price_changed"
	resetReasonNotEnoughGold   = "not_enough_gold"
	resetReasonPurseUnanswered = "purse_unanswered"
	resetReasonRefunded        = "refunded"
	resetReasonFailed          = "failed"
)

var (
	errResetNotInTown    = errors.New("passive reset outside the HUB world")
	errResetQueued       = errors.New("passive reset while queued")
	errResetNothingHeld  = errors.New("passive reset with no rank held")
	errResetPriceChanged = errors.New("passive reset at a price that is not the character's")
	errResetMalformed    = errors.New("passive reset payload malformed")
	// a reset with a price on a pod with no purse to take it from: a definite
	// non-debit (U13)
	errResetNoPurse = errors.New("passive reset priced with no purse")
	// a record naming the HUB world with no body there of its character: no
	// ranks to price the reset on
	errResetUnseated = errors.New("passive reset with no town body to price it")
)

// resetRefusal is a reset refused, with the words and reason the player is
// answered in.
type resetRefusal struct {
	words, reason string
	err           error
}

func (r *resetRefusal) Error() string { return r.words + ": " + r.err.Error() }
func (r *resetRefusal) Unwrap() error { return r.err }

func refuseReset(words, reason string, err error) error {
	return &resetRefusal{words: words, reason: reason, err: err}
}

// resetFailure is err refused as "Could not reset. Try again.", or err as it
// is when it is a refusal already.
func resetFailure(err error) error {
	var refused *resetRefusal
	if errors.As(err, &refused) {
		return err
	}
	return refuseReset(resetFailed, resetReasonFailed, err)
}

// resetRefusalOf is what a refused reset says, and why: its own words and
// reason, or, for any other failure, that it could not reset.
func resetRefusalOf(err error) (words, reason string) {
	var refused *resetRefusal
	if errors.As(err, &refused) {
		return refused.words, refused.reason
	}
	return resetFailed, resetReasonFailed
}

// passiveReset is one reset as it is decided: who, under which id, the price
// the client showed, as whom it is charged, and, once read under the guard,
// the character in play and the server's price for it.
type passiveReset struct {
	sessionID uuid.UUID
	memberID  uuid.UUID
	resetID   uuid.UUID
	// the price the client showed: checked against price, never charged, and
	// never what decides a line's level
	shown int64
	// the server's price for the HUB world body's ranks, worked out once in
	// the send, before the debit: what shown is checked against, what the
	// debit carries and what a credit carries (U12, P8); priced once it is
	price  int64
	priced bool
	// the points counted on the HUB body at this send, and its level: for the
	// lines alone (U20, P13)
	points int
	level  int
	// the member's latest bearer token, the debit's and the refund's; never
	// logged
	token     types.BearerToken
	character types.CharacterInPlay
	// this send's own debit took the gold (applied true): what a reset
	// refused for certain is refunded on, never a key an earlier send had
	// already taken (P7, amended 2026-12-02, review)
	debited bool
	// the reset's answer was lost and the re-read found no rank held: it is
	// answered as landed (P11)
	resynced bool
}

// walletKey is the debit's and the refund's idempotency key,
// passive-reset:<character id>:<reset id>, the character the one in play,
// never the client's word: stable across every re-send of one reset, and
// never another member's (U10, ADR-0009).
func (r *passiveReset) walletKey() string {
	return "passive-reset:" + r.character.ID.String() + ":" + r.resetID.String()
}

// logged is what every line of the reset carries, in the wandering merchant's
// format (purchase.logged, internal/game/purchase.go): the same fields first,
// then the stage, the points the price was worked out from and the line's own
// (U20, P13). price is the server's once it is known; before (a reset refused
// out of town), the client's word, all there is. Never the token.
func (r *passiveReset) logged(stage string, more ...any) []any {
	price := r.shown
	if r.priced {
		price = r.price
	}
	return append([]any{
		"session_id", r.sessionID, "member_id", r.memberID, "reset_id", r.resetID,
		"character_id", r.character.ID, "level", r.level, "price", price,
		"stage", stage, "points", r.points,
	}, more...)
}

// log writes an Info line of a reset the server prices above 0; any other, a
// Debug one, as the spend logs its own (U20). The client's word never makes a
// line Info.
func (r *passiveReset) log(ctx context.Context, msg, stage string, more ...any) {
	level := slog.LevelDebug
	if r.priced && r.price > 0 {
		level = slog.LevelInfo
	}
	slog.Log(ctx, level, msg, r.logged(stage, more...)...)
}

// warn writes a Warn line of a reset support may have to look at (U13, U15,
// U16, U20).
func (r *passiveReset) warn(ctx context.Context, msg, stage string, more ...any) {
	slog.Log(ctx, slog.LevelWarn, msg, r.logged(stage, more...)...)
}

/**
* ResetPassiveTree unlearns the whole passive tree of the character in play of
* the player on conn, under resetID, at shown, the price the client showed
* (U21–U28). Refused, with nothing called, outside the HUB world, while
* queued, with no rank held, at every price (P6), and at a price that is not
* the server's for the HUB body's ranks (U12). Otherwise character-service is
* asked, within ctx, the charge around it at a price above 0, and the record
* and the HUB world body take the ranks it answers. Never retried (U17). A
* refusal is answered in resetRefusalOf(err).
**/
func (s *Server) ResetPassiveTree(ctx context.Context, conn *websocket.Conn, resetID uuid.UUID, shown int64) error {
	player, ok := s.GetPlayerFromConn(conn)
	if !ok {
		return errPlayerNotFound
	}
	// the record's id never changes, so it is read without the lock
	reset := &passiveReset{sessionID: s.hubSessionID, memberID: player.ID, resetID: resetID, shown: shown, token: s.tokenOf(player)}

	answer, err := s.resetPassiveTree(ctx, reset)
	if err != nil {
		_, reason := resetRefusalOf(err)
		reset.log(ctx, "Reset refused", "refused", "reason", reason, "error", err)
		return err
	}
	applied := []any{"applied", answer.Applied, "cleared", answer.Cleared}
	if reset.resynced {
		applied = append(applied, "resynced", true)
	}
	reset.log(ctx, "Reset applied", "applied", applied...)
	return nil
}

// resetPassiveTree is ResetPassiveTree under the member's guard: the checks,
// the reset and the record taking its answer.
func (s *Server) resetPassiveTree(ctx context.Context, reset *passiveReset) (types.PassiveReset, error) {
	release, err := s.passiveWrites.hold(ctx, reset.memberID)
	if err != nil {
		return types.PassiveReset{}, resetFailure(fmt.Errorf("wait for the member's passive writes: %w", err))
	}
	defer release()

	character, inTown := s.townCharacterOf(reset.memberID)
	if !inTown {
		return types.PassiveReset{}, refuseReset(resetNotInTown, resetReasonNotInTown, errResetNotInTown)
	}
	reset.character = character
	// priced on the HUB body's ranks, the ranks the frame sends beside its
	// price, with the function the frame is priced with: the price shown is
	// the price checked (U23, P4). Once, here, under the guard and before
	// any call: the debit and a credit of this send carry this figure (P8)
	held, level, seated := s.townTreeOf(reset.memberID, character.ID)
	if !seated {
		return types.PassiveReset{}, resetFailure(errResetUnseated)
	}
	reset.price, reset.priced = s.resetPrice.of(held), true
	reset.points, reset.level = passivetree.Spent(held), level

	// a queued member's run is built from the character they queued with
	// (T5), as for a spend; a party not queued is no bar. Unreadable, nothing
	// is reset
	_, queued, err := s.queue.QueuedCharacter(ctx, reset.memberID)
	if err != nil {
		return types.PassiveReset{}, resetFailure(fmt.Errorf("read queue entry: %w", err))
	}
	if queued {
		return types.PassiveReset{}, refuseReset(resetQueued, resetReasonQueued, errResetQueued)
	}

	// no rank held is nothing to unlearn at every price, before any call: a
	// reset that landed left none, so its re-send ends here (P6, P9). Ranks
	// that count no point (ids the tree no longer knows) are not nothing:
	// they reset at price 0
	if len(held) == 0 {
		return types.PassiveReset{}, refuseReset(resetNothingHeld, resetReasonNothingHeld, errResetNothingHeld)
	}
	if reset.shown != reset.price {
		return types.PassiveReset{}, refuseReset(resetPriceChanged, resetReasonPriceChanged,
			fmt.Errorf("%w: shown %d, now %d", errResetPriceChanged, reset.shown, reset.price))
	}

	answer, err := s.unlearn(ctx, reset)
	if err != nil {
		return types.PassiveReset{}, resetFailure(err)
	}

	if reset.resynced {
		// the re-read already gave the record and the body what is held: none
		return answer, nil
	}
	if !answer.Cleared {
		// character-service held nothing when this id was recorded, now or on
		// an earlier send: a stale record, and a charge is given back. The
		// record keeps its ranks until the credit has landed: they are all
		// that prices the re-send that tries a failed credit again (U15, U16,
		// P10)
		if err := s.refundReset(ctx, reset, "nothing was held", errResetNothingHeld); err != nil {
			return types.PassiveReset{}, err
		}
		s.takeResetRanks(reset.memberID, character.ID, answer.Ranks)
		return types.PassiveReset{}, refuseReset(resetNothingHeld, resetReasonNothingHeld, errResetNothingHeld)
	}
	s.takeResetRanks(reset.memberID, character.ID, answer.Ranks)
	return answer, nil
}

// townTreeOf is the ranks and the level of the member's HUB world body seated
// as characterID, the ranks the frame prices the reset on; seated false when
// there is none.
func (s *Server) townTreeOf(memberID, characterID uuid.UUID) (passivetree.Ranks, int, bool) {
	hub, exists := s.HubSession()
	if !exists {
		return nil, 0, false
	}
	return hub.SeatedTree(memberID, characterID)
}

/**
* unlearn is the reset itself, character-service's, under the reset's id. At
* price 0 it is that one call and no wallet call (U14). A price above 0 is
* charged around it (U11): the debit first, the reset only once it succeeded,
* and the refund after a reset that certainly failed, when this send's own
* debit took the gold (U15, U16; P7 as amended). A reset whose
* outcome is unknown is not refunded, since it may have landed; the record is
* re-synced from character-service instead (U15), and a re-read that finds no
* rank held is the reset landed, answered as one with reset.resynced set
* (P11). Each call is made once, never retried (U17); the player's re-send of
* the same id is the retry.
**/
func (s *Server) unlearn(ctx context.Context, reset *passiveReset) (types.PassiveReset, error) {
	if reset.price > 0 {
		if err := s.chargeReset(ctx, reset); err != nil {
			return types.PassiveReset{}, err
		}
	}

	answer, err := s.characters.ResetPassiveRanks(ctx, reset.memberID, reset.character.ID, reset.resetID)
	switch {
	case errors.Is(err, types.ErrResetRefused) && reset.price > 0 && !reset.debited:
		// the key was taken by an earlier send, whose reset may have landed
		// and been paid for: a credit here would have no debit of this send
		// behind it, so none is given (P7, P12, amended 2026-12-02, review)
		reset.warn(ctx, "Reset refused on a re-sent id, not refunded", "refused_not_refunded",
			"why", "the debit was taken by an earlier send", "reset_error", err)
		return types.PassiveReset{}, err
	case errors.Is(err, types.ErrResetRefused) && reset.price > 0:
		if refundErr := s.refundReset(ctx, reset, "the reset failed", err); refundErr != nil {
			return types.PassiveReset{}, refundErr
		}
		return types.PassiveReset{}, refuseReset(resetRefunded, resetReasonRefunded, err)
	case errors.Is(err, types.ErrResetRefused):
		return types.PassiveReset{}, err
	case err != nil:
		if reset.price > 0 {
			reset.warn(ctx, "Reset outcome unknown", "outcome_unknown", "step", "reset", "error", err)
		}
		if !s.resyncRanks(ctx, reset) {
			return types.PassiveReset{}, err
		}
		// ranks only fall at a reset (ADR-0110 Decision 1) and the send was
		// priced on ranks held, so a reset took them: this send's or an
		// earlier one's, which is not known, so it is not called applied
		reset.resynced = true
		return types.PassiveReset{Cleared: true, Ranks: passivetree.Ranks{}}, nil
	case !answer.Applied:
		reset.log(ctx, "Reset re-sent with the same id", "resent", "step", "reset", "cleared", answer.Cleared)
	}
	return answer, nil
}

// resetResyncTimeout bounds the re-read of the ranks after a reset whose
// outcome is unknown, on a context of its own as the refund's is (U15, U27).
const resetResyncTimeout = 3 * time.Second

/**
* resyncRanks re-reads, once and best-effort, the ranks character-service
* holds for the reset's character after a reset whose outcome is unknown, so
* the record and the HUB world body never show ranks a reset that did land
* took (U15, amended 2026-12-02). It runs on a context of its own,
* resetResyncTimeout long and detached from ctx's deadline, since the reset
* may have spent the budget. Answered, the record and the body take the ranks
* read, replaced; unanswered, it is logged and they stay as they were, until
* the next entry reads the truth. landed is the re-read answering no rank
* held: the reset took them (P11).
**/
func (s *Server) resyncRanks(ctx context.Context, reset *passiveReset) (landed bool) {
	resyncCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), resetResyncTimeout)
	defer cancel()

	read, err := s.characters.GetCharacter(resyncCtx, reset.memberID, reset.character.ID)
	if err != nil {
		reset.warn(ctx, "Reset re-sync failed", "resync_failed", "error", err)
		return false
	}
	ranks := read.PassiveRanks
	if ranks == nil {
		ranks = passivetree.Ranks{}
	}
	s.takeResetRanks(reset.memberID, reset.character.ID, ranks)
	reset.log(ctx, "Reset re-synced", "resynced", "ranks", len(ranks))
	return len(ranks) == 0
}

/**
* chargeReset debits the reset's price as the member under its wallet key
* (U10, U13). Success, applied or not, lets the reset go on; applied sets
* reset.debited. Not enough gold,
* no wallet, a call turned away and no purse on this pod took nothing. Any
* other failure may have taken the gold: logged for support, and answered so
* that it never says nothing was taken (ADR-0096).
**/
func (s *Server) chargeReset(ctx context.Context, reset *passiveReset) error {
	if s.purse == nil {
		return refuseReset(resetFailed, resetReasonFailed, errResetNoPurse)
	}
	applied, err := s.purse.Debit(asMember(ctx, reset.token), reset.price, reset.walletKey())
	switch {
	case err == nil && applied:
		reset.debited = true
		reset.log(ctx, "Reset charged", "charged")
		return nil
	case err == nil:
		reset.log(ctx, "Reset re-sent with the same id", "resent", "step", "debit")
		return nil
	case errors.Is(err, types.ErrNotEnoughGold):
		return refuseReset(resetPurseLight, resetReasonNotEnoughGold, err)
	case errors.Is(err, types.ErrNoWallet), errors.Is(err, types.ErrWalletRefused):
		return refuseReset(resetFailed, resetReasonFailed, err)
	default:
		reset.warn(ctx, "Reset outcome unknown", "outcome_unknown", "step", "debit", "error", err)
		return refuseReset(resetPurseUnanswered, resetReasonPurseUnanswered, err)
	}
}

/**
* refundReset credits a charged reset's price back under its wallet key, as
* the member, after the reset failed for certain with cause, why in words
* (U16). The amount is reset.price, the figure this send worked out once,
* before its debit, and debited: nothing prices the reset again in between,
* whatever happened to the record since (P8). The credit runs on a context of
* its own, resetRefundTimeout long and detached from ctx's deadline, so a
* reset that spent its budget is still refunded (U27). Landed, applied or not,
* it answers nil; failed, it is logged for support and answers the refusal
* "Could not reset. Try again.", and the player's re-send tries the credit
* again. At price 0 nothing was charged and nothing is owed: nil.
**/
func (s *Server) refundReset(ctx context.Context, reset *passiveReset, why string, cause error) error {
	if reset.price == 0 {
		return nil
	}
	refundCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), resetRefundTimeout)
	defer cancel()

	applied, err := s.purse.Credit(asMember(refundCtx, reset.token), reset.price, reset.walletKey())
	if err != nil {
		reset.warn(ctx, "Reset charged but not reset", "charged_not_reset", "why", why, "reset_error", cause, "error", err)
		return refuseReset(resetFailed, resetReasonFailed, fmt.Errorf("refund after %w: %w", cause, err))
	}
	reset.log(ctx, "Reset refunded", "refunded", "applied", applied)
	return nil
}

/**
* takeResetRanks sets every copy of the member's record still playing
* characterID to answered, replaced, never merged: a merge by the higher rank
* would keep every rank a reset took (U26). The HUB world body is replaced and
* re-bonused with the same. A body in a field or a run is left alone (R24).
* The ranks map is replaced, never written, since every copy shares it.
**/
func (s *Server) takeResetRanks(memberID, characterID uuid.UUID, answered passivetree.Ranks) {
	s.mu.Lock()
	if stored, exists := s.players[memberID]; exists {
		for _, record := range s.everyRecordOf(stored) {
			if record.Character.ID == characterID {
				record.Character.PassiveRanks = answered
			}
		}
	}
	s.mu.Unlock()

	// the world's own lock, never under the server's
	if hub, exists := s.HubSession(); exists {
		hub.ReplacePassiveRanks(memberID, characterID, answered)
	}
}

// resetPassiveTree answers one reset_passive_tree off the loop: nothing when
// it lands, a refusal with its reason on the action otherwise (U25, U27).
func (h *messageHub) resetPassiveTree(clientPackage types.ClientPackage) {
	conn := clientPackage.Conn
	resetID, price, err := passiveResetOf(clientPackage.Message.Payload)
	if err != nil {
		slog.Debug("Refusing reset_passive_tree: malformed payload", "error", err)
		h.refuseResetOf(conn, resetID, resetFailed, resetReasonFailed)
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), passiveResetTimeout)
	defer cancel()

	err = h.sessionManager.ResetPassiveTree(ctx, conn, resetID, price)
	switch {
	case err == nil:
	case errors.Is(err, errPlayerNotFound):
		slog.Debug("reset_passive_tree from a connection with no player")
	default:
		words, reason := resetRefusalOf(err)
		h.refuseResetOf(conn, resetID, words, reason)
	}
}

/**
* refuseResetOf answers a refused reset_passive_tree with its words and reason
* and the reset id it answers, so the client matches it to the card that sent
* it: { action, error, payload: { reset_id, message, reason } } (U25, amended
* 2026-12-02). An id that could not be read is answered empty.
**/
func (h *messageHub) refuseResetOf(conn *websocket.Conn, resetID uuid.UUID, why, reason string) {
	answered := ""
	if resetID != uuid.Nil {
		answered = resetID.String()
	}
	action := string(constants.ActionResetPassiveTree)
	if sendErr := h.sender.SendMessageToConn(conn, types.Message{
		Action:  action,
		Payload: map[string]interface{}{"reset_id": answered, "message": why, "reason": reason},
		Error:   &why,
	}); sendErr != nil {
		slog.Warn("Could not deliver a refusal", "action", action, "reason", reason, "error", sendErr)
	}
}

// maxResetPrice is the largest price read off the socket: every whole number
// up to it is exact in a JSON number.
const maxResetPrice = 1 << 53

// passiveResetOf reads { reset_id, price } off the socket: a UUID the client
// minted, never the nil one, and a whole price of 0 or more (U22). A readable
// id comes back with a malformed price, so the refusal can name it.
func passiveResetOf(payload map[string]interface{}) (uuid.UUID, int64, error) {
	text, _ := payload["reset_id"].(string)
	resetID, err := uuid.Parse(text)
	if err != nil || resetID == uuid.Nil {
		return uuid.Nil, 0, fmt.Errorf("%w: reset_id %v", errResetMalformed, payload["reset_id"])
	}
	price, ok := payload["price"].(float64)
	if !ok || price < 0 || price != math.Trunc(price) || price > maxResetPrice {
		return resetID, 0, fmt.Errorf("%w: price %v", errResetMalformed, payload["price"])
	}
	return resetID, int64(price), nil
}
