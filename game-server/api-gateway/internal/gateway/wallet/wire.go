package wallet

import pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/wallet"

// WalletAccount is the signed-in member's balances (FS-8EGFA §API surface): the
// tradeable gold, and the diamonds and fulgurite banked by escapes, which are
// credited but never traded (FS-T60CR §API surface).
//
// No omitempty anywhere: a zero is a real balance, and the gin handler this
// replaces dropped zeros from the wire. No account id, member id or timestamps;
// the account is always the caller's own.
type WalletAccount struct {
	Gold          int64 `json:"gold" doc:"Total gold on the account."`
	HeldGold      int64 `json:"heldGold" doc:"Gold reserved by open bids."`
	AvailableGold int64 `json:"availableGold" doc:"Gold spendable now: gold minus heldGold."`
	Diamonds      int64 `json:"diamonds" minimum:"0" doc:"Diamonds banked on the account."`
	Fulgurite     int64 `json:"fulgurite" minimum:"0" doc:"Fulgurite banked on the account."`
}

func walletAccountFromProto(res *pb.GetAccountResponse) WalletAccount {
	return WalletAccount{
		Gold:          res.GetGold(),
		HeldGold:      res.GetHeldGold(),
		AvailableGold: res.GetAvailableGold(),
		Diamonds:      res.GetDiamonds(),
		Fulgurite:     res.GetFulgurite(),
	}
}
