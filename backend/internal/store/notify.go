package store

import (
	"context"
	"encoding/json"
	"time"
)

// Notification kinds. Each person chooses, per kind, whether it shows on the
// site and whether it is emailed.
var NotifyKinds = []string{"suggestion", "lead", "votes", "comment", "reply", "note", "review"}

type NotifyPref struct {
	Site  bool `json:"site"`
	Email bool `json:"email"`
}

// DefaultPrefs: everything on the site, nothing by email until asked for.
func DefaultPrefs() map[string]NotifyPref {
	return map[string]NotifyPref{
		"suggestion": {Site: true},
		"lead":       {Site: true},
		"votes":      {Site: true},
		"comment":    {Site: true},
		"reply":      {Site: true},
		"note":       {Site: true},
		"review":     {Site: true}, // staff decided on a word you sent that was already here
	}
}

func mergePrefs(raw []byte) map[string]NotifyPref {
	p := DefaultPrefs()
	var saved map[string]NotifyPref
	if json.Unmarshal(raw, &saved) == nil {
		for _, k := range NotifyKinds {
			if v, ok := saved[k]; ok {
				p[k] = v
			}
		}
	}
	return p
}

func (s *Store) NotifyPrefs(ctx context.Context, userID int64) (map[string]NotifyPref, error) {
	var raw []byte
	if err := s.DB.QueryRow(ctx, `SELECT notify_prefs FROM users WHERE id=$1`, userID).Scan(&raw); err != nil {
		return nil, notFound(err)
	}
	return mergePrefs(raw), nil
}

func (s *Store) SetNotifyPrefs(ctx context.Context, userID int64, p map[string]NotifyPref) error {
	clean := map[string]NotifyPref{}
	for _, k := range NotifyKinds {
		if v, ok := p[k]; ok {
			clean[k] = v
		}
	}
	b, _ := json.Marshal(clean)
	return execOne(s.DB.Exec(ctx, `UPDATE users SET notify_prefs=$2 WHERE id=$1`, userID, b))
}

// ---- following ----

func (s *Store) Follow(ctx context.Context, userID, wordID int64) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO word_follows (user_id, word_id) SELECT $1, $2
		WHERE EXISTS (SELECT 1 FROM words WHERE id=$2) ON CONFLICT DO NOTHING`, userID, wordID)
	return err
}

func (s *Store) Unfollow(ctx context.Context, userID, wordID int64) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM word_follows WHERE user_id=$1 AND word_id=$2`, userID, wordID)
	return err
}

// FollowInfo returns how many follow a word and whether the viewer does.
func (s *Store) FollowInfo(ctx context.Context, wordID, viewerID int64) (count int, following bool, err error) {
	err = s.DB.QueryRow(ctx, `SELECT count(*)::int, COALESCE(bool_or(user_id=$2), false) FROM word_follows WHERE word_id=$1`, wordID, viewerID).Scan(&count, &following)
	return
}

// ---- creating notifications ----

// notify inserts one notification per recipient, honouring each person's
// choices. Recipients who turned the kind off everywhere get nothing.
func (s *Store) notify(ctx context.Context, recipients []int64, kind string, wordID, suggestionID, actorID int64, detail string) error {
	for _, uid := range recipients {
		if uid == actorID {
			continue
		}
		var raw []byte
		if err := s.DB.QueryRow(ctx, `SELECT notify_prefs FROM users WHERE id=$1 AND blocked_at IS NULL`, uid).Scan(&raw); err != nil {
			continue
		}
		p := mergePrefs(raw)[kind]
		if !p.Site && !p.Email {
			continue
		}
		var sugg, actor any
		if suggestionID > 0 {
			sugg = suggestionID
		}
		if actorID > 0 {
			actor = actorID
		}
		if _, err := s.DB.Exec(ctx, `INSERT INTO notifications (user_id, kind, word_id, suggestion_id, actor_id, detail, in_app, want_email)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, uid, kind, wordID, sugg, actor, detail, p.Site, p.Email); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) followers(ctx context.Context, wordID int64) ([]int64, error) {
	rows, err := s.DB.Query(ctx, `SELECT user_id FROM word_follows WHERE word_id=$1`, wordID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// OnNewSuggestion: the suggester follows the word, its followers hear about it.
func (s *Store) OnNewSuggestion(ctx context.Context, wordID, suggestionID, actorID int64, text string) error {
	s.Follow(ctx, actorID, wordID)
	ids, err := s.followers(ctx, wordID)
	if err != nil {
		return err
	}
	return s.notify(ctx, ids, "suggestion", wordID, suggestionID, actorID, text)
}

// Vote milestones worth telling the suggestion's author about.
var voteMilestones = map[int]bool{1: true, 5: true, 10: true, 25: true, 50: true, 100: true, 250: true, 500: true, 1000: true}

// OnVote runs after an up or down vote: it tells the author about milestones
// and the followers when the leading suggestion changes.
func (s *Store) OnVote(ctx context.Context, suggestionID, voterID int64, value int) error {
	var wordID int64
	var author *int64
	var up int
	var text string
	err := s.DB.QueryRow(ctx, `SELECT s.word_id, s.created_by, s.text,
		(SELECT count(*) FROM votes v WHERE v.suggestion_id=s.id AND v.value=1)::int
		FROM suggestions s WHERE s.id=$1`, suggestionID).Scan(&wordID, &author, &text, &up)
	if err != nil {
		return notFound(err)
	}
	if value == 1 && author != nil && voteMilestones[up] {
		// Only once per milestone, even if votes go up and down around it.
		var seen bool
		s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM notifications WHERE user_id=$1 AND kind='votes' AND suggestion_id=$2 AND detail=$3)`,
			*author, suggestionID, itoa(up)).Scan(&seen)
		if !seen {
			if err := s.notify(ctx, []int64{*author}, "votes", wordID, suggestionID, 0, itoa(up)); err != nil {
				return err
			}
		}
	}

	// Has the lead changed?
	var leadID *int64
	var leadText string
	var leadScore int
	var prev *int64
	err = s.DB.QueryRow(ctx, `SELECT w.lead_id, t.id, t.text, t.score FROM words w
		LEFT JOIN LATERAL (
			SELECT s.id, s.text, COALESCE(SUM(v.value),0)::int AS score
			FROM suggestions s LEFT JOIN votes v ON v.suggestion_id=s.id
			WHERE s.word_id=w.id GROUP BY s.id
			ORDER BY score DESC, s.is_official DESC, s.created_at ASC LIMIT 1) t ON TRUE
		WHERE w.id=$1`, wordID).Scan(&prev, &leadID, &leadText, &leadScore)
	if err != nil || leadID == nil || leadScore <= 0 {
		return nil
	}
	if prev != nil && *prev == *leadID {
		return nil
	}
	if _, err := s.DB.Exec(ctx, `UPDATE words SET lead_id=$2 WHERE id=$1`, wordID, *leadID); err != nil {
		return err
	}
	if prev == nil {
		return nil // first time we record a leader: nothing changed for anyone
	}
	ids, err := s.followers(ctx, wordID)
	if err != nil {
		return err
	}
	return s.notify(ctx, ids, "lead", wordID, *leadID, voterID, leadText)
}

func itoa(n int) string {
	b := []byte{}
	if n == 0 {
		return "0"
	}
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}

// ---- reading ----

type Notification struct {
	ID         int64     `json:"id"`
	Kind       string    `json:"kind"`
	WordID     *int64    `json:"wordId"`
	WordTerm   string    `json:"wordTerm"`
	Suggestion string    `json:"suggestion"`
	Actor      *Author   `json:"actor"`
	Detail     string    `json:"detail"`
	Read       bool      `json:"read"`
	CreatedAt  time.Time `json:"createdAt"`
}

func (s *Store) ListNotifications(ctx context.Context, userID int64, limit int) ([]Notification, error) {
	rows, err := s.DB.Query(ctx, `SELECT n.id, n.kind, n.word_id, COALESCE(w.term,''), COALESCE(sg.text,''),
		u.username, u.display_name, u.avatar_url, n.detail, n.read_at IS NOT NULL, n.created_at
		FROM notifications n
		LEFT JOIN words w ON w.id=n.word_id
		LEFT JOIN suggestions sg ON sg.id=n.suggestion_id
		LEFT JOIN users u ON u.id=n.actor_id
		WHERE n.user_id=$1 AND n.in_app AND (w.id IS NULL OR w.hidden_at IS NULL)
		ORDER BY n.id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		var n Notification
		var un, dn, av *string
		if err := rows.Scan(&n.ID, &n.Kind, &n.WordID, &n.WordTerm, &n.Suggestion, &un, &dn, &av, &n.Detail, &n.Read, &n.CreatedAt); err != nil {
			return nil, err
		}
		n.Actor = author(un, dn, av)
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) UnreadCount(ctx context.Context, userID int64) (int, error) {
	var n int
	err := s.DB.QueryRow(ctx, `SELECT count(*)::int FROM notifications WHERE user_id=$1 AND in_app AND read_at IS NULL`, userID).Scan(&n)
	return n, err
}

// MarkRead marks the given notifications read, or all of them when ids is empty.
func (s *Store) MarkRead(ctx context.Context, userID int64, ids []int64) error {
	if len(ids) == 0 {
		_, err := s.DB.Exec(ctx, `UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL`, userID)
		return err
	}
	_, err := s.DB.Exec(ctx, `UPDATE notifications SET read_at=now() WHERE user_id=$1 AND id = ANY($2) AND read_at IS NULL`, userID, ids)
	return err
}

// ---- email ----

type PendingEmail struct {
	UserID int64
	Email  string
	Name   string
	Items  []Notification
}

// PendingEmails gathers notifications waiting to be emailed, grouped per
// person. Only verified addresses get mail; the rest are marked done.
func (s *Store) PendingEmails(ctx context.Context, olderThan time.Duration) ([]PendingEmail, error) {
	if _, err := s.DB.Exec(ctx, `UPDATE notifications n SET emailed_at=now() FROM users u
		WHERE u.id=n.user_id AND n.want_email AND n.emailed_at IS NULL AND NOT u.email_verified`); err != nil {
		return nil, err
	}
	rows, err := s.DB.Query(ctx, `SELECT n.user_id, u.email, u.display_name, n.id, n.kind, COALESCE(w.term,''), COALESCE(sg.text,''), n.detail, n.word_id
		FROM notifications n JOIN users u ON u.id=n.user_id
		LEFT JOIN words w ON w.id=n.word_id LEFT JOIN suggestions sg ON sg.id=n.suggestion_id
		WHERE n.want_email AND n.emailed_at IS NULL AND n.created_at < now() - $1::interval AND u.blocked_at IS NULL
		ORDER BY n.user_id, n.id LIMIT 2000`, olderThan.String())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PendingEmail
	for rows.Next() {
		var uid int64
		var email, name string
		var n Notification
		if err := rows.Scan(&uid, &email, &name, &n.ID, &n.Kind, &n.WordTerm, &n.Suggestion, &n.Detail, &n.WordID); err != nil {
			return nil, err
		}
		if len(out) == 0 || out[len(out)-1].UserID != uid {
			out = append(out, PendingEmail{UserID: uid, Email: email, Name: name})
		}
		out[len(out)-1].Items = append(out[len(out)-1].Items, n)
	}
	return out, rows.Err()
}

func (s *Store) MarkEmailed(ctx context.Context, ids []int64) error {
	_, err := s.DB.Exec(ctx, `UPDATE notifications SET emailed_at=now() WHERE id = ANY($1)`, ids)
	return err
}
