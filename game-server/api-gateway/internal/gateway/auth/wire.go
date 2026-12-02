package auth

import "github.com/darkphotonKN/barrowspire-server/api-gateway/internal/wire"

// Transport types for the serialized member surface (FS-NTPW2 slice 1).
//
// These are TRANSCRIPTIONS, not designs. Every field name, type, and
// `omitempty` here mirrors what the endpoint already puts on the wire, because
// today's responses marshal downstream protobuf structs directly and protoc
// emits `omitempty` on every scalar. Dropping an `omitempty` would add members
// to responses that currently omit them — a behavior change, which ADR-0002 §1
// forbids this feature from making.
//
// They exist as separate types rather than reusing the protobuf structs because
// ADR-0001 §5 puts downstream models off the wire: a proto regeneration must not
// be able to silently reshape the public contract.
//
// Known-ugly things transcribed on purpose, each a pioneer-log candidate:
//   - timestamps are {seconds, nanos} objects, not RFC 3339 strings;
//   - `status` on a member is an integer with no documented meaning;
//   - every success response is wrapped in a `statusCode` + `message` envelope
//     that duplicates the HTTP status.

// Member is a member as the gateway already publishes it.
type Member struct {
	ID            string          `json:"id,omitempty" doc:"Member id (UUID)"`
	Name          string          `json:"name,omitempty" doc:"Display name"`
	Email         string          `json:"email,omitempty" doc:"Email address"`
	Status        int32           `json:"status,omitempty" doc:"Account status code as stored by auth-service"`
	AverageRating float32         `json:"average_rating,omitempty" doc:"Average rating"`
	CreatedAt     *wire.Timestamp `json:"created_at,omitempty" doc:"Creation time"`
	UpdatedAt     *wire.Timestamp `json:"updated_at,omitempty" doc:"Last update time"`
	Role          string          `json:"role,omitempty" doc:"Member role"`
	// No omitempty, unlike every other member here: false is the state a
	// client acts on, so it must be on the wire, not absent (FS-V6SFK §API
	// surface).
	EmailVerified bool `json:"email_verified" doc:"Whether the member has verified their email with a code"`
}

// LoginResult is the `result` member of a successful sign-in.
type LoginResult struct {
	AccessToken      string  `json:"access_token,omitempty" doc:"Bearer token for the Authorization header"`
	RefreshToken     string  `json:"refresh_token,omitempty" doc:"Refresh token"`
	AccessExpiresIn  int32   `json:"access_expires_in,omitempty" doc:"Access token lifetime in seconds"`
	RefreshExpiresIn int32   `json:"refresh_expires_in,omitempty" doc:"Refresh token lifetime in seconds"`
	MemberInfo       *Member `json:"member_info,omitempty" doc:"The signed-in member"`
}

// RefreshResult is what renewal answers (FS-ZPX58 §API surface): a new access
// token and the member as it reads now. New with FS-ZPX58, so it is bare and
// its members are not omitempty. It carries no refresh token: v1 does not
// rotate (ADR-0066), so the client keeps the one it holds.
type RefreshResult struct {
	AccessToken     string  `json:"access_token" doc:"Bearer token for the Authorization header"`
	AccessExpiresIn int32   `json:"access_expires_in" doc:"Access token lifetime in seconds"`
	MemberInfo      *Member `json:"member_info" doc:"The member, as the new access token was minted from"`
}

// SeenTutorialCards is what the seen list answers (FS-PG5A4 §API surface).
// New, so bare. Seen is never omitted and never null: an account that has seen
// no card answers an empty list.
type SeenTutorialCards struct {
	Seen []string `json:"seen" nullable:"false" doc:"The tutorial card ids the member has seen, in any order; empty when none"`
}

// ---------------------------------------------------------------------------
// Request bodies
//
// Optionality is transcribed, not corrected. Today these bind into protobuf
// structs with NO `binding:"required"` tags, so an empty body is accepted and
// the downstream decides — which is why signing in with `{}` reaches
// auth-service rather than failing at the edge. Adding `required` here would
// move a 401 to a 422 and is a behavior change (ADR-0002 §1).
// ---------------------------------------------------------------------------

type SignupBody struct {
	Name     string `json:"name,omitempty" doc:"Display name"`
	Email    string `json:"email,omitempty" doc:"Email address"`
	Password string `json:"password,omitempty" doc:"Plaintext password"`
}

type SigninBody struct {
	Email    string `json:"email,omitempty" doc:"Email address"`
	Password string `json:"password,omitempty" doc:"Plaintext password"`
}

type UpdatePasswordBody struct {
	CurrentPassword   string `json:"current_password,omitempty" doc:"Current password"`
	NewPassword       string `json:"new_password,omitempty" doc:"New password"`
	RepeatNewPassword string `json:"repeat_new_password,omitempty" doc:"New password, repeated"`
}

type UpdateInfoBody struct {
	Name   string `json:"name,omitempty" doc:"New display name"`
	Status string `json:"status,omitempty" doc:"New status"`
}

// VerifyEmailBody and ChangeEmailBody are new with FS-V6SFK, not
// transcriptions, so they declare what they require. Only the shape is checked
// here; auth-service owns every rule about the code and the address.
type VerifyEmailBody struct {
	Code string `json:"code" required:"true" pattern:"^[0-9]{6}$" doc:"The 6-digit verification code from the email"`
}

type ChangeEmailBody struct {
	Email string `json:"email" required:"true" doc:"The new email address"`
}

// RefreshBody is new with FS-ZPX58, so it declares what it requires. Only the
// shape is checked here; auth-service owns every rule about the token.
type RefreshBody struct {
	RefreshToken string `json:"refresh_token" required:"true" minLength:"1" doc:"The refresh token from sign-in or verification"`
}

// ---------------------------------------------------------------------------
// Response envelopes
//
// Every success response carries `statusCode` and usually `message`, both
// duplicating information already in the HTTP response. Transcribed verbatim:
// removing the envelope is the deliberate shape break ADR-0001 §11 assigns to a
// client cutover, not something a wrap may do silently.
// ---------------------------------------------------------------------------

type memberEnvelope struct {
	StatusCode int     `json:"statusCode" doc:"Duplicates the HTTP status"`
	Message    string  `json:"message" doc:"Human-readable summary"`
	Result     *Member `json:"result" doc:"The member"`
}

type loginEnvelope struct {
	StatusCode int          `json:"statusCode" doc:"Duplicates the HTTP status"`
	Message    string       `json:"message" doc:"Human-readable summary"`
	Result     *LoginResult `json:"result" doc:"Tokens and member info"`
}

type successEnvelope struct {
	StatusCode int    `json:"statusCode" doc:"Duplicates the HTTP status"`
	Message    string `json:"message" doc:"Message chosen by auth-service"`
	Success    bool   `json:"success" doc:"Whether the operation succeeded"`
}
