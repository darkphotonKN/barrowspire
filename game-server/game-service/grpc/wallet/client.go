// Package grpcwallet takes gold from a member's wallet in wallet-service, the
// owner of every balance (ADR-0005), for a purchase made in a run (FS-9JV5K
// §B, ADR-0093) and a passive reset (FS-8RZ51 §Change: A reset at the
// Confessor U9–U18), and gives a reset's gold back when the reset failed.
package grpcwallet

import (
	"context"
	"fmt"
	"time"

	walletpb "github.com/darkphotonKN/barrowspire-server/common/api/proto/wallet"
	"github.com/darkphotonKN/barrowspire-server/common/discovery"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// callTimeout bounds one debit or credit call (FS-9JV5K §B R9).
const callTimeout = 5 * time.Second

// walletRPC is the wallet-service calls game-service makes.
type walletRPC interface {
	Debit(ctx context.Context, in *walletpb.DebitRequest, opts ...grpc.CallOption) (*walletpb.DebitResponse, error)
	Credit(ctx context.Context, in *walletpb.CreditRequest, opts ...grpc.CallOption) (*walletpb.CreditResponse, error)
}

// Client debits and credits wallets over gRPC. It dials once and reuses the
// connection.
type Client struct {
	conn    *grpc.ClientConn
	rpc     walletRPC
	timeout time.Duration
}

// NewClient dials wallet-service at addr ("host:port"). The dial is lazy:
// nothing connects until the first debit, so game-service boots with
// wallet-service absent.
func NewClient(addr string) (*Client, error) {
	conn, err := discovery.Dial(addr)
	if err != nil {
		return nil, fmt.Errorf("dial wallet service at %s: %w", addr, err)
	}
	return &Client{conn: conn, rpc: walletpb.NewWalletServiceClient(conn), timeout: callTimeout}, nil
}

// Close releases the connection.
func (c *Client) Close() error {
	return c.conn.Close()
}

/**
* Debit takes amount from the wallet of the member whose bearer token ctx
* carries outgoing, once per key. applied false means the key was already
* debited: success, the gold was taken by an earlier call.
*
* FailedPrecondition is types.ErrNotEnoughGold, NotFound types.ErrNoWallet,
* Unavailable, DeadlineExceeded and Aborted types.ErrWalletTransient (the same
* key may be tried again), and Unauthenticated and InvalidArgument
* types.ErrWalletRefused (nothing was taken). Anything else, Internal
* included, is a plain error and final: the debit may have committed.
**/
func (c *Client) Debit(ctx context.Context, amount int64, key string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, c.timeout)
	defer cancel()

	res, err := c.rpc.Debit(ctx, &walletpb.DebitRequest{Amount: amount, IdempotencyKey: key})
	if err != nil {
		return false, fmt.Errorf("debit %d gold: %w", amount, debitError(err))
	}
	return res.GetApplied(), nil
}

/**
* Credit adds amount to the wallet of the member whose bearer token ctx
* carries outgoing, once per key: the refund of a reset whose debit was taken
* under the same key (FS-8RZ51 §Change: A reset at the Confessor U16).
* wallet-service keeps a debit's and a credit's keys apart, so one key serves
* both. applied false means the key was already credited: success.
*
* The failures read as Debit's do (creditError), but for not enough gold,
* which a credit never is.
**/
func (c *Client) Credit(ctx context.Context, amount int64, key string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, c.timeout)
	defer cancel()

	res, err := c.rpc.Credit(ctx, &walletpb.CreditRequest{Amount: amount, IdempotencyKey: key})
	if err != nil {
		return false, fmt.Errorf("credit %d gold: %w", amount, creditError(err))
	}
	return res.GetApplied(), nil
}

// creditError is what a failed credit means: debitError's kinds, but for
// FailedPrecondition, which is no shortfall on a credit and is passed on as is.
func creditError(err error) error {
	if status.Code(err) == codes.FailedPrecondition {
		return err
	}
	return debitError(err)
}

// debitError is what a failed debit means to the run.
func debitError(err error) error {
	switch status.Code(err) {
	case codes.FailedPrecondition:
		return fmt.Errorf("%w: %w", types.ErrNotEnoughGold, err)
	case codes.NotFound:
		return fmt.Errorf("%w: %w", types.ErrNoWallet, err)
	case codes.Unavailable, codes.DeadlineExceeded, codes.Aborted:
		return fmt.Errorf("%w: %w", types.ErrWalletTransient, err)
	case codes.Unauthenticated, codes.InvalidArgument:
		return fmt.Errorf("%w: %w", types.ErrWalletRefused, err)
	default:
		return err
	}
}
