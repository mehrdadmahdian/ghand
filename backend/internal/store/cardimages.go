package store

import (
	"context"
	"time"
)

// CardImage is one picture in the share-card background library.
type CardImage struct {
	ID        int64     `json:"id"`
	Key       string    `json:"key"`
	Title     string    `json:"title"`
	Category  string    `json:"category"`
	Tags      []string  `json:"tags"`
	Width     int       `json:"width"`
	Height    int       `json:"height"`
	Tone      string    `json:"tone"`
	FocusX    float32   `json:"focusX"`
	FocusY    float32   `json:"focusY"`
	Veil      float32   `json:"veil"`
	Inset     float32   `json:"inset"`
	Sort      int       `json:"sort"`
	Hidden    bool      `json:"hidden"`
	CreatedAt time.Time `json:"createdAt"`
	Uses      int       `json:"uses"` // words that use it as their default card
}

const cardImageCols = `i.id, i.file_key, i.title, i.category, i.tags, i.width, i.height, i.tone, i.focus_x, i.focus_y, i.veil, i.inset, i.sort, i.hidden, i.created_at,
	(SELECT count(*) FROM words w WHERE w.card_image_id = i.id)::int`

func scanCardImage(row interface{ Scan(...any) error }) (CardImage, error) {
	var c CardImage
	err := row.Scan(&c.ID, &c.Key, &c.Title, &c.Category, &c.Tags, &c.Width, &c.Height, &c.Tone, &c.FocusX, &c.FocusY, &c.Veil, &c.Inset, &c.Sort, &c.Hidden, &c.CreatedAt, &c.Uses)
	return c, err
}

// ListCardImages returns the library in display order; hidden ones only for staff.
func (s *Store) ListCardImages(ctx context.Context, includeHidden bool) ([]CardImage, error) {
	rows, err := s.DB.Query(ctx, `SELECT `+cardImageCols+` FROM card_images i WHERE ($1 OR NOT i.hidden) ORDER BY i.sort, i.id`, includeHidden)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CardImage{}
	for rows.Next() {
		c, err := scanCardImage(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) CardImageByID(ctx context.Context, id int64) (*CardImage, error) {
	c, err := scanCardImage(s.DB.QueryRow(ctx, `SELECT `+cardImageCols+` FROM card_images i WHERE i.id=$1`, id))
	if err != nil {
		return nil, notFound(err)
	}
	return &c, nil
}

// AddCardImage puts a new picture at the end of the library.
func (s *Store) AddCardImage(ctx context.Context, c CardImage, by int64) (int64, error) {
	if c.Tags == nil {
		c.Tags = []string{}
	}
	var creator *int64
	if by > 0 {
		creator = &by
	}
	var id int64
	if c.Veil == 0 {
		c.Veil = 0.5
	}
	if c.FocusX == 0 && c.FocusY == 0 {
		c.FocusX, c.FocusY = 0.5, 0.5
	}
	err := s.DB.QueryRow(ctx, `INSERT INTO card_images (file_key, title, category, tags, width, height, tone, created_by, veil, focus_x, focus_y, inset, sort)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, COALESCE((SELECT max(sort)+1 FROM card_images), 0)) RETURNING id`,
		c.Key, c.Title, c.Category, c.Tags, c.Width, c.Height, c.Tone, creator, c.Veil, c.FocusX, c.FocusY, c.Inset).Scan(&id)
	return id, err
}

type CardImageEdit struct {
	Title    *string   `json:"title"`
	Category *string   `json:"category"`
	Tags     *[]string `json:"tags"`
	Tone     *string   `json:"tone"`
	FocusX   *float32  `json:"focusX"`
	FocusY   *float32  `json:"focusY"`
	Veil     *float32  `json:"veil"`
	Inset    *float32  `json:"inset"`
	Hidden   *bool     `json:"hidden"`
}

func (s *Store) EditCardImage(ctx context.Context, id int64, e CardImageEdit) error {
	return execOne(s.DB.Exec(ctx, `UPDATE card_images SET
		title=COALESCE($2, title), category=COALESCE($3, category), tags=COALESCE($4, tags), tone=COALESCE($5, tone),
		focus_x=COALESCE($6, focus_x), focus_y=COALESCE($7, focus_y), hidden=COALESCE($8, hidden), veil=COALESCE($9, veil), inset=COALESCE($10, inset) WHERE id=$1`,
		id, e.Title, e.Category, e.Tags, e.Tone, e.FocusX, e.FocusY, e.Hidden, e.Veil, e.Inset))
}

// ReorderCardImages sets the display order to the given ids; others keep theirs after them.
func (s *Store) ReorderCardImages(ctx context.Context, ids []int64) error {
	_, err := s.DB.Exec(ctx, `UPDATE card_images i SET sort = o.n FROM unnest($1::bigint[]) WITH ORDINALITY AS o(id, n) WHERE i.id = o.id`, ids)
	if err != nil {
		return err
	}
	_, err = s.DB.Exec(ctx, `UPDATE card_images SET sort = sort + 100000 WHERE NOT (id = ANY($1))`, ids)
	return err
}

// DeleteCardImage removes the row and returns its file key; words that used
// it fall back to their colour and pattern.
func (s *Store) DeleteCardImage(ctx context.Context, id int64) (string, error) {
	var key string
	err := s.DB.QueryRow(ctx, `DELETE FROM card_images WHERE id=$1 RETURNING file_key`, id).Scan(&key)
	return key, notFound(err)
}

func (s *Store) SetCardImage(ctx context.Context, wordID int64, imageID *int64) error {
	return execOne(s.DB.Exec(ctx, `UPDATE words SET card_image_id=$2 WHERE id=$1`, wordID, imageID))
}
