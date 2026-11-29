package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonutils "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/domain/account"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// escapeAccounts is the slice of the repository banking needs, declared HERE
// because the consumer owns its interfaces.
type escapeAccounts interface {
	FindByMemberIDTx(ctx context.Context, tx *sqlx.Tx, memberID uuid.UUID) (*account.Account, error)
	SaveTx(ctx context.Context, tx *sqlx.Tx, acc *account.Account, before account.AccountSnapshot) error
}

// BankEscapeUC banks an escaped delver's run currency on currency.banked
// (FS-T60CR §C R17, ADR-0106 Decision 3): the inbox mark and the escape credit
// commit in ONE transaction, so a redelivery finds the mark and credits nothing,
// and a failure after the mark rolls the mark back with the credit.
//
// Banked currency enters the economy with no counterparty, as a mail credit
// does, so it writes no ledger entry (R18, ADR-0006).
type BankEscapeUC struct {
	db       *sqlx.DB
	accounts escapeAccounts
	inbox    inboxMarker
}

func NewBankEscapeUC(db *sqlx.DB, accounts escapeAccounts, inbox inboxMarker) *BankEscapeUC {
	return &BankEscapeUC{db: db, accounts: accounts, inbox: inbox}
}

// ErrUnbankable marks an event that can never bank however often it is retried:
// no account for the member, or amounts the escape credit refuses. The consumer
// parks it at once (R17). Nothing is credited and the inbox mark rolls back with
// the transaction, so a replay from the parking queue can still bank it.
var ErrUnbankable = errors.New("currency.banked event cannot be banked")

// BankEscapeCommand is one currency.banked event, decoded. EventID is the
// inbound event's id: the inbox key.
type BankEscapeCommand struct {
	EventID   uuid.UUID
	MemberID  uuid.UUID
	Gold      int
	Diamonds  int
	Fulgurite int
	Now       time.Time
}

func (uc *BankEscapeUC) Handle(ctx context.Context, cmd BankEscapeCommand) error {
	return withRetry(ctx, func() error {
		return commonutils.ExecTx(ctx, uc.db, nil, func(tx *sqlx.Tx) error {
			marked, err := uc.inbox.MarkEventProcessed(ctx, tx, cmd.EventID, commonconstants.CurrencyBanked)
			if err != nil {
				return fmt.Errorf("bank escape marking event %s processed: %w", cmd.EventID, err)
			}
			if !marked {
				return commonconstants.ErrAlreadyProcessed
			}

			acc, err := uc.accounts.FindByMemberIDTx(ctx, tx, cmd.MemberID)
			if errors.Is(err, commonconstants.ErrNotFound) {
				return fmt.Errorf("bank escape: no account for member %s: %w: %w", cmd.MemberID, ErrUnbankable, err)
			}
			if err != nil {
				return fmt.Errorf("bank escape finding member %s: %w", cmd.MemberID, err)
			}

			before := acc.Snapshot()
			if err := acc.CreditEscape(cmd.Gold, cmd.Diamonds, cmd.Fulgurite, cmd.Now); err != nil {
				return fmt.Errorf("bank escape crediting member %s: %w: %w", cmd.MemberID, ErrUnbankable, err)
			}

			if err := uc.accounts.SaveTx(ctx, tx, acc, before); err != nil {
				return fmt.Errorf("bank escape saving member %s: %w", cmd.MemberID, err)
			}

			return nil
		})
	})
}
