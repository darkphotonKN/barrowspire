package account

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/usecase"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

func bankedBody(t *testing.T, ev *events.CurrencyBankedEvent) []byte {
	t.Helper()
	body, err := proto.Marshal(ev)
	require.NoError(t, err)
	return body
}

// FS-T60CR §C R15: the payload is a protobuf CurrencyBankedEvent. A delivery
// decodes to the use case's command, amounts and all; a negative amount is
// passed through for the account to refuse.
func TestBankEscapeCommandFrom_ValidEvent_DecodesTheCommand(t *testing.T) {
	eventID, memberID := uuid.New(), uuid.New()
	now := time.Now()

	cmd, err := bankEscapeCommandFrom(bankedBody(t, &events.CurrencyBankedEvent{
		EventId:     eventID.String(),
		SessionId:   uuid.NewString(),
		MemberId:    memberID.String(),
		CharacterId: uuid.NewString(),
		Gold:        40,
		Diamonds:    1,
		Fulgurite:   -2,
	}), now)

	require.NoError(t, err)
	assert.Equal(t, usecase.BankEscapeCommand{
		EventID: eventID, MemberID: memberID, Gold: 40, Diamonds: 1, Fulgurite: -2, Now: now,
	}, cmd)
}

// R17: a payload that will not decode can never bank, so it is unbankable and
// parked at once rather than retried.
func TestBankEscapeCommandFrom_BadPayload_IsUnbankable(t *testing.T) {
	tests := []struct {
		name string
		body []byte
	}{
		{"not protobuf", []byte("{not a currency.banked event")},
		{"no event id", bankedBody(t, &events.CurrencyBankedEvent{MemberId: uuid.NewString(), Gold: 40})},
		{"no member id", bankedBody(t, &events.CurrencyBankedEvent{EventId: uuid.NewString(), Gold: 40})},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := bankEscapeCommandFrom(tt.body, time.Now())
			assert.ErrorIs(t, err, usecase.ErrUnbankable)
		})
	}
}

// R17: a transient failure (the database down, ErrMaxRetries from a contended
// account) walks the delay queues and is then parked; an unbankable event is
// parked on its first delivery; a redelivery is acked.
func TestDecideBankedAck(t *testing.T) {
	dbDown := errors.New("database is down")
	contended := fmt.Errorf("bank escape: %w", usecase.ErrMaxRetries)
	unbankable := fmt.Errorf("bank escape: %w", usecase.ErrUnbankable)

	tests := []struct {
		name       string
		err        error
		retryCount int
		want       ackDecision
	}{
		{"banked acks", nil, 0, ackDone},
		{"a redelivery acks", fmt.Errorf("x: %w", commonconstants.ErrAlreadyProcessed), 0, ackAlreadyProcessed},
		{"database down waits in a retry queue", dbDown, 0, retryLater},
		{"exhausted OCC retries wait in a retry queue", contended, 1, retryLater},
		{"retries exhausted parks", dbDown, len(retryDelays), deadLetter},
		{"unbankable parks at once", unbankable, 0, deadLetter},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, decideBankedAck(tt.err, tt.retryCount))
		})
	}
}
