package store

import "context"

// Category is a field words belong to, such as medicine or slang.
type Category struct {
	ID    int64  `json:"id"`
	Slug  string `json:"slug"`
	Name  string `json:"name"`
	Count int    `json:"count,omitempty"` // visible, published words in it
}

// Categories lists every category in display order with its word count
// (18+ words count only for viewers who see them).
func (s *Store) Categories(ctx context.Context, showAdult bool) ([]Category, error) {
	rows, err := s.DB.Query(ctx, `
SELECT c.id, c.slug, c.name,
       (SELECT count(*) FROM word_categories wc JOIN words w ON w.id = wc.word_id
        WHERE wc.category_id = c.id AND w.hidden_at IS NULL AND w.queued_pos IS NULL`+adultFilter(showAdult)+`)::int
FROM categories c ORDER BY c.position, c.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Category{}
	for rows.Next() {
		var c Category
		if err := rows.Scan(&c.ID, &c.Slug, &c.Name, &c.Count); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// CreateCategory adds a category at the end of the list.
func (s *Store) CreateCategory(ctx context.Context, slug, name string) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `INSERT INTO categories (slug, name, position)
VALUES ($1, $2, (SELECT COALESCE(max(position), 0) + 10 FROM categories)) RETURNING id`, slug, name).Scan(&id)
	if isUnique(err) {
		return 0, ErrDuplicate
	}
	return id, err
}

func (s *Store) UpdateCategory(ctx context.Context, id int64, slug, name string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE categories SET slug=$2, name=$3 WHERE id=$1`, id, slug, name)
	if isUnique(err) {
		return ErrDuplicate
	}
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) DeleteCategory(ctx context.Context, id int64) error {
	tag, err := s.DB.Exec(ctx, `DELETE FROM categories WHERE id=$1`, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// SetWordCategories replaces a word's categories. Unknown ids are ignored.
func (s *Store) SetWordCategories(ctx context.Context, wordID int64, ids []int64) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM words WHERE id=$1)`, wordID).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrNotFound
	}
	if _, err := tx.Exec(ctx, `DELETE FROM word_categories WHERE word_id=$1`, wordID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO word_categories (word_id, category_id)
SELECT $1, c.id FROM categories c WHERE c.id = ANY($2) ON CONFLICT DO NOTHING`, wordID, ids); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
