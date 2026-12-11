package quest

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// FS-VHYYH §F R44, R45; ADR-0123 Decision 4, ADR-0124, ADR-0125. I-VHYYH-11.
// A turn-in tries each keyed reward call up to three times, the same call
// under the same key, before the gold is mailed or the experience left owed.

// An item grant whose first two tries fail lands on the third, under one
// grant id: the turn-in goes on and the quest is done.
func TestTurnIn_ItemsFailTwice_ThirdTryLands(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagErr = status.Error(codes.Unavailable, "items-service down")
	rig.payers.bagFailures = 2

	require.NoError(t, rig.turnIn("bones"))

	grants, _, _ := rig.payers.calls()
	require.Len(t, grants, 3)
	assert.Equal(t, []string{grants[0], grants[0], grants[0]}, grants, "the same grant id on every try")
	assert.Equal(t, 2, rig.payers.items())
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// An item grant that fails three times answers try_again, as one failure did
// before: nothing else given, nothing mailed, the quest still ready.
func TestTurnIn_ItemsFailThrice_TryAgainNothingMailed(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagErr = status.Error(codes.DeadlineExceeded, "slow")
	rig.payers.bagFailures = 3

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))

	grants, credits, experience := rig.payers.calls()
	assert.Len(t, grants, 3)
	assert.Empty(t, credits)
	assert.Empty(t, experience)
	assert.Empty(t, rig.store.mailedLetters(t), "items are never mailed")
	assert.Equal(t, StateReady, rig.storedState("bones"))
	assert.True(t, rig.messenger.quiet())
}

// An item grant whose first try minted but lost its answer is answered as
// already granted on the second: no second item.
func TestTurnIn_ItemsLandedAnswerLost_SecondTryAlreadyGranted(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagLosesAnswers = 1

	require.NoError(t, rig.turnIn("bones"))

	grants, _, _ := rig.payers.calls()
	require.Len(t, grants, 2)
	assert.Equal(t, grants[0], grants[1])
	assert.Equal(t, 2, rig.payers.items(), "no second item")
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// A definite refusal of the items is never tried again: a full bag refuses
// bag_full, a missing template or a character not the member's try_again,
// each after one grant.
func TestTurnIn_ItemRefusals_TriedOnce(t *testing.T) {
	refusals := map[string]struct {
		err    error
		reason string
	}{
		"bag full":          {fmt.Errorf("grant: %w", types.ErrBagFull), ReasonBagFull},
		"template unknown":  {fmt.Errorf("resolve: %w", types.ErrItemTemplateUnknown), ReasonTryAgain},
		"character gone":    {fmt.Errorf("grant: %w: %w", types.ErrCharacterNotFound, status.Error(codes.NotFound, "not yours")), ReasonTryAgain},
		"token rejected":    {status.Error(codes.Unauthenticated, "token expired"), ReasonTryAgain},
		"permission denied": {status.Error(codes.PermissionDenied, "not allowed"), ReasonTryAgain},
	}
	for name, refusal := range refusals {
		t.Run(name, func(t *testing.T) {
			rig := newTurnInRig(t, "bones")
			rig.payers.bagErr = refusal.err

			assert.Equal(t, refusal.reason, reasonOf(rig.turnIn("bones")))

			grants, _, _ := rig.payers.calls()
			assert.Len(t, grants, 1)
			assert.Equal(t, StateReady, rig.storedState("bones"))
		})
	}
}

// Gold whose first two credits fail lands on the third: credited once, under
// one key, never mailed, and the quest done.
func TestTurnIn_GoldFailsTwice_ThirdTryLandsNothingMailed(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.purseErr = fmt.Errorf("credit 150 gold: %w: %w", types.ErrWalletTransient, status.Error(codes.Unavailable, "connection refused"))
	rig.payers.purseFailures = 2

	require.NoError(t, rig.turnIn("bones"))

	_, credits, _ := rig.payers.calls()
	require.Len(t, credits, 3)
	assert.Equal(t, []string{credits[0], credits[0], credits[0]}, credits, "the same key on every try")
	assert.Equal(t, int64(150), rig.payers.gold())
	assert.Empty(t, rig.store.mailedLetters(t), "gold that landed is never mailed")
	assert.Equal(t, StateDone, rig.storedState("bones"))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, int64(150), rewarded["given"].(map[string]interface{})["gold"])
	assert.Equal(t, map[string]interface{}{"gold": int64(0)}, rewarded["mailed"])
}

// A credit that landed but lost its answer is answered as already credited
// on the next try: the gold is credited once and not mailed.
func TestTurnIn_GoldLandedAnswerLost_SecondTryAlreadyCredited(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.creditLosesAnswer = true

	require.NoError(t, rig.turnIn("talk"))

	_, credits, _ := rig.payers.calls()
	require.Len(t, credits, 2)
	assert.Equal(t, credits[0], credits[1])
	assert.Equal(t, int64(50), rig.payers.gold(), "credited once")
	assert.Empty(t, rig.store.mailedLetters(t))
	assert.Equal(t, StateDone, rig.storedState("talk"))
}

// The letter is asked for only once the third credit has failed: no letter
// exists while any credit is made.
func TestTurnIn_GoldFailsThrice_MailedOnlyAfterTheThird(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.purseErr = errUnknownOutcome
	var lettersAtEachCredit []int
	rig.payers.onCredit = func() { lettersAtEachCredit = append(lettersAtEachCredit, len(rig.store.mailedLetters(t))) }

	require.NoError(t, rig.turnIn("talk"))

	assert.Equal(t, []int{0, 0, 0}, lettersAtEachCredit)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
}

// Experience whose first two grants fail lands on the third, under one key:
// the quest is done, nothing left for a seat.
func TestTurnIn_ExperienceFailsTwice_ThirdTryLands(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.progressionErr = status.Error(codes.DeadlineExceeded, "deadline exceeded")
	rig.payers.progressionFailures = 2

	require.NoError(t, rig.turnIn("talk"))

	_, _, experience := rig.payers.calls()
	require.Len(t, experience, 3)
	assert.Equal(t, []string{experience[0], experience[0], experience[0]}, experience)
	assert.Equal(t, int64(100), rig.payers.granted())
	assert.Equal(t, StateDone, rig.storedState("talk"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardLanded, RewardExperience: RewardLanded}, rig.store.owedOutcomes(rig.completion("talk")))
}

// What is worth another try: an answer that may change in a moment, or a
// call whose outcome is unknown. Anything that is not a gRPC status, a
// connection error or a deadline of the caller's own, is unknown too.
func TestTurnIn_RetriedFailures_TriedThreeTimes(t *testing.T) {
	failures := map[string]error{
		"unavailable":        fmt.Errorf("credit: %w: %w", types.ErrWalletTransient, status.Error(codes.Unavailable, "down")),
		"deadline exceeded":  fmt.Errorf("credit: %w: %w", types.ErrWalletTransient, status.Error(codes.DeadlineExceeded, "slow")),
		"aborted":            fmt.Errorf("credit: %w: %w", types.ErrWalletTransient, status.Error(codes.Aborted, "conflict")),
		"internal":           status.Error(codes.Internal, "may have committed"),
		"unknown":            status.Error(codes.Unknown, "unknown"),
		"resource exhausted": status.Error(codes.ResourceExhausted, "busy"),
		"plain error":        errors.New("connection reset by peer"),
	}
	for name, failure := range failures {
		t.Run(name, func(t *testing.T) {
			rig := newTurnInRig(t, "talk")
			rig.payers.purseErr = failure
			rig.payers.progressionErr = failure

			require.NoError(t, rig.turnIn("talk"))

			_, credits, experience := rig.payers.calls()
			assert.Len(t, credits, 3)
			assert.Len(t, experience, 3)
			assert.Len(t, rig.store.mailedLetters(t), 1)
		})
	}
}

// A definite refusal is never tried again: asked again a moment later, the
// service would refuse the same. The gold is mailed at once; the experience
// stays owed for the next seat.
func TestTurnIn_DefiniteRefusals_TriedOnce(t *testing.T) {
	refusals := map[string]error{
		"token rejected":      fmt.Errorf("credit: %w: %w", types.ErrWalletRefused, status.Error(codes.Unauthenticated, "token expired")),
		"malformed":           fmt.Errorf("credit: %w: %w", types.ErrWalletRefused, status.Error(codes.InvalidArgument, "bad key")),
		"no wallet":           fmt.Errorf("credit: %w: %w", types.ErrNoWallet, status.Error(codes.NotFound, "no account")),
		"permission denied":   status.Error(codes.PermissionDenied, "not yours"),
		"failed precondition": status.Error(codes.FailedPrecondition, "key used for another amount"),
		"unimplemented":       status.Error(codes.Unimplemented, "no such method"),
	}
	for name, refusal := range refusals {
		t.Run(name, func(t *testing.T) {
			rig := newTurnInRig(t, "talk")
			rig.payers.purseErr = refusal
			rig.payers.progressionErr = refusal

			require.NoError(t, rig.turnIn("talk"))

			_, credits, experience := rig.payers.calls()
			assert.Len(t, credits, 1)
			assert.Len(t, experience, 1)
			assert.Len(t, rig.store.mailedLetters(t), 1, "the gold is mailed at once")
			assert.Equal(t, StatePayingOut, rig.storedState("talk"), "the experience stays owed")
		})
	}
}

// A character gone gives the experience up on the first answer: no more
// tries.
func TestTurnIn_CharacterGone_NotTriedAgain(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.progressionErr = fmt.Errorf("grant: %w: %w", types.ErrCharacterNotFound, status.Error(codes.NotFound, "gone"))

	require.NoError(t, rig.turnIn("talk"))

	_, _, experience := rig.payers.calls()
	assert.Len(t, experience, 1)
	assert.Equal(t, RewardGivenUp, rig.store.owedOutcomes(rig.completion("talk"))[RewardExperience])
}

// Each try is bounded by its own timeout, with a wait between tries: three
// credits that never answer end at their own deadlines, and the gold is
// mailed after the third, all well inside the payout's bound.
func TestTurnIn_GoldNeverAnswers_EachTryEndsAtItsOwnDeadline(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.module.payRetry = payRetry{attempts: 3, attemptTimeout: 40 * time.Millisecond, wait: 10 * time.Millisecond}
	rig.payers.creditHangs = 3

	start := time.Now()
	require.NoError(t, rig.turnIn("talk"))
	took := time.Since(start)

	_, credits, _ := rig.payers.calls()
	assert.Len(t, credits, 3)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
	// three tries of 40 ms, waits of 10 and 20 ms between them
	assert.GreaterOrEqual(t, took, 3*40*time.Millisecond+30*time.Millisecond)
	assert.Less(t, took, time.Second, "ended by the tries' own deadlines, not the payout's")
}

// The bounds hold together: three tries, each reward's tries fit twice in the
// payout with time left to record them, and a seat's load outlasts the
// longest a turn-in holds the member's guard (the command's own 5 s, the
// payout, the mailing).
func TestPayoutBounds_FitTogether(t *testing.T) {
	retry := defaultPayRetry()
	assert.Equal(t, 3, retry.attempts)
	assert.Equal(t, retry.longest(), rewardCallsBound)
	assert.Equal(t, 3*payAttemptTimeout+payRetryWait+2*payRetryWait, rewardCallsBound)
	assert.Less(t, 2*rewardCallsBound, payoutTimeout, "gold and experience, each tried three times, then recorded")
	assert.LessOrEqual(t, payoutTimeout, 10*time.Second, "about ten seconds for the whole payout")
	assert.Less(t, rewardCallsBound, commandTimeout, "the items' tries, with time left to save and begin the payout")
	assert.Greater(t, loadTimeout, commandTimeout+payoutTimeout+mailTimeout)
}
