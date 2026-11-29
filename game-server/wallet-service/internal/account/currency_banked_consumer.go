package account

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/usecase"
	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"
	"google.golang.org/protobuf/proto"
)

// bankEscapeHandler is the slice of the use case this consumer needs. Declared
// here because the consumer owns its interface.
type bankEscapeHandler interface {
	Handle(ctx context.Context, cmd usecase.BankEscapeCommand) error
}

// CurrencyBankedConsumer banks an escaped delver's run currency on
// currency.banked (FS-T60CR §C R17, ADR-0106 Decision 3). game-service writes
// the event in the same outbox transaction as the escape settlement; this is
// wallet's inbox side of it.
//
// Same retry topology as the signup consumer, under this queue's own names:
// a transient failure waits in the delay queues and is then parked. An event
// that can never bank (no account, a bad payload, a refused amount) is parked
// at once. Parked, never dropped: it is currency that has not landed yet, and
// it is replayed from the parking queue.
type CurrencyBankedConsumer struct {
	channel *amqp.Channel
	handler bankEscapeHandler
}

func NewCurrencyBankedConsumer(ch *amqp.Channel, handler bankEscapeHandler) *CurrencyBankedConsumer {
	return &CurrencyBankedConsumer{channel: ch, handler: handler}
}

const bankedQueue = commonconstants.WalletGameCurrencyBankedQueue

// SetupConsumer declares wallet's own queue and binds it to GAME's exchange.
//
// It declares game.events too, with identical parameters, so booting wallet
// before game-service is a wait, not a 404 on the bind (as SetupConsumer does
// for auth.events).
func (c *CurrencyBankedConsumer) SetupConsumer() error {
	return declareConsumerTopology(c.channel,
		commonconstants.GameEventsExchange, bankedQueue, commonconstants.CurrencyBanked)
}

func (c *CurrencyBankedConsumer) Listen() {
	go c.consume()
	slog.Info("Wallet consumer listening for currency.banked")
}

func (c *CurrencyBankedConsumer) consume() {
	msgs, err := c.channel.Consume(
		bankedQueue,
		"",
		false, // MANUAL ack: see handle
		false,
		false,
		false,
		nil,
	)
	if err != nil {
		slog.Error("Failed to register wallet currency banked consumer", "error", err)
		return
	}

	for msg := range msgs {
		c.handle(msg)
	}
}

func (c *CurrencyBankedConsumer) handle(msg amqp.Delivery) {
	retryCount := retryCountOf(msg)

	cmd, err := bankEscapeCommandFrom(msg.Body, time.Now())
	if err == nil {
		err = c.handler.Handle(context.Background(), cmd)
	}

	logArgs := []any{"event_id", cmd.EventID, "member_id", cmd.MemberID,
		"gold", cmd.Gold, "diamonds", cmd.Diamonds, "fulgurite", cmd.Fulgurite}

	switch decideBankedAck(err, retryCount) {
	case ackDone:
		msg.Ack(false)
		slog.Info("Banked escape currency", logArgs...)

	case ackAlreadyProcessed:
		msg.Ack(false)
		slog.Info("currency.banked already processed, acking", logArgs...)

	case retryLater:
		slog.Warn("Failed to bank escape currency, retrying after delay",
			append(logArgs, "retry", retryCount+1, "delay", retryDelays[retryCount], "error", err)...)
		forward(c.channel, msg, retryQueueName(bankedQueue, retryCount), retryCount+1)

	case deadLetter:
		slog.Error("Failed to bank escape currency, parking",
			append(logArgs, "queue", parkingQueueName(bankedQueue), "error", err)...)
		forward(c.channel, msg, parkingQueueName(bankedQueue), retryCount)
	}
}

// bankEscapeCommandFrom decodes a delivery. A body that is not a
// CurrencyBankedEvent, or one with no usable event or member id, can never bank:
// it answers ErrUnbankable so it is parked at once. Amounts pass through as
// sent; the account refuses a negative one.
func bankEscapeCommandFrom(body []byte, now time.Time) (usecase.BankEscapeCommand, error) {
	var ev events.CurrencyBankedEvent
	if err := proto.Unmarshal(body, &ev); err != nil {
		return usecase.BankEscapeCommand{}, fmt.Errorf("decoding currency.banked: %w: %w", usecase.ErrUnbankable, err)
	}

	eventID, err := uuid.Parse(ev.GetEventId())
	if err != nil {
		return usecase.BankEscapeCommand{}, fmt.Errorf("currency.banked event id %q: %w: %w", ev.GetEventId(), usecase.ErrUnbankable, err)
	}

	memberID, err := uuid.Parse(ev.GetMemberId())
	if err != nil {
		return usecase.BankEscapeCommand{}, fmt.Errorf("currency.banked member id %q: %w: %w", ev.GetMemberId(), usecase.ErrUnbankable, err)
	}

	return usecase.BankEscapeCommand{
		EventID:   eventID,
		MemberID:  memberID,
		Gold:      int(ev.GetGold()),
		Diamonds:  int(ev.GetDiamonds()),
		Fulgurite: int(ev.GetFulgurite()),
		Now:       now,
	}, nil
}

// decideBankedAck is the signup consumer's policy with one addition: an
// unbankable event is parked at once, since no retry can make it bank.
func decideBankedAck(err error, retryCount int) ackDecision {
	if errors.Is(err, usecase.ErrUnbankable) {
		return deadLetter
	}
	return decideAck(err, retryCount)
}
