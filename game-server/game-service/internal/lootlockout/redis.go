// Package lootlockout is the loot lockout store (ADR-0119; FS-RSRDG §Change: Tomb loot
// 2026-12-06 TL5–TL7): one key per character, field and container, written with the lockout as its
// TTL and never deleted, so it holds across pods and cleans itself. It wraps the one go-redis client
// the pod already holds, as partystore and partypresence do.
package lootlockout

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// Redis is the loot lockout store on the pod's Redis.
type Redis struct {
	client redis.UniversalClient
}

// NewRedis is the loot lockout store on client, the pod's one go-redis client.
func NewRedis(client redis.UniversalClient) *Redis {
	return &Redis{client: client}
}

// key is a lockout's key: the character's, the field's and the container's stable name.
func key(character uuid.UUID, field, container string) string {
	return "loot:lock:" + character.String() + ":" + field + ":" + container
}

// claim sets the key for the lockout only when it is not set, in one step, answering -1 when it
// set it, else the key's milliseconds left.
var claim = redis.NewScript(`
if redis.call('SET', KEYS[1], '1', 'NX', 'PX', ARGV[1]) then
	return -1
end
return redis.call('PTTL', KEYS[1])
`)

// Claim takes the character's lockout on the container in the field for ttl, atomically: claimed,
// or the time left on the one already running. An error claims nothing.
func (r *Redis) Claim(ctx context.Context, character uuid.UUID, field, container string, ttl time.Duration) (claimed bool, left time.Duration, err error) {
	ms, err := claim.Run(ctx, r.client, []string{key(character, field, container)}, ttl.Milliseconds()).Int64()
	if err != nil {
		return false, 0, fmt.Errorf("claim loot lock %s/%s: %w", field, container, err)
	}
	if ms == -1 {
		return true, 0, nil
	}
	return false, max(time.Duration(ms)*time.Millisecond, 0), nil
}

// Left reads the character's lockout on each container in the field, in order: the time left, or
// zero where none runs.
func (r *Redis) Left(ctx context.Context, character uuid.UUID, field string, containers []string) ([]time.Duration, error) {
	if len(containers) == 0 {
		return nil, nil
	}
	cmds := make([]*redis.DurationCmd, len(containers))
	_, err := r.client.Pipelined(ctx, func(pipe redis.Pipeliner) error {
		for i, container := range containers {
			cmds[i] = pipe.PTTL(ctx, key(character, field, container))
		}
		return nil
	})
	if err != nil && !errors.Is(err, redis.Nil) {
		return nil, fmt.Errorf("read %d loot locks in %s: %w", len(containers), field, err)
	}
	left := make([]time.Duration, len(containers))
	for i, cmd := range cmds {
		// -2 (no key) and -1 (no expiry, never written so) both read as none running
		left[i] = max(cmd.Val(), 0)
	}
	return left, nil
}
