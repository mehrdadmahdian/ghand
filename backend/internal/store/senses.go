package store

import (
	"context"
	"encoding/json"
)

// Sense is one meaning of a word (obsession: «کار و جزئیات», «عشق و شیفتگی»).
// Suggestions, their votes and «نیازی به جایگزین نیست» belong to a sense.
// The first sense is the word's main sense; its sentence is words.context.
type Sense struct {
	ID          int64  `json:"id"`
	Label       string `json:"label"`
	Context     string `json:"context"`
	Main        bool   `json:"main"`
	NoNeed      bool   `json:"noNeed"`      // «نیازی به جایگزین نیست» leads in this sense
	NoNeedVotes int    `json:"noNeedVotes"` // votes for that option in this sense
	NoNeedMine  bool   `json:"noNeedMine"`
}

// SenseTop is a sense with its leading alternative, for home tiles.
type SenseTop struct {
	ID     int64  `json:"id"`
	Label  string `json:"label"`
	Text   string `json:"text"`
	NoNeed bool   `json:"noNeed"`
}

func senseTopsOf(raw []byte) []SenseTop {
	out := []SenseTop{}
	if len(raw) > 0 {
		var xs []struct {
			ID     int64   `json:"id"`
			Label  string  `json:"label"`
			Text   *string `json:"text"`
			NoNeed bool    `json:"noNeed"`
		}
		json.Unmarshal(raw, &xs)
		for _, x := range xs {
			out = append(out, SenseTop{ID: x.ID, Label: x.Label, Text: deref(x.Text), NoNeed: x.NoNeed})
		}
	}
	return out
}

func (s *Store) senses(ctx context.Context, w *Word, viewerID int64) ([]Sense, error) {
	rows, err := s.DB.Query(ctx, `SELECT ws.id, ws.label, ws.context, nn.n, nn.n > 0 AND nn.n > COALESCE(st.score, 0),
		EXISTS (SELECT 1 FROM no_need_votes x WHERE x.sense_id = ws.id AND x.user_id = $2)
		FROM word_senses ws
		LEFT JOIN LATERAL (`+senseLeader+`) st ON TRUE
		LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM no_need_votes x WHERE x.sense_id = ws.id) nn ON TRUE
		WHERE ws.word_id = $1 ORDER BY ws.position, ws.id`, w.ID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Sense{}
	for rows.Next() {
		var x Sense
		if err := rows.Scan(&x.ID, &x.Label, &x.Context, &x.NoNeedVotes, &x.NoNeed, &x.NoNeedMine); err != nil {
			return nil, err
		}
		if len(out) == 0 {
			x.Main = true
			x.Context = w.Context
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

// SenseWord returns the word a sense belongs to, its author, and whether the
// sense is the word's main one.
func (s *Store) SenseWord(ctx context.Context, senseID int64) (wordID int64, owner *int64, main bool, err error) {
	err = s.DB.QueryRow(ctx, `SELECT ws.word_id, w.created_by,
		ws.id = (SELECT id FROM word_senses m WHERE m.word_id = ws.word_id ORDER BY position, id LIMIT 1)
		FROM word_senses ws JOIN words w ON w.id = ws.word_id WHERE ws.id = $1 AND w.hidden_at IS NULL`, senseID).Scan(&wordID, &owner, &main)
	return wordID, owner, main, notFound(err)
}

// AddSense adds a sense at the end of a word's list. mainLabel, when given,
// names the main sense too (a word with one sense usually has no label yet).
func (s *Store) AddSense(ctx context.Context, wordID, userID int64, label, context, mainLabel string) (int64, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	if mainLabel != "" {
		_, err := tx.Exec(ctx, `UPDATE word_senses SET label=$2 WHERE id = (SELECT id FROM word_senses WHERE word_id=$1 ORDER BY position, id LIMIT 1)`, wordID, mainLabel)
		if isUnique(err) {
			return 0, ErrDuplicate
		}
		if err != nil {
			return 0, err
		}
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO word_senses (word_id, label, context, position, created_by)
		SELECT $1, $2, $3, COALESCE(MAX(position), 0) + 1, $4 FROM word_senses WHERE word_id = $1 RETURNING id`,
		wordID, label, context, userID).Scan(&id)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	if err != nil {
		return 0, err
	}
	return id, tx.Commit(ctx)
}

// EditSense changes a sense's label and sentence. The main sense's sentence
// is the word's own sentence, edited with the word.
func (s *Store) EditSense(ctx context.Context, senseID int64, label, context string) error {
	_, err := s.DB.Exec(ctx, `UPDATE word_senses SET label=$2, context=$3 WHERE id=$1`, senseID, label, context)
	if isUnique(err) {
		return ErrDuplicate
	}
	return err
}

// DeleteSense removes a sense that is not the main one, with its suggestions.
// Unless force is set (staff), a sense whose suggestions have votes stays.
func (s *Store) DeleteSense(ctx context.Context, senseID int64, force bool) error {
	if !force {
		var votes int
		if err := s.DB.QueryRow(ctx, `SELECT (SELECT count(*) FROM votes v JOIN suggestions sg ON sg.id = v.suggestion_id WHERE sg.sense_id = $1)
			+ (SELECT count(*) FROM no_need_votes WHERE sense_id = $1)`, senseID).Scan(&votes); err != nil {
			return err
		}
		if votes > 0 {
			return ErrLocked
		}
	}
	_, err := s.DB.Exec(ctx, `DELETE FROM word_senses WHERE id=$1`, senseID)
	return err
}
