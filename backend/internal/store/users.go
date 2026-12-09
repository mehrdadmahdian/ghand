package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"strings"
	"time"
	"unicode"
)

type User struct {
	ID            int64      `json:"id"`
	Email         string     `json:"-"`
	EmailVerified bool       `json:"-"`
	PasswordHash  *string    `json:"-"`
	GoogleSub     *string    `json:"-"`
	Username      string     `json:"username"`
	DisplayName   string     `json:"displayName"`
	Bio           string     `json:"bio"`
	AvatarURL     string     `json:"avatarUrl"`
	CreatedAt     time.Time  `json:"createdAt"`
	Role          string     `json:"-"`
	BlockedAt     *time.Time `json:"-"`
	RoleID        *int64     `json:"-"`
	Theme         string     `json:"-"` // colour theme the person picked; '' = site default
	AdultOK       bool       `json:"-"` // said they are 18 or older (self-declared)
	// Filled from the user's staff role by LoadPermissions.
	RoleName    string   `json:"-"`
	Permissions []string `json:"-"`
}

// IsAdmin reports the super admin, who can do everything. Only the CLI makes one.
func (u *User) IsAdmin() bool { return u != nil && u.Role == "admin" }

// IsStaff reports anyone who can open the admin panel.
func (u *User) IsStaff() bool { return u.IsAdmin() || (u != nil && len(u.Permissions) > 0) }

// Can reports whether the user holds a permission.
func (u *User) Can(perm string) bool {
	if u.IsAdmin() {
		return true
	}
	if u == nil {
		return false
	}
	for _, p := range u.Permissions {
		if p == perm {
			return true
		}
	}
	return false
}

func (u *User) IsBlocked() bool { return u != nil && u.BlockedAt != nil }

const userCols = `id, email, email_verified, password_hash, google_sub, username, display_name, bio, avatar_url, created_at, role, blocked_at, role_id, theme, adult_ok`

func scanUser(row interface{ Scan(...any) error }) (*User, error) {
	u := &User{}
	err := row.Scan(&u.ID, &u.Email, &u.EmailVerified, &u.PasswordHash, &u.GoogleSub, &u.Username, &u.DisplayName, &u.Bio, &u.AvatarURL, &u.CreatedAt, &u.Role, &u.BlockedAt, &u.RoleID, &u.Theme, &u.AdultOK)
	if err != nil {
		return nil, notFound(err)
	}
	return u, nil
}

// usernameBase turns an email local-part into a safe handle seed.
func usernameBase(email string) string {
	local := strings.ToLower(strings.SplitN(email, "@", 2)[0])
	var b strings.Builder
	for _, r := range local {
		if (r >= 'a' && r <= 'z') || unicode.IsDigit(r) || r == '_' {
			b.WriteRune(r)
		}
		if b.Len() >= 16 {
			break
		}
	}
	if b.Len() < 3 {
		return "user"
	}
	return b.String()
}

func randSuffix() string {
	b := make([]byte, 2)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func (s *Store) CreateUser(ctx context.Context, email, displayName string, passwordHash, googleSub *string, verified bool, avatar string) (*User, error) {
	base := usernameBase(email)
	for i := 0; i < 6; i++ {
		username := base
		if i > 0 {
			username = base + "_" + randSuffix()
		}
		row := s.DB.QueryRow(ctx, `INSERT INTO users (email, email_verified, password_hash, google_sub, username, display_name, avatar_url)
			VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING `+userCols,
			email, verified, passwordHash, googleSub, username, displayName, avatar)
		u, err := scanUser(row)
		if err == nil {
			return u, nil
		}
		if isUnique(err) && strings.Contains(err.Error(), "username") {
			continue
		}
		if isUnique(err) {
			return nil, ErrDuplicate
		}
		return nil, err
	}
	return nil, ErrDuplicate
}

func (s *Store) UserByEmail(ctx context.Context, email string) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE lower(email)=lower($1)`, email))
}

func (s *Store) UserByID(ctx context.Context, id int64) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE id=$1`, id))
}

func (s *Store) UserByUsername(ctx context.Context, username string) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE username=$1`, username))
}

func (s *Store) UserByGoogleSub(ctx context.Context, sub string) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE google_sub=$1`, sub))
}

// LinkGoogle attaches a Google identity to an existing account. If the account's
// email was never verified, its password is dropped and its sessions revoked:
// otherwise someone could pre-register a victim's email and keep access after
// the real owner signs in with Google.
func (s *Store) LinkGoogle(ctx context.Context, u *User, sub, avatar string) (*User, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if !u.EmailVerified {
		if _, err := tx.Exec(ctx, `UPDATE users SET password_hash=NULL WHERE id=$1`, u.ID); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id=$1`, u.ID); err != nil {
			return nil, err
		}
	}
	row := tx.QueryRow(ctx, `UPDATE users SET google_sub=$2, email_verified=TRUE,
		avatar_url=CASE WHEN avatar_url='' THEN $3 ELSE avatar_url END
		WHERE id=$1 RETURNING `+userCols, u.ID, sub, avatar)
	nu, err := scanUser(row)
	if err != nil {
		return nil, err
	}
	return nu, tx.Commit(ctx)
}

func (s *Store) UpdateProfile(ctx context.Context, id int64, displayName, bio string) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `UPDATE users SET display_name=$2, bio=$3 WHERE id=$1 RETURNING `+userCols, id, displayName, bio))
}

// Sessions: only a SHA-256 of the token is stored, so a DB leak can't be replayed.

func (s *Store) CreateSession(ctx context.Context, hash []byte, userID int64, expires time.Time) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)`, hash, userID, expires)
	return err
}

func (s *Store) UserBySession(ctx context.Context, hash []byte) (*User, error) {
	return scanUser(s.DB.QueryRow(ctx, `SELECT `+prefixed("u.")+` FROM sessions s JOIN users u ON u.id=s.user_id
		WHERE s.token_hash=$1 AND s.expires_at > now()`, hash))
}

func (s *Store) DeleteSession(ctx context.Context, hash []byte) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM sessions WHERE token_hash=$1`, hash)
	return err
}

func (s *Store) PurgeExpiredSessions(ctx context.Context) {
	s.DB.Exec(ctx, `DELETE FROM sessions WHERE expires_at < now()`)
}

func prefixed(p string) string {
	parts := strings.Split(userCols, ", ")
	for i := range parts {
		parts[i] = p + parts[i]
	}
	return strings.Join(parts, ", ")
}

// MakeAdmin promotes the account with this email to admin and marks its email
// verified. It is run by hand by the operator (`api make-admin <email>`).
func (s *Store) MakeAdmin(ctx context.Context, email string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE users SET role='admin', email_verified=TRUE WHERE lower(email)=lower($1)`, strings.TrimSpace(email))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// SetTheme stores the person's colour theme (” = follow the site default).
func (s *Store) SetTheme(ctx context.Context, id int64, theme string) error {
	_, err := s.DB.Exec(ctx, `UPDATE users SET theme=$2 WHERE id=$1`, id, theme)
	return err
}

// MarkEmailVerified records that the person controls the account's address.
func (s *Store) MarkEmailVerified(ctx context.Context, id int64) error {
	_, err := s.DB.Exec(ctx, `UPDATE users SET email_verified=TRUE WHERE id=$1`, id)
	return err
}

// ResetPassword sets a new password hash, verifies the address (the reset link
// was sent there) and signs the account out everywhere.
func (s *Store) ResetPassword(ctx context.Context, id int64, hash string) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `UPDATE users SET password_hash=$2, email_verified=TRUE WHERE id=$1`, id, hash); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id=$1`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// DeleteOwnAccount removes the account and any email subscription for the same
// address. The super admin is never removed here.
func (s *Store) DeleteOwnAccount(ctx context.Context, id int64, email string) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `DELETE FROM subscriptions WHERE lower(email)=lower($1)`, email); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM users WHERE id=$1 AND role <> 'admin'`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
