package store

import "context"

// NearWords returns words whose spelling is close to q (trigram similarity on the
// folded form), best first. Used for "did you mean" when a search has no results.
func (s *Store) NearWords(ctx context.Context, q string, limit int, showAdult bool) ([]WordHit, error) {
	sugAdult := ""
	if !showAdult {
		sugAdult = " AND NOT s.adult"
	}
	rows, err := s.DB.Query(ctx, `
SELECT w.id, w.term, false,
       COALESCE((SELECT s.text FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id
                 WHERE s.word_id = w.id`+sugAdult+` GROUP BY s.id
                 ORDER BY COALESCE(SUM(v.value), 0) DESC, s.is_official DESC, s.created_at ASC LIMIT 1), ''),
       (SELECT count(*) FROM suggestions s WHERE s.word_id = w.id)
FROM words w
WHERE w.hidden_at IS NULL AND w.queued_pos IS NULL AND fa_norm($1) <> ''
  AND similarity(fa_norm(w.term), fa_norm($1)) >= 0.2`+adultFilter(showAdult)+`
ORDER BY similarity(fa_norm(w.term), fa_norm($1)) DESC, w.id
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
