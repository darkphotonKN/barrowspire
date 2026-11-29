package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/usecase"
	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"
)

// signupHandler is the slice of the use case this consumer needs. Declared here
// because the consumer owns its interface.
type signupHandler interface {
	Handle(ctx context.Context, cmd usecase.CreateAccountOnSignupCommand) error
}

// Consumer reacts to member.signedup by creating the member's gold account.
//
// Wallet learns about new members from the broker rather than being called at
// signup, so it adds no dependency to auth-service's login path — the property
// ADR-0014 exists to protect.
// retryDelays is how long a failed delivery waits before each retry. One delay
// queue per entry; a message's x-retry-count picks which one it waits in.
var retryDelays = []time.Duration{5 * time.Second, 30 * time.Second, 2 * time.Minute}

const retryCountHeader = "x-retry-count"

// The retry topology hangs off wallet's own queue name, never the publisher's
// exchange. A delay queue dead-letters through the default exchange straight
// back into wallet's queue — republishing to auth.events (or game.events) would
// redeliver the event to every other subscriber too. Each of wallet's consumers
// gets its own delay and parking queues, named off its work queue.
func retryQueueName(queue string, level int) string {
	return fmt.Sprintf("%s.retry-%d", queue, level+1)
}

func parkingQueueName(queue string) string {
	return queue + ".dlq"
}

var deadLetterQueue = parkingQueueName(commonconstants.WalletMemberSignedUpQueue)

type Consumer struct {
	channel *amqp.Channel
	handler signupHandler
}

func NewConsumer(ch *amqp.Channel, handler signupHandler) *Consumer {
	return &Consumer{channel: ch, handler: handler}
}

// SetupConsumer declares wallet's own queue and binds it to AUTH's exchange.
//
// It declares auth.events too, with identical parameters. AMQP declares are
// idempotent when they match, and binding to an exchange that does not exist
// yet fails with a 404 — so without this, booting wallet before auth is a fatal
// startup error rather than a wait. notification-service does the same for the
// exchanges it consumes.
func (c *Consumer) SetupConsumer() error {
	return declareConsumerTopology(c.channel,
		commonconstants.AuthEventsExchange,
		commonconstants.WalletMemberSignedUpQueue,
		commonconstants.MemberSignedUpEvent,
	)
}

// declareConsumerTopology declares everything one of wallet's consumers reads
// from: the publisher's topic exchange, wallet's own durable work queue bound
// to routingKey on it, and that queue's delay and parking queues.
func declareConsumerTopology(ch *amqp.Channel, exchange, queue, routingKey string) error {
	if err := ch.ExchangeDeclare(exchange, "topic", true, false, false, false, nil); err != nil {
		slog.Error("Failed to declare events exchange", "exchange", exchange, "error", err)
		return err
	}

	if _, err := ch.QueueDeclare(
		queue,
		true,  // durable
		false, // auto-delete
		false, // exclusive
		false, // no-wait
		nil,
	); err != nil {
		slog.Error("Failed to declare wallet work queue", "queue", queue, "error", err)
		return err
	}

	if err := ch.QueueBind(queue, routingKey, exchange, false, nil); err != nil {
		slog.Error("Failed to bind wallet work queue",
			"queue", queue, "key", routingKey, "exchange", exchange, "error", err)
		return err
	}

	if err := declareRetryTopology(ch, queue); err != nil {
		return err
	}

	slog.Info("Wallet consumer infrastructure ready", "exchange", exchange, "queue", queue, "key", routingKey)
	return nil
}

// declareRetryTopology declares queue's delay queues and its parking queue.
//
// The work queue itself carries no dead-letter arguments: failures are
// published here explicitly, then acked. Adding x-dead-letter-* to the existing
// durable work queue would change its arguments, and RabbitMQ refuses a
// redeclare with different arguments — wallet would fail to boot on any broker
// that already has the queue.
func declareRetryTopology(ch *amqp.Channel, queue string) error {
	for level, delay := range retryDelays {
		if _, err := ch.QueueDeclare(
			retryQueueName(queue, level),
			true, false, false, false,
			amqp.Table{
				"x-message-ttl":             int32(delay / time.Millisecond),
				"x-dead-letter-exchange":    "",
				"x-dead-letter-routing-key": queue,
			},
		); err != nil {
			slog.Error("Failed to declare wallet retry queue",
				"queue", retryQueueName(queue, level), "error", err)
			return err
		}
	}

	if _, err := ch.QueueDeclare(parkingQueueName(queue), true, false, false, false, nil); err != nil {
		slog.Error("Failed to declare wallet parking queue", "queue", parkingQueueName(queue), "error", err)
		return err
	}

	return nil
}

func (c *Consumer) Listen() {
	go c.consumeMemberSignedUp()
	slog.Info("Wallet consumer listening for member.signedup")
}

func (c *Consumer) consumeMemberSignedUp() {
	msgs, err := c.channel.Consume(
		commonconstants.WalletMemberSignedUpQueue,
		"",
		false, // MANUAL ack — see handleMemberSignedUp
		false,
		false,
		false,
		nil,
	)
	if err != nil {
		slog.Error("Failed to register wallet consumer", "error", err)
		return
	}

	for msg := range msgs {
		c.handleMemberSignedUp(msg)
	}
}

// handleMemberSignedUp never acks on a handler error.
//
// The consumer this replaced auto-acked, so a failure was discarded silently —
// a member whose account creation failed would never get one, and nothing would
// say so. Requeueing is safe here precisely because the use case is idempotent:
// the inbox records the event inside the same transaction as the account.
func (c *Consumer) handleMemberSignedUp(msg amqp.Delivery) {
	var payload commonconstants.MemberSignedUpEventPayload
	if err := json.Unmarshal(msg.Body, &payload); err != nil {
		// Unparseable: redelivery cannot fix it, so drop rather than spin.
		slog.Error("Failed to parse MemberSignedUpEvent, dropping", "error", err)
		msg.Nack(false, false)
		return
	}

	eventID, err := uuid.Parse(payload.EventID)
	if err != nil {
		slog.Error("MemberSignedUpEvent carries no usable event id, dropping",
			"event_id", payload.EventID, "error", err)
		msg.Nack(false, false)
		return
	}

	memberID, err := uuid.Parse(payload.UserID)
	if err != nil {
		slog.Error("MemberSignedUpEvent carries no usable member id, dropping",
			"user_id", payload.UserID, "error", err)
		msg.Nack(false, false)
		return
	}

	err = c.handler.Handle(context.Background(), usecase.CreateAccountOnSignupCommand{
		EventID:  eventID,
		MemberID: memberID,
	})

	retryCount := retryCountOf(msg)

	switch decideAck(err, retryCount) {
	case ackDone:
		msg.Ack(false)
		slog.Info("Created account for new member", "member_id", memberID)

	case ackAlreadyProcessed:
		msg.Ack(false)
		slog.Info("member.signedup already processed, acking", "member_id", memberID)

	case retryLater:
		slog.Warn("Failed to create account for new member, retrying after delay",
			"member_id", memberID, "retry", retryCount+1, "delay", retryDelays[retryCount], "error", err)
		forward(c.channel, msg, retryQueueName(commonconstants.WalletMemberSignedUpQueue, retryCount), retryCount+1)

	case deadLetter:
		slog.Error("Failed to create account for new member, retries exhausted, parking",
			"member_id", memberID, "queue", deadLetterQueue, "error", err)
		forward(c.channel, msg, deadLetterQueue, retryCount)
	}
}

// forward moves a delivery to another queue: publish the copy, then ack the
// original. Never requeue in place — an immediate redelivery of a failing
// message is the hot loop this replaced.
//
// If the publish fails the channel is almost certainly gone; the nack (or the
// broker, once the channel closes) returns the message to the work queue, so a
// broker outage loses nothing.
func forward(ch *amqp.Channel, msg amqp.Delivery, queue string, retryCount int) {
	headers := amqp.Table{}
	for k, v := range msg.Headers {
		headers[k] = v
	}
	headers[retryCountHeader] = int32(retryCount)

	if err := ch.PublishWithContext(context.Background(), "", queue, false, false, amqp.Publishing{
		ContentType:  msg.ContentType,
		DeliveryMode: amqp.Persistent,
		Headers:      headers,
		Body:         msg.Body,
	}); err != nil {
		slog.Error("Failed to forward delivery, returning it to the queue",
			"routing_key", msg.RoutingKey, "queue", queue, "error", err)
		msg.Nack(false, true)
		return
	}

	msg.Ack(false)
}

func retryCountOf(msg amqp.Delivery) int {
	if n, ok := msg.Headers[retryCountHeader].(int32); ok {
		return int(n)
	}
	return 0
}

// ackDecision is the acknowledgement policy, separated from the delivery so it
// can be tested without a broker. amqp.Delivery's Ack and Nack are methods on a
// struct with a private acknowledger, so a policy left inline is only provable
// against real RabbitMQ — which is how the auto-acking predecessor went so long
// without anyone noticing it discarded failures.
type ackDecision int

const (
	ackDone ackDecision = iota
	ackAlreadyProcessed
	retryLater
	deadLetter
)

func decideAck(err error, retryCount int) ackDecision {
	switch {
	case err == nil:
		return ackDone
	case errors.Is(err, commonconstants.ErrAlreadyProcessed):
		// Success wearing an error's shape: the work was done on an earlier
		// delivery, or the member already had an account. Ack so it leaves the
		// queue rather than spinning forever.
		return ackAlreadyProcessed
	case retryCount < len(retryDelays):
		// Retry after a delay. Safe because the use case is transactional:
		// neither the account nor the inbox row survives a failure, so a retry
		// starts clean.
		return retryLater
	default:
		// Parked, not dropped: the member still has no account, and someone
		// has to see that.
		return deadLetter
	}
}
