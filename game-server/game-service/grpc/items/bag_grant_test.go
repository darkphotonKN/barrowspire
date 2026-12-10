package grpcitems

import (
	"context"
	"errors"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
)

// FS-VHYYH §F R39, R40, R44; ADR-0123. I-VHYYH-10.

// fakeBagRPC answers the two calls a bag grant makes and records them.
type fakeBagRPC struct {
	resolved   *pb.ResolveItemSnapshotsResponse
	resolveErr error
	granted    *pb.GrantItemsToBagResponse
	grantErr   error

	resolveAsked *pb.ResolveItemSnapshotsRequest
	grantAsked   *pb.GrantItemsToBagRequest
}

func (f *fakeBagRPC) ResolveItemSnapshots(_ context.Context, in *pb.ResolveItemSnapshotsRequest, _ ...grpc.CallOption) (*pb.ResolveItemSnapshotsResponse, error) {
	f.resolveAsked = in
	return f.resolved, f.resolveErr
}

func (f *fakeBagRPC) GrantItemsToBag(_ context.Context, in *pb.GrantItemsToBagRequest, _ ...grpc.CallOption) (*pb.GrantItemsToBagResponse, error) {
	f.grantAsked = in
	return f.granted, f.grantErr
}

const potion = "aa900000-0000-0000-0000-000000000003"

func resolvedPotion() *pb.ResolveItemSnapshotsResponse {
	return &pb.ResolveItemSnapshotsResponse{Templates: []*pb.ResolvedItemSnapshot{
		{Id: potion, Snapshot: &pb.ItemSnapshot{TemplateId: potion, Name: "Superior Heal Potion", ItemType: "consumable", ItemLevel: 1, RequiredLevel: 1}},
	}}
}

// The templates are resolved into snapshots and granted into the character's
// bag in one call, under the caller's grant id, each with its quantity.
func TestGrantTemplatesToBag_ResolvesThenGrantsInOneCall(t *testing.T) {
	rpc := &fakeBagRPC{resolved: resolvedPotion(), granted: &pb.GrantItemsToBagResponse{ItemIds: []string{uuid.NewString(), uuid.NewString()}}}
	character := uuid.New()

	already, err := grantTemplatesToBag(context.Background(), rpc, "quest:key:items", character, []types.TemplateGrant{{TemplateID: potion, Quantity: 2}})

	require.NoError(t, err)
	assert.False(t, already)
	require.Len(t, rpc.resolveAsked.GetTemplates(), 1)
	assert.Equal(t, potion, rpc.resolveAsked.GetTemplates()[0].GetTemplateId())
	assert.Equal(t, "quest:key:items", rpc.grantAsked.GetGrantId())
	assert.Equal(t, character.String(), rpc.grantAsked.GetCharacterId())
	require.Len(t, rpc.grantAsked.GetItems(), 1)
	assert.True(t, proto.Equal(resolvedPotion().GetTemplates()[0].GetSnapshot(), rpc.grantAsked.GetItems()[0].GetSnapshot()))
	assert.Equal(t, int32(2), rpc.grantAsked.GetItems()[0].GetQuantity())
}

// A replayed grant id answers already granted: a success that minted nothing.
func TestGrantTemplatesToBag_ReplayedKey_AlreadyGranted(t *testing.T) {
	rpc := &fakeBagRPC{resolved: resolvedPotion(), granted: &pb.GrantItemsToBagResponse{AlreadyGranted: true}}

	already, err := grantTemplatesToBag(context.Background(), rpc, "k", uuid.New(), []types.TemplateGrant{{TemplateID: potion, Quantity: 1}})

	require.NoError(t, err)
	assert.True(t, already)
}

// A template items-service does not know, or cannot mint, is refused before
// any grant is asked for.
func TestGrantTemplatesToBag_UnknownTemplate_NothingGranted(t *testing.T) {
	for name, resolved := range map[string]*pb.ResolveItemSnapshotsResponse{
		"unknown":         {Templates: []*pb.ResolvedItemSnapshot{{Id: potion}}, UnknownTemplateIds: []string{potion}},
		"unrepresentable": {Templates: []*pb.ResolvedItemSnapshot{{Id: potion}}, UnrepresentableIds: []string{potion}},
		"no snapshot":     {Templates: []*pb.ResolvedItemSnapshot{{Id: potion}}},
		"misaligned":      {},
	} {
		t.Run(name, func(t *testing.T) {
			rpc := &fakeBagRPC{resolved: resolved}

			_, err := grantTemplatesToBag(context.Background(), rpc, "k", uuid.New(), []types.TemplateGrant{{TemplateID: potion, Quantity: 1}})

			assert.ErrorIs(t, err, types.ErrItemTemplateUnknown)
			assert.Nil(t, rpc.grantAsked, "no grant is asked for")
		})
	}
}

// BAG_FULL is the definite refusal; NotFound the character not the member's;
// anything else an outcome the caller could not learn, passed on as is.
func TestGrantTemplatesToBag_FailuresMapToWhatTheTurnInReads(t *testing.T) {
	grant := func(grantErr error) error {
		rpc := &fakeBagRPC{resolved: resolvedPotion(), grantErr: grantErr}
		_, err := grantTemplatesToBag(context.Background(), rpc, "k", uuid.New(), []types.TemplateGrant{{TemplateID: potion, Quantity: 1}})
		return err
	}

	assert.ErrorIs(t, grant(status.Convert(errcode.Refuse(errcode.BagFull)).Err()), types.ErrBagFull)
	assert.ErrorIs(t, grant(status.Error(codes.NotFound, "character not found")), types.ErrCharacterNotFound)
	for _, code := range []codes.Code{codes.Unavailable, codes.DeadlineExceeded, codes.Internal, codes.FailedPrecondition} {
		err := grant(status.Error(code, "no"))
		assert.NotErrorIs(t, err, types.ErrBagFull, "%s", code)
		assert.NotErrorIs(t, err, types.ErrCharacterNotFound, "%s", code)
		assert.Equal(t, code, status.Code(err))
	}

	rpc := &fakeBagRPC{resolveErr: status.Error(codes.Unavailable, "down")}
	_, err := grantTemplatesToBag(context.Background(), rpc, "k", uuid.New(), []types.TemplateGrant{{TemplateID: potion, Quantity: 1}})
	assert.Equal(t, codes.Unavailable, status.Code(err))
	assert.False(t, errors.Is(err, types.ErrItemTemplateUnknown))
	assert.Nil(t, rpc.grantAsked)
}
