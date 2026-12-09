package store

import (
	"context"
	"time"
)

// WordHit is one line of the new-word form's "already here?" list.
type WordHit struct {
	ID              int64  `json:"id"`
	Term            string `json:"term"`
	Top             string `json:"top"` // leading suggestion, if any
	SuggestionCount int    `json:"suggestionCount"`
	Exact           bool   `json:"exact"` // same word once spelling differences are folded
}

// SimilarWords lists visible words whose folded term contains the folded
// query (or that start with it as typed), the exact match first.
// 18+ words, and 18+ leading suggestions, are left out unless showAdult.
func (s *Store) SimilarWords(ctx context.Context, q string, limit int, showAdult bool) ([]WordHit, error) {
	sugAdult := ""
	if !showAdult {
		sugAdult = " AND NOT s.adult"
	}
	rows, err := s.DB.Query(ctx, `
SELECT w.id, w.term, fa_norm(w.term) = fa_norm($1),
       COALESCE((SELECT s.text FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id
                 WHERE s.word_id = w.id`+sugAdult+` GROUP BY s.id
                 ORDER BY COALESCE(SUM(v.value), 0) DESC, s.is_official DESC, s.created_at ASC LIMIT 1), ''),
       (SELECT count(*) FROM suggestions s WHERE s.word_id = w.id)
FROM words w
WHERE w.hidden_at IS NULL AND w.queued_pos IS NULL AND fa_norm($1) <> ''
  AND (fa_norm(w.term) LIKE '%' || fa_norm($1) || '%' OR w.term ILIKE $1 || '%')`+adultFilter(showAdult)+`
ORDER BY fa_norm(w.term) = fa_norm($1) DESC, fa_norm(w.term) LIKE fa_norm($1) || '%' DESC, length(w.term), w.id
LIMIT $2`, q, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []WordHit{}
	for rows.Next() {
		var h WordHit
		if err := rows.Scan(&h.ID, &h.Term, &h.Exact, &h.Top, &h.SuggestionCount); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

// SameWord returns the word already on the site (visible, hidden or queued)
// that a new term duplicates once spelling differences are folded, or 0.
func (s *Store) SameWord(ctx context.Context, term string) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `SELECT id FROM words WHERE fa_norm(term) = fa_norm($1)
		ORDER BY hidden_at IS NULL DESC, id LIMIT 1`, term).Scan(&id)
	if err != nil && notFound(err) == ErrNotFound {
		return 0, nil
	}
	return id, err
}

type DupeInput struct {
	WordID      int64
	UserID      int64
	Term        string
	Context     string
	Kind        string
	CardColor   string
	CardPattern string
	Suggestions []string
}

// CreateDupe keeps a duplicate submission for staff. Sending the same term
// again while it waits does not add a second entry.
func (s *Store) CreateDupe(ctx context.Context, in DupeInput) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `SELECT id FROM word_dupes WHERE status='pending' AND user_id=$1 AND fa_norm(term)=fa_norm($2)`, in.UserID, in.Term).Scan(&id)
	if err == nil {
		return id, nil
	}
	if in.Suggestions == nil {
		in.Suggestions = []string{}
	}
	err = s.DB.QueryRow(ctx, `INSERT INTO word_dupes (word_id, user_id, term, context, kind, card_color, card_pattern, suggestions)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
		in.WordID, in.UserID, in.Term, in.Context, in.Kind, in.CardColor, in.CardPattern, in.Suggestions).Scan(&id)
	return id, err
}

type DupeWord struct {
	ID          int64    `json:"id"`
	Term        string   `json:"term"`
	Context     string   `json:"context"`
	Hidden      bool     `json:"hidden"`
	Queued      bool     `json:"queued"`
	Suggestions []string `json:"suggestions"`
}

type Dupe struct {
	ID          int64      `json:"id"`
	Term        string     `json:"term"`
	Context     string     `json:"context"`
	Suggestions []string   `json:"suggestions"`
	Author      *Author    `json:"author"`
	CreatedAt   time.Time  `json:"createdAt"`
	Status      string     `json:"status"`
	Reason      string     `json:"reason"`
	NewWordID   *int64     `json:"newWordId"`
	DecidedBy   *Author    `json:"decidedBy"`
	DecidedAt   *time.Time `json:"decidedAt"`
	Existing    DupeWord   `json:"existing"`
}

func (s *Store) ListDupes(ctx context.Context, status string, limit int) ([]Dupe, error) {
	rows, err := s.DB.Query(ctx, `
SELECT d.id, d.term, d.context, d.suggestions, d.created_at, d.status, d.reason, d.new_word_id, d.decided_at,
       u.username, u.display_name, u.avatar_url,
       a.username, a.display_name, a.avatar_url,
       w.id, w.term, w.context, w.hidden_at IS NOT NULL AND w.queued_pos IS NULL, w.queued_pos IS NOT NULL,
       ARRAY(SELECT s.text FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id WHERE s.word_id = w.id
             GROUP BY s.id ORDER BY COALESCE(SUM(v.value), 0) DESC, s.created_at LIMIT 8)
FROM word_dupes d
JOIN words w ON w.id = d.word_id
LEFT JOIN users u ON u.id = d.user_id
LEFT JOIN users a ON a.id = d.decided_by
WHERE d.status = $1 OR ($1 = 'done' AND d.status <> 'pending')
ORDER BY CASE WHEN d.status = 'pending' THEN d.created_at END ASC, d.decided_at DESC
LIMIT $2`, status, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Dupe{}
	for rows.Next() {
		var d Dupe
		var un, dn, av, an, ad, aa *string
		if err := rows.Scan(&d.ID, &d.Term, &d.Context, &d.Suggestions, &d.CreatedAt, &d.Status, &d.Reason, &d.NewWordID, &d.DecidedAt,
			&un, &dn, &av, &an, &ad, &aa,
			&d.Existing.ID, &d.Existing.Term, &d.Existing.Context, &d.Existing.Hidden, &d.Existing.Queued, &d.Existing.Suggestions); err != nil {
			return nil, err
		}
		d.Author = author(un, dn, av)
		d.DecidedBy = author(an, ad, aa)
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) PendingDupes(ctx context.Context) (int, error) {
	var n int
	err := s.DB.QueryRow(ctx, `SELECT count(*) FROM word_dupes WHERE status='pending'`).Scan(&n)
	return n, err
}

// DupeDecision is what a merge or add did, for the log and the submitter.
type DupeDecision struct {
	UserID int64  // submitter, 0 if the account is gone
	WordID int64  // the word the submitter now finds their suggestions on
	Term   string // the submitted term
	Added  int    // suggestions merged into the existing word
}

// MergeDupe folds a duplicate submission into the word it matched: its
// suggestions join that word (same-text ones are skipped) and the submitter
// follows it. Nothing is published as a new word.
func (s *Store) MergeDupe(ctx context.Context, id, adminID int64) (DupeDecision, error) {
	var d DupeDecision
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return d, err
	}
	defer tx.Rollback(ctx)
	var user *int64
	var alts []string
	err = tx.QueryRow(ctx, `UPDATE word_dupes SET status='merged', decided_by=$2, decided_at=now()
		WHERE id=$1 AND status='pending' RETURNING user_id, word_id, term, suggestions`, id, adminID).Scan(&user, &d.WordID, &d.Term, &alts)
	if err != nil {
		return d, notFound(err)
	}
	if user != nil {
		d.UserID = *user
		for _, a := range alts {
			tag, err := tx.Exec(ctx, `INSERT INTO suggestions (word_id, text, created_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, d.WordID, a, d.UserID)
			if err != nil {
				return d, err
			}
			d.Added += int(tag.RowsAffected())
		}
		if _, err := tx.Exec(ctx, `INSERT INTO word_follows (user_id, word_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, d.UserID, d.WordID); err != nil {
			return d, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return d, err
	}
	if d.UserID != 0 {
		s.notify(ctx, []int64{d.UserID}, "review", d.WordID, 0, 0, "merged")
	}
	return d, nil
}

// AddDupe publishes a duplicate submission as its own word anyway, under the
// submitter's name. term may differ from the submitted one (staff can make it
// distinct); reason is kept on the entry. ErrDuplicate if the term is taken.
func (s *Store) AddDupe(ctx context.Context, id, adminID int64, term, reason string) (DupeDecision, error) {
	var d DupeDecision
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return d, err
	}
	defer tx.Rollback(ctx)
	var user *int64
	var ctxText, kind, color, pattern string
	var alts []string
	err = tx.QueryRow(ctx, `SELECT user_id, term, context, kind, card_color, card_pattern, suggestions FROM word_dupes
		WHERE id=$1 AND status='pending' FOR UPDATE`, id).Scan(&user, &d.Term, &ctxText, &kind, &color, &pattern, &alts)
	if err != nil {
		return d, notFound(err)
	}
	if term == "" {
		term = d.Term
	}
	var uid int64
	if user != nil {
		uid = *user
	}
	var by any
	if uid != 0 {
		by = uid
	}
	if err := tx.QueryRow(ctx, `INSERT INTO words (term, context, created_by, kind, card_color, card_pattern) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		term, ctxText, by, kind, color, pattern).Scan(&d.WordID); err != nil {
		if isUnique(err) {
			return d, ErrDuplicate
		}
		return d, err
	}
	for _, a := range alts {
		if _, err := tx.Exec(ctx, `INSERT INTO suggestions (word_id, text, created_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, d.WordID, a, by); err != nil {
			return d, err
		}
	}
	if uid != 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO word_follows (user_id, word_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, uid, d.WordID); err != nil {
			return d, err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE word_dupes SET status='added', reason=$2, new_word_id=$3, decided_by=$4, decided_at=now() WHERE id=$1`,
		id, reason, d.WordID, adminID); err != nil {
		return d, err
	}
	if err := tx.Commit(ctx); err != nil {
		return d, err
	}
	d.UserID = uid
	d.Term = term
	if uid != 0 {
		s.notify(ctx, []int64{uid}, "review", d.WordID, 0, 0, "added")
	}
	return d, nil
}
