package store

import "context"

// adultFilter is appended to word queries for viewers who have not said they
// are 18 or older.
func adultFilter(show bool) string {
	if show {
		return ""
	}
	return " AND NOT w.adult"
}

// SetWordAdult marks a word 18+ (or takes the mark off).
func (s *Store) SetWordAdult(ctx context.Context, id int64, on bool) error {
	tag, err := s.DB.Exec(ctx, `UPDATE words SET adult=$2 WHERE id=$1`, id, on)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// SetSuggestionAdult marks one suggestion 18+ and returns its word.
func (s *Store) SetSuggestionAdult(ctx context.Context, id int64, on bool) (wordID int64, err error) {
	err = s.DB.QueryRow(ctx, `UPDATE suggestions SET adult=$2 WHERE id=$1 RETURNING word_id`, id, on).Scan(&wordID)
	return wordID, notFound(err)
}

// SetAdultOK stores a signed-in person's own statement that they are 18+.
func (s *Store) SetAdultOK(ctx context.Context, userID int64, on bool) error {
	_, err := s.DB.Exec(ctx, `UPDATE users SET adult_ok=$2 WHERE id=$1`, userID, on)
	return err
}

// StripAdultTops removes 18+ suggestions from the leading alternatives shown
// on tiles, cards and link previews, for viewers who have not confirmed.
func (s *Store) StripAdultTops(ctx context.Context, words []Word) error {
	ids := make([]int64, 0, len(words))
	for _, w := range words {
		if len(w.Tops) > 0 || w.Top != nil {
			ids = append(ids, w.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := s.DB.Query(ctx, `SELECT word_id, text FROM suggestions WHERE adult AND word_id = ANY($1)`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	flagged := map[int64]map[string]bool{}
	for rows.Next() {
		var id int64
		var text string
		if err := rows.Scan(&id, &text); err != nil {
			return err
		}
		if flagged[id] == nil {
			flagged[id] = map[string]bool{}
		}
		flagged[id][text] = true
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range words {
		f := flagged[words[i].ID]
		if f == nil {
			continue
		}
		tops := []TopAlt{}
		for _, t := range words[i].Tops {
			if !f[t.Text] {
				tops = append(tops, t)
			}
		}
		words[i].Tops = tops
		if words[i].Top != nil && f[words[i].Top.Text] {
			words[i].Top = nil
			if len(tops) > 0 {
				words[i].Top = &tops[0]
			}
		}
	}
	return nil
}
