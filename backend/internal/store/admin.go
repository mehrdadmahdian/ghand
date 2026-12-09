package store

import (
	"context"
	"time"
)

// ---- reports ----

type Report struct {
	ID           int64      `json:"id"`
	WordID       int64      `json:"wordId"`
	WordTerm     string     `json:"wordTerm"`
	WordHidden   bool       `json:"wordHidden"`
	SuggestionID *int64     `json:"suggestionId"`
	Suggestion   *string    `json:"suggestion"`
	CommentID    *int64     `json:"commentId"`
	Comment      *string    `json:"comment"`
	NoteID       *int64     `json:"noteId"`
	NoteBody     *string    `json:"noteBody"`
	Reporter     *Author    `json:"reporter"`
	ResolvedBy   *Author    `json:"resolvedBy"` // who closed the report, when it is closed
	Reason       string     `json:"reason"`
	Note         string     `json:"note"`
	Status       string     `json:"status"`
	CreatedAt    time.Time  `json:"createdAt"`
	ResolvedAt   *time.Time `json:"resolvedAt"`
	// How many open reports the same word has; helps spot pile-ups.
	OpenForWord int `json:"openForWord"`
}

// ReportTarget says what inside a word is reported; all nil means the word.
type ReportTarget struct {
	SuggestionID *int64
	CommentID    *int64
	NoteID       *int64
}

func (s *Store) CreateReport(ctx context.Context, reporterID, wordID int64, t ReportTarget, reason, note string) error {
	tag, err := s.DB.Exec(ctx, `INSERT INTO reports (word_id, suggestion_id, comment_id, note_id, reporter_id, reason, note)
		SELECT $1, $2, $6, $7, $3, $4, $5
		WHERE EXISTS (SELECT 1 FROM words WHERE id=$1)
		  AND ($2::bigint IS NULL OR EXISTS (SELECT 1 FROM suggestions WHERE id=$2 AND word_id=$1))
		  AND ($6::bigint IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id=$6 AND word_id=$1 AND deleted_at IS NULL))
		  AND ($7::bigint IS NULL OR EXISTS (SELECT 1 FROM word_notes WHERE id=$7 AND word_id=$1))`,
		wordID, t.SuggestionID, reporterID, reason, note, t.CommentID, t.NoteID)
	if isUnique(err) {
		return ErrDuplicate
	}
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) ListReports(ctx context.Context, status string, limit int) ([]Report, error) {
	rows, err := s.DB.Query(ctx, `
SELECT r.id, r.word_id, w.term, w.hidden_at IS NOT NULL, r.suggestion_id, sg.text, r.comment_id, c.body, r.note_id, wn.body,
       u.username, u.display_name, u.avatar_url, r.reason, r.note, r.status, r.created_at, r.resolved_at,
       (SELECT count(*) FROM reports r2 WHERE r2.word_id = r.word_id AND r2.status = 'open')::int,
       ru.username, ru.display_name, ru.avatar_url
FROM reports r
JOIN words w ON w.id = r.word_id
LEFT JOIN suggestions sg ON sg.id = r.suggestion_id
LEFT JOIN comments c ON c.id = r.comment_id
LEFT JOIN word_notes wn ON wn.id = r.note_id
LEFT JOIN users u ON u.id = r.reporter_id
LEFT JOIN users ru ON ru.id = r.resolved_by
WHERE ($1 = '' OR r.status = $1)
ORDER BY r.created_at DESC LIMIT $2`, status, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Report{}
	for rows.Next() {
		var r Report
		var un, dn, av, run, rdn, rav *string
		if err := rows.Scan(&r.ID, &r.WordID, &r.WordTerm, &r.WordHidden, &r.SuggestionID, &r.Suggestion, &r.CommentID, &r.Comment, &r.NoteID, &r.NoteBody, &un, &dn, &av,
			&r.Reason, &r.Note, &r.Status, &r.CreatedAt, &r.ResolvedAt, &r.OpenForWord, &run, &rdn, &rav); err != nil {
			return nil, err
		}
		r.Reporter = author(un, dn, av)
		r.ResolvedBy = author(run, rdn, rav)
		out = append(out, r)
	}
	return out, rows.Err()
}

// ResolveReport closes a report. With hideWord, the word is hidden and every
// open report on it is closed in the same step.
func (s *Store) ResolveReport(ctx context.Context, id, adminID int64, status string, hideWord bool) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var wordID int64
	if err := tx.QueryRow(ctx, `UPDATE reports SET status=$2, resolved_by=$3, resolved_at=now() WHERE id=$1 RETURNING word_id`, id, status, adminID).Scan(&wordID); err != nil {
		return notFound(err)
	}
	if hideWord {
		if _, err := tx.Exec(ctx, `UPDATE words SET hidden_at=now() WHERE id=$1 AND hidden_at IS NULL`, wordID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE reports SET status='resolved', resolved_by=$2, resolved_at=now() WHERE word_id=$1 AND status='open'`, wordID, adminID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// ---- words & suggestions ----

func (s *Store) SetWordHidden(ctx context.Context, id int64, hidden bool) error {
	tag, err := s.DB.Exec(ctx, `UPDATE words SET hidden_at = CASE WHEN $2 THEN COALESCE(hidden_at, now()) ELSE NULL END WHERE id=$1`, id, hidden)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) DeleteSuggestion(ctx context.Context, id int64) error {
	tag, err := s.DB.Exec(ctx, `DELETE FROM suggestions WHERE id=$1`, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// ---- users ----

type AdminUser struct {
	ID          int64      `json:"id"`
	Username    string     `json:"username"`
	DisplayName string     `json:"displayName"`
	Email       string     `json:"email"`
	AvatarURL   string     `json:"avatarUrl"`
	Role        string     `json:"role"`
	RoleID      *int64     `json:"roleId"`
	RoleName    string     `json:"roleName"`
	Bio         string     `json:"bio"`
	Google      bool       `json:"google"`
	BlockedAt   *time.Time `json:"blockedAt"`
	FlaggedAt   *time.Time `json:"flaggedAt"`
	FlagNote    string     `json:"flagNote"`
	CreatedAt   time.Time  `json:"createdAt"`
	Words       int        `json:"words"`
	Suggestions int        `json:"suggestions"`
	Votes       int        `json:"votes"`
	Reported    int        `json:"reported"`
}

func (s *Store) ListUsers(ctx context.Context, q, filter string, limit, offset int) ([]AdminUser, error) {
	rows, err := s.DB.Query(ctx, `
SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.role, u.role_id, COALESCE(rl.name, ''), u.bio, u.google_sub IS NOT NULL, u.blocked_at, u.flagged_at, u.flag_note, u.created_at,
       (SELECT count(*) FROM words w WHERE w.created_by = u.id)::int,
       (SELECT count(*) FROM suggestions s WHERE s.created_by = u.id)::int,
       (SELECT count(*) FROM votes v WHERE v.user_id = u.id)::int,
       (SELECT count(*) FROM reports r JOIN words w ON w.id = r.word_id WHERE w.created_by = u.id)::int
FROM users u
LEFT JOIN roles rl ON rl.id = u.role_id
WHERE ($4 = '' OR ($4 = 'staff' AND (u.role = 'admin' OR u.role_id IS NOT NULL)) OR ($4 = 'blocked' AND u.blocked_at IS NOT NULL) OR ($4 = 'flagged' AND u.flagged_at IS NOT NULL))
  AND ($1 = '' OR u.username ILIKE '%'||$1||'%' OR u.display_name ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%')
ORDER BY u.created_at DESC LIMIT $2 OFFSET $3`, q, limit, offset, filter)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminUser{}
	for rows.Next() {
		var u AdminUser
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.Role, &u.RoleID, &u.RoleName, &u.Bio, &u.Google, &u.BlockedAt, &u.FlaggedAt, &u.FlagNote, &u.CreatedAt,
			&u.Words, &u.Suggestions, &u.Votes, &u.Reported); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// SetBlocked blocks or unblocks a user. Blocking also signs them out everywhere.
// Admins cannot be blocked.
func (s *Store) SetBlocked(ctx context.Context, id int64, blocked bool) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, `UPDATE users SET blocked_at = CASE WHEN $2 THEN COALESCE(blocked_at, now()) ELSE NULL END WHERE id=$1 AND role <> 'admin'`, id, blocked)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	if blocked {
		if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id=$1`, id); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// ---- overview ----

type Overview struct {
	Stats
	OpenReports    int `json:"openReports"`
	UnreadMessages int `json:"unreadMessages"`
	Blocked        int `json:"blocked"`
	Hidden         int `json:"hidden"`
	Subscribers    int `json:"subscribers"`
	NewUsersWeek   int `json:"newUsersWeek"`
	NewWordsWeek   int `json:"newWordsWeek"`
	Queued         int `json:"queued"`
	PendingDupes   int `json:"pendingDupes"`
}

func (s *Store) Overview(ctx context.Context) (Overview, error) {
	var o Overview
	st, err := s.Stats(ctx)
	if err != nil {
		return o, err
	}
	o.Stats = st
	err = s.DB.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM reports WHERE status='open'),
		(SELECT count(*) FROM contact_messages WHERE NOT is_read),
		(SELECT count(*) FROM users WHERE blocked_at IS NOT NULL),
		(SELECT count(*) FROM words WHERE hidden_at IS NOT NULL AND queued_pos IS NULL),
		(SELECT count(*) FROM subscriptions WHERE confirmed_at IS NOT NULL),
		(SELECT count(*) FROM users WHERE created_at > now() - interval '7 days'),
		(SELECT count(*) FROM words WHERE created_at > now() - interval '7 days' AND queued_pos IS NULL),
		(SELECT count(*) FROM words WHERE queued_pos IS NOT NULL)`).
		Scan(&o.OpenReports, &o.UnreadMessages, &o.Blocked, &o.Hidden, &o.Subscribers, &o.NewUsersWeek, &o.NewWordsWeek, &o.Queued)
	if err == nil {
		o.PendingDupes, err = s.PendingDupes(ctx)
	}
	return o, err
}

// ---- contact messages ----

type ContactMessage struct {
	ID        int64     `json:"id"`
	User      *Author   `json:"user"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	Body      string    `json:"body"`
	IsRead    bool      `json:"isRead"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Store) CreateContactMessage(ctx context.Context, userID *int64, name, email, body string) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO contact_messages (user_id, name, email, body) VALUES ($1,$2,$3,$4)`, userID, name, email, body)
	return err
}

func (s *Store) ListContactMessages(ctx context.Context, limit int) ([]ContactMessage, error) {
	rows, err := s.DB.Query(ctx, `SELECT m.id, u.username, u.display_name, u.avatar_url, m.name, m.email, m.body, m.is_read, m.created_at
		FROM contact_messages m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ContactMessage{}
	for rows.Next() {
		var m ContactMessage
		var un, dn, av *string
		if err := rows.Scan(&m.ID, &un, &dn, &av, &m.Name, &m.Email, &m.Body, &m.IsRead, &m.CreatedAt); err != nil {
			return nil, err
		}
		m.User = author(un, dn, av)
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) MarkMessageRead(ctx context.Context, id int64, read bool) error {
	tag, err := s.DB.Exec(ctx, `UPDATE contact_messages SET is_read=$2 WHERE id=$1`, id, read)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// ResolveByDeletingSuggestion removes the reported suggestion and closes every
// open report about it.
func (s *Store) ResolveByDeletingSuggestion(ctx context.Context, id, adminID int64) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var sid *int64
	if err := tx.QueryRow(ctx, `SELECT suggestion_id FROM reports WHERE id=$1`, id).Scan(&sid); err != nil {
		return notFound(err)
	}
	if sid == nil {
		return ErrNotFound
	}
	if _, err := tx.Exec(ctx, `UPDATE reports SET status='resolved', resolved_by=$2, resolved_at=now() WHERE (id=$1 OR suggestion_id=$3) AND status='open'`, id, adminID, *sid); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM suggestions WHERE id=$1`, *sid); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// SetUserFlag marks an account as suspicious (with a short reason) or clears the mark.
func (s *Store) SetUserFlag(ctx context.Context, id int64, on bool, note string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE users SET
		flagged_at = CASE WHEN $2 THEN COALESCE(flagged_at, now()) ELSE NULL END,
		flag_note = CASE WHEN $2 THEN $3 ELSE '' END
		WHERE id=$1`, id, on, note)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}
