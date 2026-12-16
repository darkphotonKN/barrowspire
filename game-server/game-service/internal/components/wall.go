package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// WallDressing names what a field keep-out is dressed as on the client, where
// its size alone cannot tell (FS-X2F2H §Change: A sprawling Meadows R73). The
// zero value is none: the client dresses the wall by its size, as every hub,
// run and Forest wall is dressed.
type WallDressing string

const (
	// WallDressingNone is a wall dressed by its size.
	WallDressingNone WallDressing = ""
	// WallDressingWater is still water: a pond, a stream.
	WallDressingWater WallDressing = "water"
	// WallDressingHedge is a hedgerow.
	WallDressingHedge WallDressing = "hedge"
	// WallDressingDen is a wolf den's rock overhang.
	WallDressingDen WallDressing = "den"
	// WallDressingRuin is a ruin's broken walls: the Fen's Drowned Chapel
	// (FS-T1V3G §A R4).
	WallDressingRuin WallDressing = "ruin"
	// WallDressingCampFire is a bandit camp's fire (FS-W7RM2 §C R10).
	WallDressingCampFire WallDressing = "camp_fire"
	// WallDressingTent is a bandit camp's tent (FS-W7RM2 §C R10).
	WallDressingTent WallDressing = "tent"
	// WallDressingWall is a castle floor's wall, derived from its cells'
	// shared edges (FS-94CK3 §B R11).
	WallDressingWall WallDressing = "wall"
	// WallDressingPillar is a castle hall's 40 × 40 pillar (FS-94CK3 §B R11).
	WallDressingPillar WallDressing = "pillar"
	// The furniture kinds a castle hall's furnishings are dressed as, each as
	// itself (FS-94CK3 §B R11).
	WallDressingLongTable    WallDressing = "long_table"
	WallDressingHighTable    WallDressing = "high_table"
	WallDressingAltarDais    WallDressing = "altar_dais"
	WallDressingBookcase     WallDressing = "bookcase"
	WallDressingReadingTable WallDressing = "reading_table"
	WallDressingThrone       WallDressing = "throne"
	// The pieces a plain room or corridor stands, a few each, reused from the
	// castle's baked dressing (FS-94CK3 §Change: Owner review 2026-12-06, OR8).
	WallDressingBench       WallDressing = "bench"
	WallDressingArmourStand WallDressing = "armour_stand"
	WallDressingWeaponRack  WallDressing = "weapon_rack"
	WallDressingBed         WallDressing = "bed"
	WallDressingCradle      WallDressing = "cradle"
	WallDressingMapTable    WallDressing = "map_table"
	// WallDressingWatchtower is a ruined watchtower (FS-94CK3 §B R9).
	WallDressingWatchtower WallDressing = "watchtower"
	// WallDressingStatue is a toppled statue (FS-94CK3 §B R9).
	WallDressingStatue WallDressing = "statue"
	// WallDressingCairn is a cairn of helms (FS-94CK3 §B R9).
	WallDressingCairn WallDressing = "cairn"
	// WallDressingCastleCurtain is Castle Varnhold's curtain wall, the keep
	// behind it (FS-94CK3 §E R22).
	WallDressingCastleCurtain WallDressing = "castle_curtain"
	// WallDressingCastleTower is one of Castle Varnhold's corner towers.
	WallDressingCastleTower WallDressing = "castle_tower"
	// WallDressingCastleGatehouse is Castle Varnhold's gatehouse.
	WallDressingCastleGatehouse WallDressing = "castle_gatehouse"

	// The Ashmar Sands' kinds (FS-RSRDG §A R9): sandstone rock, a
	// half-buried statue, an obelisk, a carved stele, a tomb's mastaba and an
	// oasis palm; the statue is WallDressingStatue, shared with the Barrens'
	// toppled one, and its pool is WallDressingWater.
	WallDressingOutcrop WallDressing = "outcrop"
	WallDressingObelisk WallDressing = "obelisk"
	WallDressingStele   WallDressing = "stele"
	WallDressingMastaba WallDressing = "mastaba"
	WallDressingPalm    WallDressing = "palm"

	// The tombs' kinds (FS-RSRDG §B R11, R17): a brazier, a dressing
	// sarcophagus with no monster in it, a burial's canopic jars and a
	// collapsed passage's rubble; a tomb's walls are WallDressingWall.
	WallDressingBrazier     WallDressing = "brazier"
	WallDressingSarcophagus WallDressing = "sarcophagus"
	WallDressingCanopic     WallDressing = "canopic"
	WallDressingRubble      WallDressing = "rubble"

	// Ain Veshan's kinds (FS-R1SG7 §C R10): the miracle fountain on its
	// plaza, Veshani's shrine, the well-digger's dry shaft and the empty
	// dovecote; its channels are WallDressingWater and its date palms
	// WallDressingPalm.
	WallDressingFountain WallDressing = "fountain"
	WallDressingShrine   WallDressing = "shrine"
	WallDressingShaft    WallDressing = "shaft"
	WallDressingDovecote WallDressing = "dovecote"

	// WallDressingCliff is a tall sandstone cliff: the two flanks and the
	// back of the Sands' cleft, the way into Ain Veshan (FS-R1SG7 §B R7).
	WallDressingCliff WallDressing = "cliff"
)

type WallComponent struct {
	HouseID       uuid.UUID
	WallID        uuid.UUID
	Width, Height float64
	// Dressing is the field keep-out's dressing kind; none for every other wall.
	Dressing WallDressing
}

func (d *WallComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeWall
}

func NewWallComponent(houseID uuid.UUID, wallID uuid.UUID, width, height float64) *WallComponent {
	return &WallComponent{HouseID: houseID, WallID: wallID, Width: width, Height: height}
}
