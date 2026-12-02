package passivetree

// ResetGoldPerLevel is the reset's price per character level, in whole gold
// (FS-8RZ51 §Change: A reset at the Confessor U1). It is 0, so every reset is
// free today; raising it is the whole change a fee needs.
const ResetGoldPerLevel int64 = 0

// ResetPrice is what unlearning the whole tree costs a character of level, in
// whole gold: level × ResetGoldPerLevel (U1). The server's word; the client
// only shows it (U2).
func ResetPrice(level int32) int64 {
	return int64(level) * ResetGoldPerLevel
}
