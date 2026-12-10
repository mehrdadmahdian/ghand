package store

import (
	"context"
	"encoding/json"
	"time"
)

type Author struct {
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	AvatarURL   string `json:"avatarUrl"`
}

type Suggestion struct {
	ID         int64      `json:"id"`
	WordID     int64      `json:"wordId"`
	SenseID    int64      `json:"senseId"`
	Text       string     `json:"text"`
	Note       string     `json:"note"`
	Example    string     `json:"example"` // the suggestion used in a full sentence
	IsOfficial bool       `json:"isOfficial"`
	Adult      bool       `json:"adult,omitempty"` // shown only to people who said they are 18+
	WordAdult  bool       `json:"-"`
	Author     *Author    `json:"author"`
	Score      int        `json:"score"`
	Up         int        `json:"up"`
	Down       int        `json:"down"`
	MyVote     int        `json:"myVote"`
	CreatedAt  time.Time  `json:"createdAt"`
	EditedAt   *time.Time `json:"editedAt"`
	// Set only in profile listings.
	WordTerm string `json:"wordTerm,omitempty"`
}

// TopAlt is the currently leading alternative shown on feed cards.
type TopAlt struct {
	Text  string `json:"text"`
	Score int    `json:"score"`
}

type Word struct {
	ID              int64        `json:"id"`
	Term            string       `json:"term"`
	TermEn          string       `json:"termEn"`
	Context         string       `json:"context"`
	Author          *Author      `json:"author"`
	CreatedAt       time.Time    `json:"createdAt"`
	SuggestionCount int          `json:"suggestionCount"`
	VoteCount       int          `json:"voteCount"`
	Top             *TopAlt      `json:"top"`
	Suggestions     []Suggestion `json:"suggestions,omitempty"`
	Hidden          bool         `json:"hidden,omitempty"`
	Kind            string       `json:"kind"`
	NoNeed          bool         `json:"noNeed"`      // «نیازی به جایگزین نیست» leads
	NoNeedVotes     int          `json:"noNeedVotes"` // votes for that standing option
	NoNeedMine      bool         `json:"noNeedMine"`  // filled on the word page
	RecentVotes     int          `json:"recentVotes"` // votes in the last 7 days
	Tops            []TopAlt     `json:"tops"`        // up to three leading alternatives (main sense)
	// One entry per sense with its leader; lists only (the word page has Senses).
	SenseTops []SenseTop `json:"senseTops"`
	Senses    []Sense    `json:"senses,omitempty"` // filled on the word page
	CardColor       string       `json:"cardColor"`   // share-card look picked by the owner
	CardPattern     string       `json:"cardPattern"`
	CardImage       *int64       `json:"cardImage"` // library picture, overrides colour and pattern
	Categories      []Category   `json:"categories"`
	EditedAt        *time.Time   `json:"editedAt"`
	// Filled only on the word page.
	Followers    int    `json:"followers"`
	Following    bool   `json:"following"`
	CommentCount int    `json:"commentCount"`
	Notes        []Note `json:"notes,omitempty"`
	Adult        bool   `json:"adult,omitempty"`       // 18+: shown only to people who said they are 18 or older
	AdultHidden  int    `json:"adultHidden,omitempty"` // 18+ suggestions left out for this viewer
}

func author(username, name, avatar *string) *Author {
	if username == nil {
		return nil
	}
	return &Author{Username: *username, DisplayName: deref(name), AvatarURL: deref(avatar)}
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

type ListOpts struct {
	Sort      string // "top" | "new" | "open"
	Query     string
	Limit     int
	Offset    int
	CreatedBy int64
	// Include 18+ words (the viewer said they are 18 or older, or is staff).
	ShowAdult bool
	// Admin views include hidden words.
	IncludeHidden bool
	Kind          string // "" | "find" | "coin"
	// "" | "empty" (no suggestions yet, and a replacement is wanted) | "noneed"
	Filter   string
	Category string // category slug, "" for all
}

const wordSelect = `
SELECT w.id, w.term, w.term_en, w.context, w.created_at, w.hidden_at IS NOT NULL, w.kind, w.card_color, w.card_pattern, w.card_image_id, w.edited_at, nn.n > 0 AND nn.n > COALESCE(top.score, 0), nn.n,
       u.username, u.display_name, u.avatar_url,
       (SELECT count(*) FROM suggestions s WHERE s.word_id = w.id) AS sugg_count,
       (SELECT count(*) FROM votes v JOIN suggestions s ON s.id = v.suggestion_id WHERE s.word_id = w.id) AS vote_count,
       top.text, top.score,
       (SELECT count(*) FROM votes v JOIN suggestions s ON s.id = v.suggestion_id WHERE s.word_id = w.id AND v.created_at > now() - interval '7 days') AS recent_votes,
       (SELECT COALESCE(json_agg(json_build_object('text', t.text, 'score', t.score)), '[]'::json) FROM (
            SELECT s.text, COALESCE(SUM(v.value), 0)::int AS score
            FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id
            WHERE s.sense_id = ms.id GROUP BY s.id
            ORDER BY score DESC, s.is_official DESC, s.created_at ASC LIMIT 3) t) AS tops,
       (SELECT json_agg(json_build_object('id', ws.id, 'label', ws.label, 'text', st.text,
                'noNeed', snn.n > 0 AND snn.n > COALESCE(st.score, 0)) ORDER BY ws.position, ws.id)
            FROM word_senses ws
            LEFT JOIN LATERAL (` + senseLeader + `) st ON TRUE
            LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM no_need_votes x WHERE x.sense_id = ws.id) snn ON TRUE
            WHERE ws.word_id = w.id) AS sense_tops,
       (SELECT COALESCE(json_agg(json_build_object('id', c.id, 'slug', c.slug, 'name', c.name) ORDER BY c.position, c.id), '[]'::json)
            FROM word_categories wc JOIN categories c ON c.id = wc.category_id WHERE wc.word_id = w.id) AS cats
FROM words w
LEFT JOIN users u ON u.id = w.created_by
` + mainSenseJoins

// senseLeader is the leading suggestion of sense ws.
const senseLeader = `
    SELECT s.id, s.text, COALESCE(SUM(v.value), 0)::int AS score
    FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id
    WHERE s.sense_id = ws.id
    GROUP BY s.id
    ORDER BY score DESC, s.is_official DESC, s.created_at ASC
    LIMIT 1`

// mainSenseJoins adds, for word w, its main sense (ms), that sense's leader
// (top) and its «نیازی به جایگزین نیست» votes (nn).
const mainSenseJoins = `
LEFT JOIN LATERAL (SELECT id FROM word_senses WHERE word_id = w.id ORDER BY position, id LIMIT 1) ms ON TRUE
LEFT JOIN LATERAL (
    SELECT s.id, s.text, COALESCE(SUM(v.value), 0)::int AS score
    FROM suggestions s LEFT JOIN votes v ON v.suggestion_id = s.id
    WHERE s.sense_id = ms.id
    GROUP BY s.id
    ORDER BY score DESC, s.is_official DESC, s.created_at ASC
    LIMIT 1) top ON TRUE
LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM no_need_votes x WHERE x.sense_id = ms.id) nn ON TRUE
`

// noNeedLeads is true when «نیازی به جایگزین نیست» has votes and no suggestion
// ties or beats it. Needs the top and nn joins of wordSelect.
const noNeedLeads = `(nn.n > 0 AND nn.n > COALESCE(top.score, 0))`

func (s *Store) ListWords(ctx context.Context, o ListOpts) ([]Word, error) {
	order := "w.created_at DESC"
	switch o.Sort {
	case "top":
		order = "vote_count DESC, w.created_at DESC"
	case "hot":
		// Most voted on lately, then overall.
		order = "recent_votes DESC, vote_count DESC, w.created_at DESC"
	case "open":
		// Referendums that still need voices: few votes first.
		order = "vote_count ASC, w.created_at DESC"
	}
	q := wordSelect + `
WHERE ($1 = '' OR w.term ILIKE '%' || $1 || '%' OR EXISTS (SELECT 1 FROM suggestions s WHERE s.word_id = w.id AND s.text ILIKE '%' || $1 || '%'))
  AND ($2 = 0 OR w.created_by = $2)
  AND ($5 OR w.hidden_at IS NULL)
  AND w.queued_pos IS NULL` + adultFilter(o.ShowAdult) + `
  AND ($6 = '' OR w.kind = $6)
  AND ($7 <> 'empty' OR (NOT EXISTS (SELECT 1 FROM no_need_votes x WHERE x.word_id = w.id) AND NOT EXISTS (SELECT 1 FROM suggestions s WHERE s.word_id = w.id)))
  AND ($7 <> 'noneed' OR ` + noNeedLeads + `)
  AND ($8 = '' OR EXISTS (SELECT 1 FROM word_categories wc JOIN categories c ON c.id = wc.category_id WHERE wc.word_id = w.id AND c.slug = $8))
ORDER BY ` + order + ` LIMIT $3 OFFSET $4`
	rows, err := s.DB.Query(ctx, q, o.Query, o.CreatedBy, o.Limit, o.Offset, o.IncludeHidden, o.Kind, o.Filter, o.Category)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Word{}
	for rows.Next() {
		var w Word
		var un, dn, av, topText *string
		var topScore *int
		var tops, senseTops, cats []byte
		if err := rows.Scan(&w.ID, &w.Term, &w.TermEn, &w.Context, &w.CreatedAt, &w.Hidden, &w.Kind, &w.CardColor, &w.CardPattern, &w.CardImage, &w.EditedAt, &w.NoNeed, &w.NoNeedVotes, &un, &dn, &av, &w.SuggestionCount, &w.VoteCount, &topText, &topScore, &w.RecentVotes, &tops, &senseTops, &cats); err != nil {
			return nil, err
		}
		json.Unmarshal(tops, &w.Tops)
		w.SenseTops = senseTopsOf(senseTops)
		json.Unmarshal(cats, &w.Categories)
		w.Author = author(un, dn, av)
		if topText != nil {
			w.Top = &TopAlt{Text: *topText, Score: *topScore}
		}
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if !o.ShowAdult {
		return out, s.StripAdultTops(ctx, out)
	}
	return out, nil
}

// GetWord returns a word with its suggestions. Hidden words are returned only
// when includeHidden is set (admins).
func (s *Store) GetWord(ctx context.Context, id, viewerID int64, includeHidden bool) (*Word, error) {
	var w Word
	var un, dn, av, topText *string
	var topScore *int
	var tops, senseTops, cats []byte
	err := s.DB.QueryRow(ctx, wordSelect+` WHERE w.id = $1`, id).Scan(&w.ID, &w.Term, &w.TermEn, &w.Context, &w.CreatedAt, &w.Hidden, &w.Kind, &w.CardColor, &w.CardPattern, &w.CardImage, &w.EditedAt, &w.NoNeed, &w.NoNeedVotes, &un, &dn, &av, &w.SuggestionCount, &w.VoteCount, &topText, &topScore, &w.RecentVotes, &tops, &senseTops, &cats)
	if err != nil {
		return nil, notFound(err)
	}
	if w.Hidden && !includeHidden {
		return nil, ErrNotFound
	}
	json.Unmarshal(tops, &w.Tops)
	w.SenseTops = senseTopsOf(senseTops)
	json.Unmarshal(cats, &w.Categories)
	w.Author = author(un, dn, av)
	if topText != nil {
		w.Top = &TopAlt{Text: *topText, Score: *topScore}
	}
	if err := s.DB.QueryRow(ctx, `SELECT adult FROM words WHERE id=$1`, id).Scan(&w.Adult); err != nil {
		return nil, err
	}
	if w.Senses, err = s.senses(ctx, &w, viewerID); err != nil {
		return nil, err
	}
	if len(w.Senses) > 0 {
		w.NoNeedMine = w.Senses[0].NoNeedMine
	}
	w.Suggestions, err = s.suggestions(ctx, `s.word_id = $1`, id, viewerID)
	return &w, err
}

func (s *Store) suggestions(ctx context.Context, where string, arg, viewerID int64) ([]Suggestion, error) {
	rows, err := s.DB.Query(ctx, `
SELECT s.id, s.word_id, s.sense_id, w.term, s.text, s.note, s.example, s.is_official, s.adult, w.adult, s.created_at, s.edited_at,
       u.username, u.display_name, u.avatar_url,
       COALESCE(SUM(v.value), 0)::int,
       COUNT(v.*) FILTER (WHERE v.value = 1)::int,
       COUNT(v.*) FILTER (WHERE v.value = -1)::int,
       COALESCE((SELECT value FROM votes mv WHERE mv.suggestion_id = s.id AND mv.user_id = $2), 0)::int
FROM suggestions s
JOIN words w ON w.id = s.word_id
LEFT JOIN users u ON u.id = s.created_by
LEFT JOIN votes v ON v.suggestion_id = s.id
WHERE `+where+`
GROUP BY s.id, w.term, w.adult, u.id
ORDER BY 16 DESC, s.is_official DESC, s.created_at ASC
LIMIT 200`, arg, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Suggestion{}
	for rows.Next() {
		var sg Suggestion
		var un, dn, av *string
		if err := rows.Scan(&sg.ID, &sg.WordID, &sg.SenseID, &sg.WordTerm, &sg.Text, &sg.Note, &sg.Example, &sg.IsOfficial, &sg.Adult, &sg.WordAdult, &sg.CreatedAt, &sg.EditedAt, &un, &dn, &av, &sg.Score, &sg.Up, &sg.Down, &sg.MyVote); err != nil {
			return nil, err
		}
		sg.Author = author(un, dn, av)
		out = append(out, sg)
	}
	return out, rows.Err()
}

func (s *Store) SuggestionsByUser(ctx context.Context, userID, viewerID int64) ([]Suggestion, error) {
	return s.suggestions(ctx, `s.created_by = $1 AND w.hidden_at IS NULL`, userID, viewerID)
}

// CreateWord opens a referendum, optionally with the author's first alternatives.
func (s *Store) CreateWord(ctx context.Context, userID int64, term, context, kind, cardColor, cardPattern string, alts []string) (int64, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO words (term, context, created_by, kind, card_color, card_pattern) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		term, context, userID, kind, cardColor, cardPattern).Scan(&id)
	if isUnique(err) {
		var existing int64
		s.DB.QueryRow(ctx, `SELECT id FROM words WHERE lower(term)=lower($1)`, term).Scan(&existing)
		return existing, ErrDuplicate
	}
	if err != nil {
		return 0, err
	}
	for _, a := range alts {
		if _, err := tx.Exec(ctx, `INSERT INTO suggestions (word_id, text, created_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, id, a, userID); err != nil {
			return 0, err
		}
	}
	// The author follows their own word.
	if _, err := tx.Exec(ctx, `INSERT INTO word_follows (user_id, word_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, userID, id); err != nil {
		return 0, err
	}
	return id, tx.Commit(ctx)
}

// CreateSuggestion adds a suggestion to one sense of a word; senseID 0 means
// the main sense.
func (s *Store) CreateSuggestion(ctx context.Context, userID, wordID, senseID int64, text, note, example string) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `INSERT INTO suggestions (word_id, sense_id, text, note, example, created_by)
		SELECT $1, ws.id, $2, $3, $5, $4 FROM word_senses ws JOIN words w ON w.id = ws.word_id
		WHERE ws.word_id = $1 AND w.hidden_at IS NULL AND ($6 = 0 OR ws.id = $6)
		ORDER BY ws.position, ws.id LIMIT 1
		RETURNING id`, wordID, text, note, userID, example, senseID).Scan(&id)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	return id, notFound(err)
}

// Vote sets the viewer's vote on a suggestion: 1, -1, or 0 to clear it.
func (s *Store) Vote(ctx context.Context, userID, suggestionID int64, value int) error {
	var exists bool
	if err := s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM suggestions s JOIN words w ON w.id=s.word_id WHERE s.id=$1 AND w.hidden_at IS NULL)`, suggestionID).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrNotFound
	}
	if value == 0 {
		_, err := s.DB.Exec(ctx, `DELETE FROM votes WHERE suggestion_id=$1 AND user_id=$2`, suggestionID, userID)
		return err
	}
	_, err := s.DB.Exec(ctx, `INSERT INTO votes (suggestion_id, user_id, value) VALUES ($1,$2,$3)
		ON CONFLICT (suggestion_id, user_id) DO UPDATE SET value=EXCLUDED.value, created_at=now()`, suggestionID, userID, value)
	return err
}

type Stats struct {
	Words       int `json:"words"`
	Suggestions int `json:"suggestions"`
	Votes       int `json:"votes"`
	People      int `json:"people"`
}

func (s *Store) Stats(ctx context.Context) (Stats, error) {
	var st Stats
	err := s.DB.QueryRow(ctx, `SELECT (SELECT count(*) FROM words WHERE hidden_at IS NULL), (SELECT count(*) FROM suggestions), (SELECT count(*) FROM votes), (SELECT count(*) FROM users)`).
		Scan(&st.Words, &st.Suggestions, &st.Votes, &st.People)
	return st, err
}

// FilterCounts gives the home chips their numbers.
type FilterCounts struct {
	Empty  int `json:"empty"`
	NoNeed int `json:"noNeed"`
}

func (s *Store) FilterCounts(ctx context.Context, showAdult bool) (FilterCounts, error) {
	var c FilterCounts
	err := s.DB.QueryRow(ctx, `SELECT
		count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM no_need_votes x WHERE x.word_id = w.id) AND NOT EXISTS (SELECT 1 FROM suggestions s WHERE s.word_id = w.id)),
		count(*) FILTER (WHERE `+noNeedLeads+`)
		FROM words w `+mainSenseJoins+`
		WHERE w.hidden_at IS NULL AND w.queued_pos IS NULL`+adultFilter(showAdult)).Scan(&c.Empty, &c.NoNeed)
	return c, err
}

// VoteNoNeed adds or takes back one person's vote for «نیازی به جایگزین نیست»
// in one sense of a word (senseID 0: the main sense) and returns that sense's
// new count and status.
func (s *Store) VoteNoNeed(ctx context.Context, wordID, senseID, userID int64, on bool) (votes int, leads bool, err error) {
	err = s.DB.QueryRow(ctx, `SELECT ws.id FROM word_senses ws JOIN words w ON w.id = ws.word_id
		WHERE ws.word_id=$1 AND w.hidden_at IS NULL AND w.queued_pos IS NULL AND ($2 = 0 OR ws.id = $2)
		ORDER BY ws.position, ws.id LIMIT 1`, wordID, senseID).Scan(&senseID)
	if err != nil {
		return 0, false, notFound(err)
	}
	if on {
		_, err = s.DB.Exec(ctx, `INSERT INTO no_need_votes (word_id, sense_id, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, wordID, senseID, userID)
	} else {
		_, err = s.DB.Exec(ctx, `DELETE FROM no_need_votes WHERE sense_id=$1 AND user_id=$2`, senseID, userID)
	}
	if err != nil {
		return 0, false, err
	}
	err = s.DB.QueryRow(ctx, `SELECT nn.n, nn.n > 0 AND nn.n > COALESCE(st.score, 0) FROM word_senses ws
		LEFT JOIN LATERAL (`+senseLeader+`) st ON TRUE
		LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM no_need_votes x WHERE x.sense_id = ws.id) nn ON TRUE
		WHERE ws.id=$1`, senseID).Scan(&votes, &leads)
	return votes, leads, err
}

// SetTermEn sets the English form of a word. Callers check ownership first.
func (s *Store) SetTermEn(ctx context.Context, id int64, en string) error {
	_, err := s.DB.Exec(ctx, `UPDATE words SET term_en=$2 WHERE id=$1`, id, en)
	return err
}

// OwnerEditWord lets the author change their word. The term and kind can only
// change while nobody has voted; the sentence can change any time.
func (s *Store) OwnerEditWord(ctx context.Context, id, userID int64, term, context, kind string) error {
	var owner *int64
	var votes int
	var curTerm, curKind string
	err := s.DB.QueryRow(ctx, `SELECT w.created_by, w.term, w.kind,
		(SELECT count(*) FROM votes v JOIN suggestions sg ON sg.id=v.suggestion_id WHERE sg.word_id=w.id)::int
		FROM words w WHERE w.id=$1 AND w.hidden_at IS NULL`, id).Scan(&owner, &curTerm, &curKind, &votes)
	if err != nil {
		return notFound(err)
	}
	if owner == nil || *owner != userID {
		return ErrForbidden
	}
	if votes > 0 && (term != curTerm || kind != curKind) {
		return ErrLocked
	}
	_, err = s.DB.Exec(ctx, `UPDATE words SET term=$2, context=$3, kind=$4, edited_at=now() WHERE id=$1`, id, term, context, kind)
	if isUnique(err) {
		return ErrDuplicate
	}
	return err
}

// OwnerEditSuggestion lets the author change their suggestion: the note any
// time, the text only while it has no votes.
func (s *Store) OwnerEditSuggestion(ctx context.Context, id, userID int64, text, note, example string) (wordID int64, err error) {
	var owner *int64
	var votes int
	var curText string
	err = s.DB.QueryRow(ctx, `SELECT s.word_id, s.created_by, s.text,
		(SELECT count(*) FROM votes v WHERE v.suggestion_id=s.id)::int
		FROM suggestions s JOIN words w ON w.id=s.word_id WHERE s.id=$1 AND w.hidden_at IS NULL`, id).Scan(&wordID, &owner, &curText, &votes)
	if err != nil {
		return 0, notFound(err)
	}
	if owner == nil || *owner != userID {
		return 0, ErrForbidden
	}
	if votes > 0 && text != curText {
		return 0, ErrLocked
	}
	_, err = s.DB.Exec(ctx, `UPDATE suggestions SET text=$2, note=$3, example=$4, edited_at=now() WHERE id=$1`, id, text, note, example)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	return wordID, err
}

// VoteTotals: votes a person cast, and up-votes their suggestions received.
func (s *Store) VoteTotals(ctx context.Context, userID int64) (given, received int, err error) {
	err = s.DB.QueryRow(ctx, `SELECT (SELECT count(*) FROM votes WHERE user_id=$1)::int,
		(SELECT count(*) FROM votes v JOIN suggestions sg ON sg.id=v.suggestion_id WHERE sg.created_by=$1 AND v.value=1)::int`, userID).Scan(&given, &received)
	return
}
