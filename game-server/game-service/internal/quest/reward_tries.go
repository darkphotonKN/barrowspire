package quest

import (
	"context"
	"errors"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

/*
	A turn-in's tries (FS-VHYYH §F R39, R44, R45; ADR-0123 Decision 4,
	ADR-0125).

	At a turn-in every keyed reward call, the item grant into the bag, the
	gold credit and the experience grant, is made up to three times, always the
	same call under the same key, so a try that landed unanswered is answered
	as already applied by the next. Only after the third fails does the turn-in
	fall back: the items answer try_again (never mailed), the gold is mailed
	(ADR-0124) and the experience stays owed for the next seat.

	A definite refusal is never tried again: the service would refuse the same
	a moment later (a full bag, a character gone, a token rejected, a key or
	argument refused). What is tried again is a failure that may answer
	otherwise: the service unavailable, a try out of time, a conflict, or any
	answer of unknown outcome. gRPC's own guide: "Use UNAVAILABLE if the client
	can retry just the failing call", "Use FAILED_PRECONDITION if the client
	should not retry until the system state has been explicitly fixed"
	(grpc.io/docs/guides/status-codes).

	A seat pays what is owed with one try (payOnce): the turn-in already made
	its tries.

	Timings. A credit or a grant answers in tens of milliseconds, so a try not
	answered in payAttemptTimeout is stuck, and a fresh try under the same key
	is the cure; the waits between tries (payRetryWait, doubled) let a
	restarting service or a dropped connection come back. One reward's tries
	take at most rewardCallsBound (3 s of tries and 750 ms of waits), so gold and
	experience fit in payoutTimeout with time left to record them, and the
	items' tries fit in the command's own 5 s with time left to save and begin
	the payout.
*/

// payAttempts is how many times a turn-in makes each reward call before it
// falls back (ADR-0125).
const payAttempts = 3

// payAttemptTimeout bounds one try of a turn-in's reward call.
const payAttemptTimeout = time.Second

// payRetryWait is the wait before a turn-in's second try of a reward call,
// doubled before each try after: 250 ms, then 500 ms.
const payRetryWait = 250 * time.Millisecond

// rewardCallsBound is the longest one reward's tries take at a turn-in: every
// try out of time, and the waits between them.
const rewardCallsBound = payAttempts*payAttemptTimeout + payRetryWait*(1<<(payAttempts-1)-1)

// payRetry is how a reward call is tried: up to attempts times, each try
// bounded by attemptTimeout on a context of its own (none of its own when 0),
// waiting wait before the second and twice the last wait before each after.
type payRetry struct {
	attempts       int
	attemptTimeout time.Duration
	wait           time.Duration
}

// defaultPayRetry is a turn-in's tries.
func defaultPayRetry() payRetry {
	return payRetry{attempts: payAttempts, attemptTimeout: payAttemptTimeout, wait: payRetryWait}
}

// payOnce is a seat's: one try, bounded by the seat's own payment.
var payOnce = payRetry{attempts: 1}

// waitBefore is the wait before try attempt, from the second.
func (r payRetry) waitBefore(attempt int) time.Duration {
	return r.wait << (attempt - 2)
}

// longest is the longest the tries take: every try out of time, and every
// wait.
func (r payRetry) longest() time.Duration {
	total := time.Duration(r.attempts) * r.attemptTimeout
	for attempt := 2; attempt <= r.attempts; attempt++ {
		total += r.waitBefore(attempt)
	}
	return total
}

/**
* try makes call until it succeeds, it fails in a way no further try can
* change (worthAnotherTry), the tries run out, or ctx ends, and answers how
* many tries it made and the last error, nil on success. Each try runs on a
* context of its own bounded by attemptTimeout. With more than one try
* allowed, failed is told every failure worth another try, the last
* included; a definite refusal is the caller's to log.
**/
func (r payRetry) try(ctx context.Context, failed func(attempt int, err error), call func(ctx context.Context) error) (int, error) {
	var err error
	attempt := 1
	for ; ; attempt++ {
		err = r.once(ctx, call)
		if err == nil {
			return attempt, nil
		}
		if !worthAnotherTry(err) {
			return attempt, err
		}
		if r.attempts > 1 {
			failed(attempt, err)
		}
		if attempt >= r.attempts || !r.waited(ctx, attempt+1) {
			return attempt, err
		}
	}
}

// once is one try of call.
func (r payRetry) once(ctx context.Context, call func(ctx context.Context) error) error {
	if r.attemptTimeout <= 0 {
		return call(ctx)
	}
	ctx, cancel := context.WithTimeout(ctx, r.attemptTimeout)
	defer cancel()
	return call(ctx)
}

// waited waits before try attempt, reporting false when ctx ended first.
func (r payRetry) waited(ctx context.Context, attempt int) bool {
	// checked first: with the wait also over, select would pick either at
	// random, and an ended payout must not start another try
	if ctx.Err() != nil {
		return false
	}
	timer := time.NewTimer(r.waitBefore(attempt))
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

// definiteRefusals are the answers the reward services' clients mark as a
// call that certainly did not land and would not on another try.
var definiteRefusals = []error{
	types.ErrBagFull, types.ErrItemTemplateUnknown, types.ErrCharacterNotFound,
	types.ErrWalletRefused, types.ErrNoWallet, types.ErrNotEnoughGold,
}

/**
* worthAnotherTry reports whether a failed reward call may answer otherwise if
* made again under the same key: false for a definite refusal, by its client's
* mark or its gRPC code (an argument, key or state refused, the caller not
* authenticated or not allowed, the method missing); true for anything else,
* the service unavailable, a try out of time, a conflict, or any answer of
* unknown outcome, a plain error included.
**/
func worthAnotherTry(err error) bool {
	for _, refusal := range definiteRefusals {
		if errors.Is(err, refusal) {
			return false
		}
	}
	switch status.Code(err) {
	case codes.InvalidArgument, codes.NotFound, codes.AlreadyExists, codes.PermissionDenied,
		codes.FailedPrecondition, codes.OutOfRange, codes.Unimplemented, codes.Unauthenticated:
		return false
	default:
		return true
	}
}
