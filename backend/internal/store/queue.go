package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// QueueInput is one prepared word for the publishing queue.
type QueueInput struct {
	Term        string   `json:"term"`
	Kind        string   `json:"kind"`
	Context     string   `json:"context"`
	Suggestions []string `json:"suggestions"`
	// Earlier discussions elsewhere, stored as the word's "link" notes.
	Links []QueueLink `json:"links,omitempty"`
}

// QueueLink is one earlier discussion: where, a title, and what was concluded.
type QueueLink struct {
	URL     string `json:"url"`
	Title   string `json:"title"`
	Summary string `json:"summary"`
}

type QueuedWord struct {
	ID          int64    `json:"id"`
	Term        string   `json:"term"`
	Kind        string   `json:"kind"`
	Context     string   `json:"context"`
	Suggestions []string `json:"suggestions"`
	Pos         int64    `json:"pos"`
}

// QueueWord adds a word at the end of the queue. It stays hidden until
// published; its suggestions count as the site's own (official) ones.
func (s *Store) QueueWord(ctx context.Context, in QueueInput) (int64, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	// Same word typed differently (half-space, Arabic letters…) counts as taken.
	var taken bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM words WHERE fa_norm(term) = fa_norm($1))`, in.Term).Scan(&taken); err != nil {
		return 0, err
	}
	if taken {
		return 0, ErrDuplicate
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO words (term, context, kind, hidden_at, queued_pos)
		VALUES ($1, $2, $3, now(), (SELECT COALESCE(max(queued_pos), 0) + 1 FROM words))
		RETURNING id`, in.Term, in.Context, in.Kind).Scan(&id)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	if err != nil {
		return 0, err
	}
	for _, a := range in.Suggestions {
		if _, err := tx.Exec(ctx, `INSERT INTO suggestions (word_id, text, is_official) VALUES ($1, $2, true) ON CONFLICT DO NOTHING`, id, a); err != nil {
			return 0, err
		}
	}
	for _, l := range in.Links {
		if _, err := tx.Exec(ctx, `INSERT INTO word_notes (word_id, kind, body, source, url) VALUES ($1, 'link', $2, $3, $4)`, id, l.Summary, l.Title, l.URL); err != nil {
			return 0, err
		}
	}
	return id, tx.Commit(ctx)
}

func (s *Store) ListQueue(ctx context.Context) ([]QueuedWord, error) {
	rows, err := s.DB.Query(ctx, `SELECT w.id, w.term, w.kind, w.context, w.queued_pos,
		COALESCE((SELECT array_agg(text ORDER BY id) FROM suggestions WHERE word_id = w.id), '{}')
		FROM words w WHERE w.queued_pos IS NOT NULL ORDER BY w.queued_pos`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []QueuedWord{}
	for rows.Next() {
		var q QueuedWord
		if err := rows.Scan(&q.ID, &q.Term, &q.Kind, &q.Context, &q.Pos, &q.Suggestions); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

// PublishNext makes the first queued word public. ok is false when the queue is empty.
func (s *Store) PublishNext(ctx context.Context) (id int64, ok bool, err error) {
	err = s.DB.QueryRow(ctx, `UPDATE words SET hidden_at = NULL, queued_pos = NULL, created_at = now()
		WHERE id = (SELECT id FROM words WHERE queued_pos IS NOT NULL ORDER BY queued_pos LIMIT 1 FOR UPDATE SKIP LOCKED)
		RETURNING id`).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	return id, err == nil, err
}

func (s *Store) PublishQueued(ctx context.Context, id int64) error {
	tag, err := s.DB.Exec(ctx, `UPDATE words SET hidden_at = NULL, queued_pos = NULL, created_at = now() WHERE id = $1 AND queued_pos IS NOT NULL`, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// MoveQueuedToFront puts a queued word next in line.
func (s *Store) MoveQueuedToFront(ctx context.Context, id int64) error {
	tag, err := s.DB.Exec(ctx, `UPDATE words SET queued_pos = (SELECT min(queued_pos) - 1 FROM words WHERE queued_pos IS NOT NULL)
		WHERE id = $1 AND queued_pos IS NOT NULL`, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) RemoveQueued(ctx context.Context, id int64) error {
	tag, err := s.DB.Exec(ctx, `DELETE FROM words WHERE id = $1 AND queued_pos IS NOT NULL`, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// ---- settings ----

func (s *Store) Setting(ctx context.Context, key string) (string, bool, error) {
	var v string
	err := s.DB.QueryRow(ctx, `SELECT value FROM settings WHERE key = $1`, key).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	return v, err == nil, err
}

func (s *Store) SetSetting(ctx context.Context, key, value string) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, key, value)
	return err
}

func (s *Store) SettingTime(ctx context.Context, key string) (time.Time, error) {
	v, ok, err := s.Setting(ctx, key)
	if err != nil || !ok {
		return time.Time{}, err
	}
	t, _ := time.Parse(time.RFC3339Nano, v)
	return t, nil
}
