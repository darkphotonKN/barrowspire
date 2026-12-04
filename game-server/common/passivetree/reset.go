package passivetree

// ResetGoldPerPoint is the reset's price per point spent in the tree, in
// whole gold (FS-8RZ51 §Change: Reset price by points spent P2). The one
// tunable of the price; ADR-0112 says what must be stored before it is raised.
const ResetGoldPerPoint int64 = 1

// ResetPrice is what unlearning the whole tree costs a character holding
// held, in whole gold: Spent(held) × ResetGoldPerPoint (P2). The level is no
// part of it (P3). The server's word; the client only shows it.
func ResetPrice(held Ranks) int64 {
	return int64(Spent(held)) * ResetGoldPerPoint
}
