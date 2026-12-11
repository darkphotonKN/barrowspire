package grpcitems

import (
	"context"
	"fmt"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// bagGrantRPC is the two items-service calls a bag grant makes.
type bagGrantRPC interface {
	ResolveItemSnapshots(ctx context.Context, in *pb.ResolveItemSnapshotsRequest, opts ...grpc.CallOption) (*pb.ResolveItemSnapshotsResponse, error)
	GrantItemsToBag(ctx context.Context, in *pb.GrantItemsToBagRequest, opts ...grpc.CallOption) (*pb.GrantItemsToBagResponse, error)
}

/**
* GrantTemplatesToBag grants a fresh item of each template, its quantity of
* it, into characterID's bag, all or nothing, under grantID (FS-VHYYH §F R39,
* R40, ADR-0123): as the member whose bearer token ctx carries outgoing, whose
* character it must be. The templates are first resolved into item snapshots,
* at each template's own item level, then granted in one call.
*
* alreadyGranted is a grant id granted before: a success that minted nothing.
* types.ErrBagFull is the bag refusing, types.ErrItemTemplateUnknown a
* template items-service cannot mint (no grant was asked for), and
* types.ErrCharacterNotFound the character not the member's: each a grant that
* certainly did not land. Anything else means items-service could not answer,
* and the grant may have landed.
**/
func (c *Client) GrantTemplatesToBag(ctx context.Context, grantID string, characterID uuid.UUID, grants []types.TemplateGrant) (alreadyGranted bool, err error) {
	return grantTemplatesToBag(ctx, pb.NewItemsServiceClient(c.conn), grantID, characterID, grants)
}

func grantTemplatesToBag(ctx context.Context, rpc bagGrantRPC, grantID string, characterID uuid.UUID, grants []types.TemplateGrant) (bool, error) {
	snapshots, err := resolveTemplates(ctx, rpc, grants)
	if err != nil {
		return false, err
	}

	items := make([]*pb.GrantItem, len(grants))
	for i, grant := range grants {
		items[i] = &pb.GrantItem{Snapshot: snapshots[i], Quantity: int32(grant.Quantity)}
	}
	res, err := rpc.GrantItemsToBag(ctx, &pb.GrantItemsToBagRequest{GrantId: grantID, CharacterId: characterID.String(), Items: items})
	if err != nil {
		return false, fmt.Errorf("grant items %s to the bag of %s: %w", grantID, characterID, bagGrantError(err))
	}
	return res.GetAlreadyGranted(), nil
}

// resolveTemplates is each grant's template as a snapshot, in grant order;
// types.ErrItemTemplateUnknown, naming them, when any does not resolve.
func resolveTemplates(ctx context.Context, rpc bagGrantRPC, grants []types.TemplateGrant) ([]*pb.ItemSnapshot, error) {
	requested := make([]*pb.TemplateSnapshotRequest, len(grants))
	for i, grant := range grants {
		requested[i] = &pb.TemplateSnapshotRequest{TemplateId: grant.TemplateID}
	}
	res, err := rpc.ResolveItemSnapshots(ctx, &pb.ResolveItemSnapshotsRequest{Templates: requested})
	if err != nil {
		return nil, fmt.Errorf("resolve item templates: %w", err)
	}

	resolved := res.GetTemplates()
	snapshots := make([]*pb.ItemSnapshot, len(grants))
	var unknown []string
	for i, grant := range grants {
		if i >= len(resolved) || resolved[i].GetSnapshot() == nil {
			unknown = append(unknown, grant.TemplateID)
			continue
		}
		snapshots[i] = resolved[i].GetSnapshot()
	}
	if len(unknown) > 0 {
		return nil, fmt.Errorf("%w: %v (unknown %v, unrepresentable %v)", types.ErrItemTemplateUnknown,
			unknown, res.GetUnknownTemplateIds(), res.GetUnrepresentableIds())
	}
	return snapshots, nil
}

// bagGrantError is what a failed grant means: the bag full and the
// character not the member's are definite; anything else is passed on as is.
func bagGrantError(err error) error {
	st, ok := status.FromError(err)
	if !ok {
		return err
	}
	if code, refused := errcode.RefusalReason(st); refused && code == errcode.BagFull {
		return fmt.Errorf("%w: %w", types.ErrBagFull, err)
	}
	if st.Code() == codes.NotFound {
		return fmt.Errorf("%w: %w", types.ErrCharacterNotFound, err)
	}
	return err
}
