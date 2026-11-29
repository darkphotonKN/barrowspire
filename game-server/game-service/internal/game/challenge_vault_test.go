package game

import (
	"context"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-9TR4A §A R4, R5, R9, §C R20-R26, §E R32-R33. I-9TR4A-3.

// handBuiltVault is a hand-built floor (no floor draw, no room contents plan)
// of the first seed whose layout fits a vault, with the vault and winch room
// its fit picks.
func handBuiltVault(t *testing.T) (*Session, *dungeonFloor, levelgen.BarredRoom, int) {
	t.Helper()
	for seed := uint64(1); seed <= 40; seed++ {
		s, d := handBuiltFloor(t, seed)
		if vault, winchRoom, ok := s.vaultFits(d); ok {
			return s, d, vault, winchRoom
		}
	}
	require.Fail(t, "no seed in 1..40 fits a vault")
	return nil, nil, levelgen.BarredRoom{}, 0
}

// portcullisOf is the floor's one portcullis, its barrier and its state.
func portcullisOf(t *testing.T, s *Session) (*ecs.Entity, *components.PortcullisComponent) {
	t.Helper()
	e := onlyEntity(t, s, ecs.ComponentTypePortcullis)
	pc, _ := e.GetComponent(ecs.ComponentTypePortcullis)
	return e, pc.(*components.PortcullisComponent)
}

// theWinch is the floor's one winch piece.
func theWinch(t *testing.T, s *Session) (*ecs.Entity, *components.ChallengePieceComponent) {
	t.Helper()
	return challengePiece(t, s, components.ChallengePieceWinch)
}

// winchWalk is the 4-neighbour walk in cells over d's layout from the winch's
// cell to the nearest of the portcullis's cells.
func winchWalk(d *dungeonFloor, winch components.Cell, cells []components.Cell) int {
	dist := d.walkFrom(winch)
	walk := -1
	for _, c := range cells {
		if w := dist[c.Y*d.layout.Cols+c.X]; w >= 0 && (walk < 0 || w < walk) {
			walk = w
		}
	}
	return walk
}

// R4, R5, R9, R20, R21: vaultFits picks a spare dead end that is an ordinary
// room, and a winch room 6..15 cells by walk from its barrier; layVault, with
// no floor draw, lays a better chest in the vault room, a shut portcullis over
// its barrier cells and a winch in the winch room. The vault is the floor's
// challenge room and the winch room a claimed one; no reliquary key answers.
func TestLayVault_HandBuiltFloor_LaysTheChestAPortcullisAndAWinch(t *testing.T) {
	s, d, vault, winchRoom := handBuiltVault(t)
	assert.Contains(t, d.layout.Spare, vault, "a spare dead end")
	assert.Contains(t, d.ordinaryRooms(), vault.Room)
	assert.Contains(t, d.ordinaryRooms(), winchRoom)
	assert.NotEqual(t, vault.Room, winchRoom)

	require.NoError(t, s.layVault(d, vault, winchRoom))

	challenge := challengeOf(t, s)
	assert.Equal(t, components.ChallengeVault, challenge.Kind)
	chest, ok := s.EntityManager.GetEntity(challenge.Chest)
	require.True(t, ok)
	assert.True(t, containerOf(t, chest).Better, "a reward chest")
	assert.False(t, containerOf(t, chest).Locked)
	assert.Equal(t, vault.Room, d.roomAt(transformOf(t, chest).X, transformOf(t, chest).Y), "in the vault")

	barrier, portcullis := portcullisOf(t, s)
	assert.Equal(t, challenge.Portcullis, barrier.ID)
	bc, _ := barrier.GetComponent(ecs.ComponentTypeBarrier)
	assert.Equal(t, components.BarrierPortcullis, bc.(*components.BarrierComponent).Kind)
	assert.ElementsMatch(t, cellsOf(vault.Barrier), bc.(*components.BarrierComponent).Cells, "over the vault's barrier cells")
	assert.False(t, barrierOpen(barrier), "shut from the build")
	assert.Equal(t, vault.Room, portcullis.Room)
	assert.Zero(t, portcullis.WindowLeft)
	assert.False(t, portcullis.Lifted)

	winch, piece := theWinch(t, s)
	assert.Equal(t, portcullis.Winch, winch.ID)
	assert.False(t, piece.Active, "its portcullis shut")
	assert.Equal(t, winchRoom, d.roomAt(transformOf(t, winch).X, transformOf(t, winch).Y), "in the winch room")
	walk := winchWalk(d, piece.Cell, bc.(*components.BarrierComponent).Cells)
	assert.GreaterOrEqual(t, walk, WinchWalkMinCells)
	assert.LessOrEqual(t, walk, WinchWalkMaxCells)

	for room := range d.layout.Rooms {
		assert.Equal(t, room == vault.Room, d.isChallengeRoom(room), "room %d", room)
	}
	assert.True(t, d.isRoleRoom(vault.Room), "the vault rolls nothing")
	assert.False(t, d.isClaimed(winchRoom), "the winch room stays ordinary")
	assert.Contains(t, d.ordinaryRooms(), winchRoom)
	assert.NotContains(t, d.ordinaryRooms(), vault.Room, "the vault is picked no more")
	_, _, keyed := d.reliquaryKey()
	assert.False(t, keyed, "a vault has no key")
}

// R3, R12, amended 2026-11-29: the winch room stays an ordinary room. It rolls
// as one, monsters may stand in it and it counts for the floor's top-up; only
// the winch's own spot is held, so no monster, container or trap stands on it.
// The vault room itself holds no monster.
func TestVaultFloor_TheWinchRoomIsOrdinary_ItsSpotKeptClear(t *testing.T) {
	vaults, peopled := 0, 0
	climbFloors(t, 60, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		if soleChallenge(d) == nil {
			return
		}
		vaults++
		winchRoom := soleChallenge(d).helper
		assert.NotEqual(t, contentClaimed, d.content(winchRoom), "seed %d floor %d: the winch room rolls", seed, depth)
		assert.NotEqual(t, contentRole, d.content(winchRoom), "seed %d floor %d", seed, depth)

		winch, piece := theWinch(t, s)
		at := transformOf(t, winch)
		footprint := centredArea(at.X, at.Y, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
		monsters, _, _ := whatStandsIn(s, d)
		assert.Zero(t, monsters[soleChallenge(d).room], "seed %d floor %d: no monster in the vault", seed, depth)
		if monsters[winchRoom] > 0 {
			peopled++
		}
		for _, e := range s.EntityManager.GetAllEntities() {
			tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
			if !ok || e.ID == winch.ID {
				continue
			}
			p := tc.(*components.TransformComponent)
			switch {
			case e.HasComponent(ecs.ComponentTypeEnemy):
				assert.False(t, footprint.overlapsBody(p.X, p.Y, constants.PlayerRadius),
					"seed %d floor %d: a monster on the winch", seed, depth)
			case e.HasComponent(ecs.ComponentTypeContainer):
				assert.False(t, footprint.overlapsBody(p.X, p.Y, constants.ContainerWidthRadius),
					"seed %d floor %d: a container on the winch", seed, depth)
			case e.HasComponent(ecs.ComponentTypeTrap):
				tr, _ := e.GetComponent(ecs.ComponentTypeTrap)
				assert.NotEqual(t, piece.Cell, tr.(*components.TrapComponent).Cell,
					"seed %d floor %d: a trap on the winch's cell", seed, depth)
				assert.False(t, footprint.overlapsBody(p.X, p.Y, 0), "seed %d floor %d: a trap on the winch", seed, depth)
			}
		}
	}, forcedChallenge(components.ChallengeVault))
	require.Positive(t, vaults)
	assert.Positive(t, peopled, "some winch room holds monsters, of %d vaults", vaults)
}

// R9: a winch out of the walk band, or a vault with no spot, lays nothing and
// errors: no chest, no portcullis, no winch, no challenge.
func TestLayVault_AWinchOutOfTheBandOrNoSpot_LaysNothing(t *testing.T) {
	for _, tight := range []string{"winch out of the band", "no chest spot"} {
		t.Run(tight, func(t *testing.T) {
			s, d, vault, winchRoom := handBuiltVault(t)
			switch tight {
			case "winch out of the band":
				// the vault room itself is 0 cells from its own doorway
				winchRoom = slices.IndexFunc(d.ordinaryRooms(), func(r int) bool { return r != vault.Room && r != winchRoom })
				require.GreaterOrEqual(t, winchRoom, 0)
				winchRoom = d.ordinaryRooms()[winchRoom]
				if _, _, err := s.vaultSpots(d, vault, winchRoom); err == nil {
					t.Skip("the other room is in the band too")
				}
			case "no chest spot":
				d = newDungeonFloor(tightened(d.layout, vault.Room, nil))
			}

			assert.Error(t, s.layVault(d, vault, winchRoom))

			for _, kind := range []ecs.ComponentType{ecs.ComponentTypeContainer, ecs.ComponentTypeChallengePiece, ecs.ComponentTypeChallenge, ecs.ComponentTypePortcullis} {
				assert.Empty(t, entityIDsWith(s, kind), "no %s", kind)
			}
			assert.False(t, d.isChallengeRoom(vault.Room))
		})
	}
}

// vaultRun is floor 1 of the first seeded run of delvers with a forced vault,
// every delver in the start room, no monster on the floor, each told what it
// is refused.
func vaultRun(t *testing.T, delvers int) (*Session, []uuid.UUID, []*ecs.Entity) {
	t.Helper()
	for seed := uint64(1); seed <= 40; seed++ {
		s, ids := dungeonRun(t, seed, delvers, 0, forcedChallenge(components.ChallengeVault))
		if s.dungeon == nil || soleChallenge(s.dungeon) == nil {
			continue
		}
		s.sender = &recordingSender{}
		clearMonsters(s)
		var bodies []*ecs.Entity
		for _, id := range ids {
			b := delverEntity(t, s, id)
			farFrom(t, s, b)
			bodies = append(bodies, b)
		}
		return s, ids, bodies
	}
	require.Fail(t, "no seed in 1..40 lays a vault on floor 1")
	return nil, nil, nil
}

// insideVault is the centre of the vault room's cell farthest from its chest.
func insideVault(t *testing.T, s *Session) point {
	t.Helper()
	d, chest := s.dungeon, transformOf(t, theVaultChest(t, s))
	_, pc := portcullisOf(t, s)
	best, at := -1.0, point{}
	d.eachRoomCell(pc.Room, func(c int) {
		p := d.cellCentre(components.Cell{X: c % d.layout.Cols, Y: c / d.layout.Cols})
		if d.regionAt(p.x, p.y) == 0 || d.roomAt(p.x, p.y) != pc.Room {
			return
		}
		if dist := math.Hypot(p.x-chest.X, p.y-chest.Y); dist > best {
			best, at = dist, p
		}
	})
	require.GreaterOrEqual(t, best, 0.0, "the vault has a cell")
	return at
}

// theVaultChest is the vault's chest.
func theVaultChest(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	chest, ok := s.EntityManager.GetEntity(challengeOfKind(t, s, components.ChallengeVault).Chest)
	require.True(t, ok)
	return chest
}

// stand puts body's centre on p.
func stand(t *testing.T, body *ecs.Entity, p point) {
	t.Helper()
	at := transformOf(t, body)
	at.X, at.Y = p.x, p.y
}

// wiredState is the floor as the wire carries it.
func wiredState(t *testing.T, s *Session) *types.BackendGameState {
	t.Helper()
	state, err := serializer.NewStateSerializer(s.EntityManager, nil).SerializeBackendState(context.Background(), s.ID, s.worldType, s.EntityManager.GetAllEntities())
	require.NoError(t, err)
	return state
}

// wiredBarrier is the portcullis as the wire carries it.
func wiredBarrier(t *testing.T, s *Session, barrier *ecs.Entity) *types.BarrierState {
	t.Helper()
	state := wiredState(t, s)
	for _, b := range state.Barriers {
		if b.EntityID == barrier.ID {
			return b
		}
	}
	require.Fail(t, "the portcullis is not on the wire")
	return nil
}

// wiredWinch is the winch as the wire carries it.
func wiredWinch(t *testing.T, s *Session, winch *ecs.Entity) *types.SealPieceState {
	t.Helper()
	state := wiredState(t, s)
	for _, p := range state.SealPieces {
		if p.EntityID == winch.ID {
			return p
		}
	}
	require.Fail(t, "the winch is not on the wire")
	return nil
}

// assertPortcullis is the portcullis open or shut, to bodies, monster paths,
// its winch and the wire alike.
func assertPortcullis(t *testing.T, s *Session, open bool, msg string) {
	t.Helper()
	barrier, pc := portcullisOf(t, s)
	winch, piece := theWinch(t, s)
	assert.Equal(t, open, barrierOpen(barrier), "%s: open", msg)
	bc, _ := barrier.GetComponent(ecs.ComponentTypeBarrier)
	for _, c := range bc.(*components.BarrierComponent).Cells {
		assert.Equal(t, open, s.navGrid.Walkable(c.X, c.Y), "%s: cell %v walkable", msg, c)
	}
	assert.Equal(t, open, piece.Active, "%s: the winch shows it", msg)
	assert.Equal(t, open, wiredWinch(t, s, winch).Active, "%s: the winch's active on the wire", msg)
	wired := wiredBarrier(t, s, barrier)
	assert.Equal(t, string(components.BarrierPortcullis), wired.Kind)
	assert.Equal(t, open, wired.Open, "%s: open on the wire", msg)
	assert.Equal(t, pc.WindowLeft, wired.ClosesIn, "%s: closes_in only while a window runs", msg)
}

// R22-R23, §E R32-R33, Edge States: a pull opens the portcullis for
// WinchWindow, or WinchWindowSolo with one delver in play, sent as closes_in.
// After the window a delver inside holds it open, closes_in gone; once they
// step out it drops on the next tick.
func TestVault_APullOpensItForTheWindow_ADelverInsideHoldsIt(t *testing.T) {
	for _, tt := range []struct {
		delvers int
		window  float64
	}{{1, WinchWindowSolo}, {2, WinchWindow}} {
		t.Run(map[int]string{1: "solo", 2: "a party"}[tt.delvers], func(t *testing.T) {
			s, ids, bodies := vaultRun(t, tt.delvers)
			winch, _ := theWinch(t, s)
			_, pc := portcullisOf(t, s)
			assertPortcullis(t, s, false, "from the build")

			pull(t, s, ids[0], winch)
			farFrom(t, s, bodies[0])

			assert.InDelta(t, tt.window, pc.WindowLeft, 1e-9, "the window, sized by who is in play")
			assertPortcullis(t, s, true, "pulled")
			passSeconds(s, tt.window-0.5)
			assertPortcullis(t, s, true, "inside the window")
			assert.Positive(t, wiredBarrier(t, s, onlyEntity(t, s, ecs.ComponentTypePortcullis)).ClosesIn)

			stand(t, bodies[0], insideVault(t, s))
			passSeconds(s, 1)
			assertPortcullis(t, s, true, "held by the delver inside")
			assert.Zero(t, pc.WindowLeft, "the window has run out")

			farFrom(t, s, bodies[0])
			tick(s)
			assertPortcullis(t, s, false, "dropped once they stepped out")
		})
	}
}

// R23, Edge States: once its window has run out, a portcullis holds while a
// body (a delver or a monster) stands over its cells or a delver in the vault
// room, and drops otherwise: a monster, an ally or the hound left inside the
// room does not hold it, nor a delver out of play.
func TestVault_AfterTheWindow_WhatHoldsIt(t *testing.T) {
	onCell := func(s *Session) point {
		barrier, _ := portcullisOf(t, s)
		return s.dungeon.cellCentre(doorCellsOf(barrier)[0])
	}
	for _, tt := range []struct {
		name  string
		ready func(t *testing.T, s *Session, delver *ecs.Entity)
		holds bool
	}{
		{"nobody", func(*testing.T, *Session, *ecs.Entity) {}, false},
		{"a delver inside", func(t *testing.T, s *Session, delver *ecs.Entity) { stand(t, delver, insideVault(t, s)) }, true},
		{"a delver on its cells", func(t *testing.T, s *Session, delver *ecs.Entity) { stand(t, delver, onCell(s)) }, true},
		{"a dead delver inside", func(t *testing.T, s *Session, delver *ecs.Entity) {
			stand(t, delver, insideVault(t, s))
			healthComponentOf(delver).CurrentHealth = 0
		}, false},
		{"a monster on its cells", func(t *testing.T, s *Session, _ *ecs.Entity) {
			at := onCell(s)
			CreateMonsterEntity(s.EntityManager, MonsterConfig{Archetype: components.MonsterArchetypeGhoul, Level: 1, X: at.x, Y: at.y})
		}, true},
		{"a monster inside", func(t *testing.T, s *Session, _ *ecs.Entity) {
			at := insideVault(t, s)
			CreateMonsterEntity(s.EntityManager, MonsterConfig{Archetype: components.MonsterArchetypeGhoul, Level: 1, X: at.x, Y: at.y})
		}, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s, ids, bodies := vaultRun(t, 1)
			winch, _ := theWinch(t, s)
			_, pc := portcullisOf(t, s)
			pull(t, s, ids[0], winch)
			farFrom(t, s, bodies[0])
			pc.WindowLeft = 0
			tt.ready(t, s, bodies[0])

			// the watch alone, so nothing walks off
			s.watchPortcullises(1/float64(constants.GameFrameRate), s.EntityManager.GetAllEntities())

			assertPortcullis(t, s, tt.holds, tt.name)
		})
	}
}

// R22: a pull while the window runs restarts it, and a pull once it has shut
// opens it again.
func TestVault_APullMidWindowRestartsIt(t *testing.T) {
	s, ids, bodies := vaultRun(t, 1)
	winch, _ := theWinch(t, s)
	_, pc := portcullisOf(t, s)

	pull(t, s, ids[0], winch)
	passSeconds(s, WinchWindowSolo/2)
	pull(t, s, ids[0], winch)
	assert.InDelta(t, WinchWindowSolo, pc.WindowLeft, 1e-9, "restarted")

	farFrom(t, s, bodies[0])
	passSeconds(s, WinchWindowSolo+0.1)
	assertPortcullis(t, s, false, "shut after the restarted window")
	pull(t, s, ids[0], winch)
	assertPortcullis(t, s, true, "pulled again")
}

// R25: an interact on a shut portcullis is refused portcullis_shut and an
// open one door_open; neither changes it.
func TestVault_AnInteractOnThePortcullisIsRefused(t *testing.T) {
	s, ids, bodies := vaultRun(t, 1)
	barrier, _ := portcullisOf(t, s)
	winch, _ := theWinch(t, s)
	sender := s.sender.(*recordingSender)
	reachIt := func() {
		at := transformOf(t, barrier)
		stand(t, bodies[0], point{at.X, at.Y})
		require.NoError(t, s.handleInteract(ids[0], barrier.ID))
	}

	reachIt()
	assertPortcullis(t, s, false, "a hand lifts nothing")
	pull(t, s, ids[0], winch)
	reachIt()
	assertPortcullis(t, s, true, "nor drops it")

	assert.Equal(t, []string{RefusalPortcullisShut, RefusalDoorOpen}, refusalsTo(sender, ids[0]))
}

// R24, Edge States: the lift entry point opens a shut portcullis, or one open
// on a window, for good: its window stops, closes_in goes, and no window
// shuts it again. One already open for good, or held open after its window,
// is refused portcullis_open, left as it was; a barrier that is no
// portcullis is not found.
func TestLiftPortcullis_ForGood_OrRefused(t *testing.T) {
	for _, tt := range []struct {
		name  string
		ready func(t *testing.T, s *Session, id uuid.UUID)
		err   error
	}{
		{"shut", func(*testing.T, *Session, uuid.UUID) {}, nil},
		{"mid-window", func(t *testing.T, s *Session, id uuid.UUID) {
			winch, _ := theWinch(t, s)
			pull(t, s, id, winch)
		}, nil},
		{"held after its window", func(t *testing.T, s *Session, id uuid.UUID) {
			winch, _ := theWinch(t, s)
			pull(t, s, id, winch)
			_, pc := portcullisOf(t, s)
			pc.WindowLeft = 0
		}, ErrPortcullisOpen},
		{"lifted already", func(t *testing.T, s *Session, id uuid.UUID) {
			barrier, _ := portcullisOf(t, s)
			require.NoError(t, s.LiftPortcullis(barrier.ID, id))
		}, ErrPortcullisOpen},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s, ids, bodies := vaultRun(t, 1)
			barrier, pc := portcullisOf(t, s)
			tt.ready(t, s, ids[0])
			farFrom(t, s, bodies[0])
			was := *pc

			err := s.LiftPortcullis(barrier.ID, ids[0])

			if tt.err != nil {
				assert.ErrorIs(t, err, tt.err)
				assert.Equal(t, was, *pc, "left as it was")
				return
			}
			require.NoError(t, err)
			assert.True(t, pc.Lifted)
			assertPortcullis(t, s, true, "lifted")
			assert.Zero(t, wiredBarrier(t, s, barrier).ClosesIn, "no window runs")
			passSeconds(s, WinchWindowSolo+1)
			assertPortcullis(t, s, true, "no window drops it")
		})
	}
	t.Run("no portcullis", func(t *testing.T) {
		s, ids, _ := vaultRun(t, 1)
		others := 0
		for _, kind := range []components.BarrierKind{components.BarrierGate, components.BarrierSecretDoor, components.BarrierPit} {
			for _, b := range barriersOfKind(s, kind) {
				others++
				was := barrierOpen(b)
				assert.ErrorIs(t, s.LiftPortcullis(b.ID, ids[0]), ErrEntityNotFound, "a %s", kind)
				assert.Equal(t, was, barrierOpen(b), "the %s as it was", kind)
			}
		}
		require.Positive(t, others, "the floor has a barrier that is no portcullis")
	})
}

// walkCells steers the delver along path, cell centre to cell centre at the
// paced walk, kept standing, for at most limit ticks; the ticks it took, or
// limit+1 when it did not arrive.
func walkCells(t *testing.T, s *Session, delver *ecs.Entity, path []components.Cell, limit int) int {
	t.Helper()
	vc, _ := delver.GetComponent(ecs.ComponentTypeVelocity)
	velocity := vc.(*components.VelocityComponent)
	defer func() { velocity.VX, velocity.VY = 0, 0 }()
	step := velocity.Speed / float64(constants.GameFrameRate)
	at := transformOf(t, delver)
	next := 0
	for n := 1; n <= limit; n++ {
		goal := s.dungeon.cellCentre(path[next])
		dx, dy := goal.x-at.X, goal.y-at.Y
		if dist := math.Hypot(dx, dy); dist <= step {
			if next++; next == len(path) {
				return n
			}
			goal = s.dungeon.cellCentre(path[next])
			dx, dy = goal.x-at.X, goal.y-at.Y
		}
		dist := math.Hypot(dx, dy)
		velocity.VX, velocity.VY = dx/dist, dy/dist
		keepStanding(s.EntityManager)
		tick(s)
	}
	return limit + 1
}

// pathTo is a shortest 4-neighbour walk over d's cells from one cell to
// another, both ends included.
func pathTo(t *testing.T, d *dungeonFloor, from, to components.Cell) []components.Cell {
	t.Helper()
	dist := d.walkFrom(to)
	cols := d.layout.Cols
	require.GreaterOrEqual(t, dist[from.Y*cols+from.X], 0, "a walk from %v to %v", from, to)
	path := []components.Cell{from}
	for c := from; c != to; {
		for _, n := range []components.Cell{{X: c.X + 1, Y: c.Y}, {X: c.X - 1, Y: c.Y}, {X: c.X, Y: c.Y + 1}, {X: c.X, Y: c.Y - 1}} {
			if n.X >= 0 && n.Y >= 0 && n.X < cols && n.Y < d.layout.Rows && dist[n.Y*cols+n.X] == dist[c.Y*cols+c.X]-1 {
				c = n
				break
			}
		}
		path = append(path, c)
	}
	return path
}

// R7, R26, User Story 10: a solo delver with no page pulls the winch and walks
// from it into the vault before its window runs out, and can open the chest.
func TestVault_ASoloDelverPullsTheWinchAndWalksIn(t *testing.T) {
	s, ids, bodies := vaultRun(t, 1)
	d := s.dungeon
	winch, piece := theWinch(t, s)
	inside := insideVault(t, s)

	window := castTicks(WinchWindowSolo)

	pull(t, s, ids[0], winch)
	path := pathTo(t, d, piece.Cell, d.cellOf(inside))
	took := walkCells(t, s, bodies[0], path, window)

	assert.LessOrEqual(t, took, window, "in the vault inside the window")
	t.Logf("%d cells walked in %d of the window's %d ticks", len(path), took, window)
	at := transformOf(t, bodies[0])
	assert.Equal(t, soleChallenge(d).room, d.roomAt(at.X, at.Y), "in the vault room")
	assertPortcullis(t, s, true, "it holds over them")
	stand(t, bodies[0], point{transformOf(t, theVaultChest(t, s)).X, transformOf(t, theVaultChest(t, s)).Y + 30})
	reach(t, s, ids[0], theVaultChest(t, s).ID)
	assert.NotNil(t, timedOpenOf(bodies[0]), "the chest opens to them")
}
