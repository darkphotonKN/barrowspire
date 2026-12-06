package game

import (
	"fmt"
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	Run currencies (FS-T60CR §A–§B): a delver's pouch gold and gems ride their
	body for the run. A loot source holds its currency, shown as loot, until a
	delver in reach takes each part of it with a click; a death loses it all,
	and an escape keeps it for banking (§C).

	Every path that touches a pouch or a source's held currency runs on the
	run's tick goroutine, inside advanceTick under buildMu. A hold runs in
	step() without the world's lock (s.mu): a container's first open
	(openContainer) from a timed open finishing (advanceTimedOpens), a reach
	(handleInteract, a queued intent) or a Far Hand cast (advanceCasts); and a
	kill's from the kill consumer (publishKills). A take (takeCurrency) is a
	queued intent, also without s.mu. A death's loss (loseRunCurrencyLocked)
	is the one path under s.mu, taken by settle, still on the tick: an
	elimination (recordEliminations) or an in-play removal queued as an
	intent. The state serializer reads the counts and what a source holds on
	the tick after the step, without s.mu. The seam never takes s.mu, so none
	of it deadlocks; the taker and the sharers of a split are found through
	the entity manager, the party view is a published snapshot read without a
	lock, and the counts carry their own lock, so a read never sees an add
	half done.
*/

/**
* holdRunCurrency is the one seam a plunder's gold and gem go through, with
* where it was rolled (FS-KX24C §E R20): they are held on the source for a
* take (FS-T60CR §B R8), on the container opened, or the drop pile a kill
* laid for its items, or, for a kill whose plunder held only currency, a new
* itemless pile where the monster fell. Nobody's pouch changes. A plunder
* with neither is no call at all, and only a run holds one: a field or the
* hub refuses it, so no pile and no pouch outside a run ever holds currency
* (§B R12).
**/
func (s *Session) holdRunCurrency(p Plunder, from plunderSource) {
	if !p.hasCurrency() {
		return
	}
	// only a run's sources hold run currency (FS-T60CR §B R12)
	if s.worldType != types.WorldTypeRun {
		slog.Error("Currency plunder refused outside a run: a field or the hub never holds it.",
			"session_id", s.ID,
			"world_type", s.worldType,
			"gold", p.Gold,
			"gem", string(p.Gem),
			"container_entity_id", from.ContainerID,
		)
		return
	}
	source, laid := s.EntityManager.GetEntity(from.ContainerID)
	if !laid {
		source = CreateDropPileEntity(s.EntityManager, from.X, from.Y, nil)
	}
	cc, ok := source.GetComponent(ecs.ComponentTypeContainer)
	if !ok {
		slog.Error("Currency plunder lost: its source is no container.",
			"session_id", s.ID,
			"container_entity_id", source.ID,
			"gold", p.Gold,
			"gem", string(p.Gem),
		)
		return
	}
	held, more := &cc.(*components.ContainerComponent).Held, currencyOf(p)
	held.Gold += more.Gold
	held.Diamonds += more.Diamonds
	held.Fulgurite += more.Fulgurite
}

/**
* takeCurrency is a delver's take of one part of a container's held currency,
* its gold or its gem, with a click: an interact naming the container and the
* part (FS-T60CR §B R8). It is taken under an item loot's rules: the delver in
* play and not rolling, the container detected and open, within interact
* reach, on the tick. A full bag never refuses it, as currency takes no slot.
* The part goes through the split with the delver as its taker (R9–R11),
* once: a take of a part the container no longer holds, or never held, is
* refused with ErrCurrencyNotHeld and changes no pouch, as a second click on
* the same tick is.
**/
func (s *Session) takeCurrency(playerID, containerID uuid.UUID, part types.CurrencyPart) error {
	// a rolling delver's interact is dropped, unanswered (FS-7P736 §A R8)
	if s.rolling(playerID) {
		return nil
	}
	if err := s.delverInPlay(playerID); err != nil {
		return fmt.Errorf("take currency: %w", err)
	}
	taker, seated := s.delverBody(playerID)
	if !seated {
		return fmt.Errorf("take currency: %w", ErrNotInThisWorld)
	}
	container, ok := s.EntityManager.GetEntity(containerID)
	if !ok {
		return fmt.Errorf("take currency from %s: %w", containerID, ErrEntityNotFound)
	}
	if !detected(container) {
		return fmt.Errorf("take currency from %s: %w", containerID, ErrUndetected)
	}
	cc, isContainer := container.GetComponent(ecs.ComponentTypeContainer)
	oc, isOpenable := container.GetComponent(ecs.ComponentTypeOpenable)
	where, placed := container.GetComponent(ecs.ComponentTypeTransform)
	at, stands := taker.GetComponent(ecs.ComponentTypeTransform)
	if !isContainer || !isOpenable || !placed || !stands {
		return fmt.Errorf("take currency from %s: %w", containerID, ErrComponentNotFound)
	}
	if !oc.(*components.OpenableComponent).IsOpen {
		return fmt.Errorf("take currency from %s: %w", containerID, ErrContainerClosed)
	}
	from, to := at.(*components.TransformComponent), where.(*components.TransformComponent)
	if !s.calcWithinDistance(from.X, from.Y, to.X, to.Y) {
		s.refuseTooFar(playerID)
		return fmt.Errorf("take currency from %s: %w", containerID, ErrOutOfRange)
	}

	taken := takeHeldPart(&cc.(*components.ContainerComponent).Held, part)
	if !taken.hasCurrency() {
		return fmt.Errorf("take %s from %s: %w", part, containerID, ErrCurrencyNotHeld)
	}
	s.splitRunCurrency(taken, taker)
	slog.Debug("Currency taken",
		"session_id", s.ID,
		"player_id", playerID,
		"container_entity_id", containerID,
		"gold", taken.Gold,
		"gem", string(taken.Gem),
	)
	return nil
}

// takeHeldPart is the part of held currency named, as a plunder, leaving held
// none of it: all its gold, or its one gem. FS-T60CR §B R8.
func takeHeldPart(held *components.RunCurrency, part types.CurrencyPart) Plunder {
	switch part {
	case types.CurrencyPartGold:
		gold := held.Gold
		held.Gold = 0
		return Plunder{Gold: gold}
	case types.CurrencyPartGem:
		gem := plunderOf(components.RunCurrency{Diamonds: held.Diamonds, Fulgurite: held.Fulgurite}).Gem
		held.Diamonds, held.Fulgurite = 0, 0
		return Plunder{Gem: gem}
	}
	return Plunder{}
}

/**
* splitRunCurrency shares a take's gold across its sharers (sharersOf):
* floor(gold / n) each, the remainder and the gem to the taker (FS-T60CR §B
* R9–R10). Each sharer is then told their own share, on this tick (R11). The
* sharers are the party members in play on the floor, so a gem is told to
* each of them too.
**/
func (s *Session) splitRunCurrency(p Plunder, taker *ecs.Entity) {
	sharers := s.sharersOf(taker)
	share, rest := p.Gold/len(sharers), p.Gold%len(sharers)
	takerName := delverOf(taker).Username
	for i, sharer := range sharers {
		counts := components.RunCurrency{Gold: share}
		if i == 0 {
			counts = currencyOf(p)
			counts.Gold = share + rest
		}
		runCurrencyOf(sharer).Add(counts)
		s.tellPlunder(delverOf(sharer).MemberID, types.CurrencyPlunder{
			Taker: takerName,
			Gold:  counts.Gold,
			Gem:   string(p.Gem),
			Yours: i == 0,
		})
	}
}

/**
* sharersOf is who shares a take: the taker first, then the other members of
* their party in play on the floor (alive, not escaped, not left behind; a body
* in a disconnect grace stands, so it shares). A delver in no party is a party
* of one. FS-T60CR §B R9.
*
* The heads are found as the party bonus counts them (inPlayDelvers), so the
* two agree while a run holds one party. A field's take is the taker's alone,
* as it always was: a field holds the parties only for Recall (ADR-0118).
**/
func (s *Session) sharersOf(taker *ecs.Entity) []*ecs.Entity {
	sharers := []*ecs.Entity{taker}
	if s.parties == nil || s.worldType != types.WorldTypeRun {
		return sharers
	}
	partyOf := s.parties.Snapshot()
	party, grouped := partyOf[delverOf(taker).MemberID]
	if !grouped {
		return sharers
	}
	for _, delver := range s.inPlayDelvers() {
		if delver.ID == taker.ID {
			continue
		}
		if theirs, ok := partyOf[delverOf(delver).MemberID]; ok && theirs == party {
			sharers = append(sharers, delver)
		}
	}
	return sharers
}

// tellPlunder sends one recipient their currency_plunder. The sender queues
// it and never blocks the tick; a recipient it cannot reach (a disconnect
// grace) still holds the share and sees the pouch on the next state.
func (s *Session) tellPlunder(member uuid.UUID, told types.CurrencyPlunder) {
	if err := s.sender.SendMessageToPlayer(member, types.Message{
		Action:  string(constants.ActionCurrencyPlunder),
		Payload: told.Payload(),
	}); err != nil {
		slog.Debug("Could not tell a delver of a currency plunder",
			"session_id", s.ID,
			"player_id", member,
			"error", err,
		)
	}
}

// delverOf is a delver's player component; empty for a body with none.
func delverOf(body *ecs.Entity) *components.PlayerComponent {
	if pc, ok := body.GetComponent(ecs.ComponentTypePlayer); ok {
		return pc.(*components.PlayerComponent)
	}
	return &components.PlayerComponent{}
}

// PartyView is who is in which party, player id to party id, as the pod last
// held it: the view the state serializer reads for teammates' resources
// (FS-CH21F R6). A player missing from it is in no party. Nobody may write
// the map it returns.
type PartyView interface {
	Snapshot() map[uuid.UUID]uuid.UUID
}

// UseParties has the run split a take's gold by the parties parties names,
// and a field's Recall pull only the caster's party (ADR-0118). The host sets
// it as it builds a run or a field; without one, every delver is a party of
// one (FS-T60CR §B R9). Set under buildMu, as the tick reads it.
func (s *Session) UseParties(parties PartyView) {
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	s.parties = parties
}

// currencyOf is a plunder's gold and gem as run currency counts.
func currencyOf(p Plunder) components.RunCurrency {
	counts := components.RunCurrency{Gold: p.Gold}
	switch p.Gem {
	case GemDiamond:
		counts.Diamonds = 1
	case GemFulgurite:
		counts.Fulgurite = 1
	}
	return counts
}

// plunderOf is held run currency as the plunder it came from: its gold, and
// its one gem when it holds one (a source rolls at most one, FS-KX24C §A R7).
func plunderOf(held components.RunCurrency) Plunder {
	p := Plunder{Gold: held.Gold}
	switch {
	case held.Diamonds > 0:
		p.Gem = GemDiamond
	case held.Fulgurite > 0:
		p.Gem = GemFulgurite
	}
	return p
}

/**
* runCurrencyOf is the body's run currency, added empty the first time it is
* asked for: a delver is seated with none, and the wire says zeros until then
* (FS-T60CR §A R1–R2). Only the tick adds it, so no two adds race.
**/
func runCurrencyOf(body *ecs.Entity) *components.RunCurrencyComponent {
	if rc, ok := body.GetComponent(ecs.ComponentTypeRunCurrency); ok {
		return rc.(*components.RunCurrencyComponent)
	}
	rc := components.NewRunCurrencyComponent()
	body.AddComponent(rc)
	return rc
}

// loseRunCurrencyLocked empties a member's run currency as their death
// settles: none of it is dropped or given to anyone. FS-T60CR §A R4. Callers
// hold the world's lock.
func (s *Session) loseRunCurrencyLocked(playerID uuid.UUID) {
	body, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return
	}
	if rc, held := body.GetComponent(ecs.ComponentTypeRunCurrency); held {
		rc.(*components.RunCurrencyComponent).Lose()
	}
}

// keptRunCurrencyLocked is a member's run currency as their escape settles,
// what is left of the pouch after any merchant spend, for banking (FS-T60CR
// §C R13, R15). It leaves the counts as they are. Callers hold the world's
// lock.
func (s *Session) keptRunCurrencyLocked(playerID uuid.UUID) components.RunCurrency {
	body, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return components.RunCurrency{}
	}
	return heldRunCurrency(body)
}

// heldRunCurrency is the run currency a body holds, zeros when it has none.
func heldRunCurrency(body *ecs.Entity) components.RunCurrency {
	rc, ok := body.GetComponent(ecs.ComponentTypeRunCurrency)
	if !ok {
		return components.RunCurrency{}
	}
	return rc.(*components.RunCurrencyComponent).Counts()
}
