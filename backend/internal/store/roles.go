package store

import (
	"context"
	"time"
)

// Permissions a staff role can hold. Managing roles and reading the action log
// are left to the super admin.
var Permissions = []string{
	"reports.manage",       // close reports, hide reported words
	"words.moderate",       // hide, edit, delete words; set their card look
	"suggestions.moderate", // edit, delete, mark official
	"talk.moderate",        // edit or remove discussion comments, poems and quotes
	"users.view",           // see the people list and emails
	"users.manage",         // block, sign out, edit profiles, delete votes, delete accounts
	"queue.manage",         // publishing queue and its pace
	"messages.read",        // contact messages
	"images.manage",        // share-card picture library
}

func ValidPermission(p string) bool {
	for _, q := range Permissions {
		if q == p {
			return true
		}
	}
	return false
}

type Role struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Permissions []string  `json:"permissions"`
	Members     int       `json:"members"`
	CreatedAt   time.Time `json:"createdAt"`
}

// LoadPermissions fills u.RoleName and u.Permissions from the user's role.
func (s *Store) LoadPermissions(ctx context.Context, u *User) error {
	if u == nil || u.RoleID == nil {
		return nil
	}
	err := s.DB.QueryRow(ctx, `SELECT name, permissions FROM roles WHERE id=$1`, *u.RoleID).Scan(&u.RoleName, &u.Permissions)
	if err != nil {
		return notFound(err)
	}
	return nil
}

func (s *Store) ListRoles(ctx context.Context) ([]Role, error) {
	rows, err := s.DB.Query(ctx, `SELECT r.id, r.name, r.permissions, r.created_at,
		(SELECT count(*) FROM users u WHERE u.role_id = r.id)::int FROM roles r ORDER BY r.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Role{}
	for rows.Next() {
		var r Role
		if err := rows.Scan(&r.ID, &r.Name, &r.Permissions, &r.CreatedAt, &r.Members); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) CreateRole(ctx context.Context, name string, perms []string) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `INSERT INTO roles (name, permissions) VALUES ($1,$2) RETURNING id`, name, perms).Scan(&id)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	return id, err
}

func (s *Store) UpdateRole(ctx context.Context, id int64, name string, perms []string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE roles SET name=$2, permissions=$3 WHERE id=$1`, id, name, perms)
	if isUnique(err) {
		return ErrDuplicate
	}
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) DeleteRole(ctx context.Context, id int64) error {
	return execOne(s.DB.Exec(ctx, `DELETE FROM roles WHERE id=$1`, id))
}

// AssignRole gives a staff role to a person (nil takes it away). The super
// admin's own account is never changed here.
func (s *Store) AssignRole(ctx context.Context, userID int64, roleID *int64) error {
	return execOne(s.DB.Exec(ctx, `UPDATE users SET role_id=$2 WHERE id=$1 AND role <> 'admin'
		AND ($2::bigint IS NULL OR EXISTS (SELECT 1 FROM roles WHERE id=$2))`, userID, roleID))
}

// ---- action log ----

type LogEntry struct {
	ID         int64     `json:"id"`
	Actor      *Author   `json:"actor"`
	Action     string    `json:"action"`
	TargetType string    `json:"targetType"`
	TargetID   *int64    `json:"targetId"`
	Detail     string    `json:"detail"`
	CreatedAt  time.Time `json:"createdAt"`
}

func (s *Store) Log(ctx context.Context, actorID int64, action, targetType string, targetID int64, detail string) {
	if len(detail) > 500 {
		detail = detail[:500]
	}
	s.DB.Exec(ctx, `INSERT INTO admin_log (actor_id, action, target_type, target_id, detail) VALUES ($1,$2,$3,$4,$5)`,
		actorID, action, targetType, targetID, detail)
}

func (s *Store) ListLog(ctx context.Context, limit, offset int) ([]LogEntry, error) {
	rows, err := s.DB.Query(ctx, `SELECT l.id, u.username, u.display_name, u.avatar_url, l.action, l.target_type, l.target_id, l.detail, l.created_at
		FROM admin_log l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.id DESC LIMIT $1 OFFSET $2`, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LogEntry{}
	for rows.Next() {
		var e LogEntry
		var un, dn, av *string
		if err := rows.Scan(&e.ID, &un, &dn, &av, &e.Action, &e.TargetType, &e.TargetID, &e.Detail, &e.CreatedAt); err != nil {
			return nil, err
		}
		e.Actor = author(un, dn, av)
		out = append(out, e)
	}
	return out, rows.Err()
}

// ---- more staff actions on people ----

// SignOutEverywhere drops all of a person's sessions.
func (s *Store) SignOutEverywhere(ctx context.Context, userID int64) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM sessions WHERE user_id=$1`, userID)
	return err
}

// AdminUpdateProfile edits a person's public name and bio, and optionally removes the avatar.
func (s *Store) AdminUpdateProfile(ctx context.Context, userID int64, displayName, bio string, clearAvatar bool) error {
	return execOne(s.DB.Exec(ctx, `UPDATE users SET display_name=$2, bio=$3,
		avatar_url = CASE WHEN $4 THEN '' ELSE avatar_url END WHERE id=$1 AND role <> 'admin'`, userID, displayName, bio, clearAvatar))
}

// WipeVotes removes every vote a person cast; returns how many.
func (s *Store) WipeVotes(ctx context.Context, userID int64) (int64, error) {
	tag, err := s.DB.Exec(ctx, `DELETE FROM votes WHERE user_id=$1`, userID)
	return tag.RowsAffected(), err
}

// DeleteUserContent removes a person's words and suggestions (with their votes).
func (s *Store) DeleteUserContent(ctx context.Context, userID int64) (int64, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	t1, err := tx.Exec(ctx, `DELETE FROM suggestions WHERE created_by=$1`, userID)
	if err != nil {
		return 0, err
	}
	t2, err := tx.Exec(ctx, `DELETE FROM words WHERE created_by=$1`, userID)
	if err != nil {
		return 0, err
	}
	return t1.RowsAffected() + t2.RowsAffected(), tx.Commit(ctx)
}

// DeleteUser removes an account. Its votes and sessions go with it; its words
// and suggestions stay, without an author. The super admin cannot be deleted.
func (s *Store) DeleteUser(ctx context.Context, userID int64) error {
	return execOne(s.DB.Exec(ctx, `DELETE FROM users WHERE id=$1 AND role <> 'admin'`, userID))
}

// ---- more staff actions on words ----

func (s *Store) UpdateWord(ctx context.Context, id int64, term, context, kind string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE words SET term=$2, context=$3, kind=$4, edited_at=now() WHERE id=$1`, id, term, context, kind)
	if isUnique(err) {
		return ErrDuplicate
	}
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) DeleteWord(ctx context.Context, id int64) error {
	return execOne(s.DB.Exec(ctx, `DELETE FROM words WHERE id=$1`, id))
}

// UpdateSuggestion is the staff edit; a nil example keeps the current one.
func (s *Store) UpdateSuggestion(ctx context.Context, id int64, text, note string, example *string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE suggestions SET text=$2, note=$3, example=COALESCE($4, example), edited_at=now() WHERE id=$1`, id, text, note, example)
	if isUnique(err) {
		return ErrDuplicate
	}
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) SetSuggestionOfficial(ctx context.Context, id int64, official bool) error {
	return execOne(s.DB.Exec(ctx, `UPDATE suggestions SET is_official=$2 WHERE id=$1`, id, official))
}

// WordOwner returns who opened a word (0 when unknown).
func (s *Store) WordOwner(ctx context.Context, id int64) (int64, error) {
	var owner *int64
	if err := s.DB.QueryRow(ctx, `SELECT created_by FROM words WHERE id=$1`, id).Scan(&owner); err != nil {
		return 0, notFound(err)
	}
	if owner == nil {
		return 0, nil
	}
	return *owner, nil
}

func (s *Store) SetCardStyle(ctx context.Context, id int64, color, pattern string) error {
	return execOne(s.DB.Exec(ctx, `UPDATE words SET card_color=$2, card_pattern=$3 WHERE id=$1`, id, color, pattern))
}
