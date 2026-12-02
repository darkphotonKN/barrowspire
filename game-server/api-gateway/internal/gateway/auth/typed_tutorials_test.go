package auth_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/api-gateway/internal/auth"
	"github.com/darkphotonKN/barrowspire-server/api-gateway/internal/contract"
	gwauth "github.com/darkphotonKN/barrowspire-server/api-gateway/internal/gateway/auth"
	"github.com/darkphotonKN/barrowspire-server/api-gateway/internal/testsupport"
	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/auth"
	commonauth "github.com/darkphotonKN/barrowspire-server/common/auth"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// newRouterSignedInAs mounts the member surface with a known caller embedded,
// so a test can assert the member id auth-service got came from the token.
func newRouterSignedInAs(client gwauth.AuthClient, member uuid.UUID) *gin.Engine {
	r := gin.New()
	embed := func(c *gin.Context) {
		c.Request = c.Request.WithContext(commonauth.EmbedIdentity(c.Request.Context(),
			commonauth.Identity{MemberID: member, Role: commonauth.RolePlayer}))
	}
	gwauth.RegisterOperations(contract.New(r), gwauth.NewHandler(client),
		contract.Protected(embed), contract.SeamError, contract.Secured)
	return r
}

// FS-PG5A4 R21, R29, §API surface: the list answers the token member's seen
// card ids, and the member id never comes from the request.
func TestListSeenTutorialCards_ReturnsTheTokenMembersIds(t *testing.T) {
	member := uuid.New()
	client := &stubAuthClient{seenCards: &pb.ListSeenTutorialCardsResponse{CardIds: []string{"welcome", "left_alt"}}}
	r := newRouterSignedInAs(client, member)

	w := testsupport.Do(r, http.MethodGet, "/api/member/tutorials?member_id="+uuid.NewString(), "")

	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	assert.ElementsMatch(t, []any{"welcome", "left_alt"}, testsupport.Decode(t, w)["seen"])
	require.NotNil(t, client.listSeenReq)
	assert.Equal(t, member.String(), client.listSeenReq.MemberId)
}

// FS-PG5A4 §API surface: an account that has seen none answers an empty list,
// never null. A repeated field arrives nil when empty, so this is the edge's job.
func TestListSeenTutorialCards_None_ReturnsAnEmptyList(t *testing.T) {
	r := newSignedInRouter(&stubAuthClient{seenCards: &pb.ListSeenTutorialCardsResponse{}})

	w := testsupport.Do(r, http.MethodGet, "/api/member/tutorials", "")

	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	assert.JSONEq(t, `{"seen":[]}`, w.Body.String())
}

// FS-PG5A4 R22, R26, §API surface: the mark answers 204 with no body, and
// again 204 when repeated; the member is the token's, the card the path's.
func TestMarkTutorialCardSeen_Returns204_AndAgain(t *testing.T) {
	member := uuid.New()
	client := &stubAuthClient{}
	r := newRouterSignedInAs(client, member)

	for i := 0; i < 2; i++ {
		w := testsupport.Do(r, http.MethodPost, "/api/member/tutorials/welcome/seen", "")

		assert.Equal(t, http.StatusNoContent, w.Code, w.Body.String())
		assert.Empty(t, w.Body.String())
	}
	require.NotNil(t, client.markSeenReq)
	assert.Equal(t, member.String(), client.markSeenReq.MemberId)
	assert.Equal(t, "welcome", client.markSeenReq.CardId)
}

// FS-PG5A4 R25, §API surface: a card id outside the shape is 422 at the edge
// and never reaches auth-service.
func TestMarkTutorialCardSeen_BadCardID_Returns422(t *testing.T) {
	long := "a" + strings.Repeat("b", 64) // 65 characters
	for _, id := range []string{"Bad-Id", "1welcome", "_welcome", "welcome!", long} {
		t.Run(id, func(t *testing.T) {
			client := &stubAuthClient{}
			r := newSignedInRouter(client)

			w := testsupport.Do(r, http.MethodPost, "/api/member/tutorials/"+id+"/seen", "")

			testsupport.AssertProblem(t, w, http.StatusUnprocessableEntity, string(errcode.ValidationFailed))
			assert.Nil(t, client.markSeenReq, "a malformed card id never reaches auth-service")
		})
	}
}

// FS-PG5A4 §API surface: the longest legal id passes the edge.
func TestMarkTutorialCardSeen_SixtyFourCharacterID_Passes(t *testing.T) {
	client := &stubAuthClient{}
	r := newSignedInRouter(client)

	w := testsupport.Do(r, http.MethodPost, "/api/member/tutorials/a"+strings.Repeat("_9", 31)+"z/seen", "")

	assert.Equal(t, http.StatusNoContent, w.Code, w.Body.String())
}

// FS-PG5A4 §API surface: both routes are protected, so no token answers 401
// through the real middleware and auth-service is never called.
func TestTutorialCardRoutes_NoToken_Returns401(t *testing.T) {
	for _, op := range tutorialCardOps {
		t.Run(op.name, func(t *testing.T) {
			client := &stubAuthClient{}
			r := gin.New()
			gwauth.RegisterOperations(contract.New(r), gwauth.NewHandler(client),
				contract.Protected(auth.AuthMiddleware()), contract.SeamError, contract.Secured)

			w := testsupport.Do(r, op.method, op.path, "")

			testsupport.AssertProblem(t, w, http.StatusUnauthorized, string(errcode.Unauthenticated))
			assert.Nil(t, client.listSeenReq)
			assert.Nil(t, client.markSeenReq)
		})
	}
}

// FS-PG5A4 §API surface: downstream failures resolve through the group's
// seam: auth-service down is 503, the token's member gone is 404 on the mark,
// anything else 500.
func TestTutorialCardRoutes_DownstreamFailures(t *testing.T) {
	cases := []struct {
		name     string
		err      error
		ops      []string
		wantHTTP int
		wantCode errcode.Code
	}{
		{"unavailable", status.Error(codes.Unavailable, "connection refused"), []string{"list", "mark"}, http.StatusServiceUnavailable, errcode.ServiceUnavailable},
		{"internal", status.Error(codes.Internal, "boom"), []string{"list", "mark"}, http.StatusInternalServerError, errcode.Internal},
		{"not found", status.Error(codes.NotFound, "no such member"), []string{"mark"}, http.StatusNotFound, errcode.NotFound},
	}
	for _, tc := range cases {
		for _, op := range tutorialCardOps {
			if !slices.Contains(tc.ops, op.name) {
				continue
			}
			t.Run(tc.name+"/"+op.name, func(t *testing.T) {
				r := newSignedInRouter(&stubAuthClient{err: tc.err})

				w := testsupport.Do(r, op.method, op.path, "")

				testsupport.AssertProblem(t, w, tc.wantHTTP, string(tc.wantCode))
			})
		}
	}
}

var tutorialCardOps = []struct{ name, method, path string }{
	{"list", http.MethodGet, "/api/member/tutorials"},
	{"mark", http.MethodPost, "/api/member/tutorials/welcome/seen"},
}
