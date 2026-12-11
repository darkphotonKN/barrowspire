package components

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"

// NPCFunction is what talking to an NPC opens.
//
// A function NPC *is* the entry point to something the hub offers, rather than
// decoration — the established way to reach anything there, so expect this list
// to grow. An NPC with no function is an ambient one: a resident, there to make
// the place feel inhabited. Vocabulary: game-service/CONTEXT.md.
type NPCFunction string

const (
	// NPCFunctionNone is an ambient resident, who opens nothing.
	NPCFunctionNone NPCFunction = ""
	// NPCFunctionStoryteller tells the hub's story and opens nothing. The
	// Spire is entered at its gate, never through an NPC. FS-0XMCP §Requirements 23.
	NPCFunctionStoryteller NPCFunction = "storyteller"
	// NPCFunctionStorekeeper opens the loadout.
	NPCFunctionStorekeeper NPCFunction = "storekeeper"
	// NPCFunctionConfessor is the chapel's Confessor, who unlearns a
	// character's passive tree. He stays a fixed resident, standing where the
	// map puts him. FS-8RZ51 § Change: A reset at the Confessor, U30.
	NPCFunctionConfessor NPCFunction = "confessor"
	// NPCFunctionNoticeBoard is the hub's notice board: no person but a fixed
	// NPC all the same, where board quests are taken and handed in. FS-S7HGK
	// §A R2.
	NPCFunctionNoticeBoard NPCFunction = "notice_board"
)

// WanderRegion is the patch of the hub a resident keeps to.
//
// Confining them is what keeps a hub legible: residents belong to a quarter, so
// a delver can say "by the fire" and be understood, and nobody drifts across the
// whole map over an afternoon.
type WanderRegion struct {
	X, Y, W, H float64

	Wandering
}

// Wandering is how a walk between random destinations is going: where it is
// headed, how long it stands on arrival, and whether it has stalled. Hub
// residents and monsters walk the same way.
type Wandering struct {
	// Where they are currently headed, and how long they stand once they arrive.
	DestinationX, DestinationY float64
	HasDestination             bool
	PauseRemaining             float64

	// How long they have failed to get closer. Random walk against hard
	// collision corners a walker permanently without this.
	StalledFor     float64
	LastDistanceSq float64
}

type NPCComponent struct {
	// ID is their stable NPC id, unique within their world: a literal in the
	// map data, never derived from Name, so renaming them leaves it alone.
	// Quest definitions name NPCs by it. FS-VHYYH §A R7.
	ID string
	// Shown above them, so a delver can tell who they are talking to.
	Name string
	// What talking to them opens, if anything.
	Function NPCFunction
	// Set for a wandering resident; nil for a function NPC or a fixed resident,
	// who stand still.
	Wander *WanderRegion
	// Listening is set, on the tick, while at least one player is in a
	// conversation with this wandering resident: they stand where they are,
	// their walk kept for when the last conversation ends. FacingX, FacingY is
	// the way they turn meanwhile, towards the player who opened a
	// conversation with them last; zero when not listening. FS-29KSH §
	// Change: A resident stops while a player talks to them, R43, R47.
	Listening        bool
	FacingX, FacingY float64
	// How they look, e.g. "green_skirt". Authored in the hub's map data so a
	// resident looks the same to everyone and after a restart. Empty means the
	// client picks something sensible.
	Appearance string
}

func (n *NPCComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeNPC
}

func NewNPCComponent(name string, function NPCFunction) *NPCComponent {
	return &NPCComponent{Name: name, Function: function}
}
