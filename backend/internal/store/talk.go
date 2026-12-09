package store

import (
	"context"
	"time"
)

// ---- discussion ----

type Comment struct {
	ID        int64      `json:"id"`
	WordID    int64      `json:"wordId"`
	ParentID  *int64     `json:"parentId"`
	Author    *Author    `json:"author"`
	Body      string     `json:"body"`
	CreatedAt time.Time  `json:"createdAt"`
	EditedAt  *time.Time `json:"editedAt"`
	Deleted   bool       `json:"deleted"`
	Mine      bool       `json:"mine"`
	Up        int        `json:"up"`
	MyVote    bool       `json:"myVote"`
}

// Comments returns a word's discussion, oldest first. Removed comments keep
// their place with an empty body so their replies still read in order.
func (s *Store) Comments(ctx context.Context, wordID, viewerID int64) ([]Comment, error) {
	rows, err := s.DB.Query(ctx, `SELECT c.id, c.word_id, c.parent_id, u.username, u.display_name, u.avatar_url,
		CASE WHEN c.deleted_at IS NULL THEN c.body ELSE '' END, c.created_at, c.edited_at,
		c.deleted_at IS NOT NULL, c.user_id IS NOT NULL AND c.user_id=$2,
		(SELECT count(*) FROM comment_votes v WHERE v.comment_id=c.id)::int,
		EXISTS (SELECT 1 FROM comment_votes v WHERE v.comment_id=c.id AND v.user_id=$2)
		FROM comments c LEFT JOIN users u ON u.id=c.user_id
		WHERE c.word_id=$1
		  AND (c.deleted_at IS NULL OR EXISTS (SELECT 1 FROM comments r WHERE r.parent_id=c.id AND r.deleted_at IS NULL))
		ORDER BY c.created_at, c.id`, wordID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Comment{}
	for rows.Next() {
		var c Comment
		var un, dn, av *string
		if err := rows.Scan(&c.ID, &c.WordID, &c.ParentID, &un, &dn, &av, &c.Body, &c.CreatedAt, &c.EditedAt, &c.Deleted, &c.Mine, &c.Up, &c.MyVote); err != nil {
			return nil, err
		}
		if !c.Deleted {
			c.Author = author(un, dn, av)
		} else {
			c.Mine = false
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) CommentCount(ctx context.Context, wordID int64) (n int, err error) {
	err = s.DB.QueryRow(ctx, `SELECT count(*)::int FROM comments WHERE word_id=$1 AND deleted_at IS NULL`, wordID).Scan(&n)
	return
}

// CreateComment adds a comment. A reply's parent must be a live top-level
// comment on the same word; replies to replies attach to that top comment.
func (s *Store) CreateComment(ctx context.Context, userID, wordID int64, parentID *int64, body string) (int64, error) {
	if parentID != nil {
		var top *int64
		err := s.DB.QueryRow(ctx, `SELECT parent_id FROM comments WHERE id=$1 AND word_id=$2 AND deleted_at IS NULL`, *parentID, wordID).Scan(&top)
		if err != nil {
			return 0, notFound(err)
		}
		if top != nil {
			parentID = top
		}
	}
	var id int64
	err := s.DB.QueryRow(ctx, `INSERT INTO comments (word_id, user_id, parent_id, body)
		SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM words WHERE id=$1 AND hidden_at IS NULL) RETURNING id`,
		wordID, userID, parentID, body).Scan(&id)
	return id, notFound(err)
}

// commentOwner returns a live comment's word and author.
func (s *Store) commentOwner(ctx context.Context, id int64) (wordID int64, userID *int64, err error) {
	err = s.DB.QueryRow(ctx, `SELECT word_id, user_id FROM comments WHERE id=$1 AND deleted_at IS NULL`, id).Scan(&wordID, &userID)
	return wordID, userID, notFound(err)
}

// EditComment changes a comment's text. Unless asStaff, only its author may.
func (s *Store) EditComment(ctx context.Context, id, userID int64, asStaff bool, body string) error {
	_, owner, err := s.commentOwner(ctx, id)
	if err != nil {
		return err
	}
	if !asStaff && (owner == nil || *owner != userID) {
		return ErrForbidden
	}
	return execOne(s.DB.Exec(ctx, `UPDATE comments SET body=$2, edited_at=now() WHERE id=$1 AND deleted_at IS NULL`, id, body))
}

// DeleteComment removes a comment (its author, or staff).
func (s *Store) DeleteComment(ctx context.Context, id, userID int64, asStaff bool) error {
	_, owner, err := s.commentOwner(ctx, id)
	if err != nil {
		return err
	}
	if !asStaff && (owner == nil || *owner != userID) {
		return ErrForbidden
	}
	return execOne(s.DB.Exec(ctx, `UPDATE comments SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL`, id))
}

// OnNewComment: the commenter follows the word; followers hear about it, and
// the author of the comment being answered hears about the reply.
func (s *Store) OnNewComment(ctx context.Context, wordID, commentID, actorID int64, parentID *int64, snippet string) error {
	s.Follow(ctx, actorID, wordID)
	ids, err := s.followers(ctx, wordID)
	if err != nil {
		return err
	}
	if parentID != nil {
		var parentAuthor *int64
		s.DB.QueryRow(ctx, `SELECT user_id FROM comments WHERE id=$1`, *parentID).Scan(&parentAuthor)
		if parentAuthor != nil {
			if err := s.notify(ctx, []int64{*parentAuthor}, "reply", wordID, 0, actorID, snippet); err != nil {
				return err
			}
			kept := ids[:0]
			for _, id := range ids {
				if id != *parentAuthor {
					kept = append(kept, id)
				}
			}
			ids = kept
		}
	}
	return s.notify(ctx, ids, "comment", wordID, 0, actorID, snippet)
}

// ---- notes: poem lines, quotes, usage ----

// "link" points at an earlier discussion elsewhere (URL set, body = what was concluded).
var NoteKinds = map[string]bool{"poem": true, "quote": true, "usage": true, "link": true}

type Note struct {
	ID        int64      `json:"id"`
	WordID    int64      `json:"wordId"`
	Kind      string     `json:"kind"`
	Body      string     `json:"body"`
	Source    string     `json:"source"`
	URL       string     `json:"url"`
	Author    *Author    `json:"author"`
	CreatedAt time.Time  `json:"createdAt"`
	EditedAt  *time.Time `json:"editedAt"`
	Mine      bool       `json:"mine"`
	Up        int        `json:"up"`
	MyVote    bool       `json:"myVote"`
}

func (s *Store) Notes(ctx context.Context, wordID, viewerID int64) ([]Note, error) {
	rows, err := s.DB.Query(ctx, `SELECT n.id, n.word_id, n.kind, n.body, n.source, n.url, u.username, u.display_name, u.avatar_url,
		n.created_at, n.edited_at, n.user_id IS NOT NULL AND n.user_id=$2,
		(SELECT count(*) FROM note_votes v WHERE v.note_id=n.id)::int AS up,
		EXISTS (SELECT 1 FROM note_votes v WHERE v.note_id=n.id AND v.user_id=$2)
		FROM word_notes n LEFT JOIN users u ON u.id=n.user_id
		WHERE n.word_id=$1 ORDER BY up DESC, n.created_at, n.id`, wordID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Note{}
	for rows.Next() {
		var n Note
		var un, dn, av *string
		if err := rows.Scan(&n.ID, &n.WordID, &n.Kind, &n.Body, &n.Source, &n.URL, &un, &dn, &av, &n.CreatedAt, &n.EditedAt, &n.Mine, &n.Up, &n.MyVote); err != nil {
			return nil, err
		}
		n.Author = author(un, dn, av)
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) CreateNote(ctx context.Context, userID, wordID int64, kind, body, source, url string) (int64, error) {
	var id int64
	err := s.DB.QueryRow(ctx, `INSERT INTO word_notes (word_id, user_id, kind, body, source, url)
		SELECT $1, $2, $3, $4, $5, $6 WHERE EXISTS (SELECT 1 FROM words WHERE id=$1 AND hidden_at IS NULL) RETURNING id`,
		wordID, userID, kind, body, source, url).Scan(&id)
	return id, notFound(err)
}

func (s *Store) noteOwner(ctx context.Context, id int64) (*int64, error) {
	var owner *int64
	err := s.DB.QueryRow(ctx, `SELECT user_id FROM word_notes WHERE id=$1`, id).Scan(&owner)
	return owner, notFound(err)
}

func (s *Store) EditNote(ctx context.Context, id, userID int64, asStaff bool, kind, body, source, url string) error {
	owner, err := s.noteOwner(ctx, id)
	if err != nil {
		return err
	}
	if !asStaff && (owner == nil || *owner != userID) {
		return ErrForbidden
	}
	return execOne(s.DB.Exec(ctx, `UPDATE word_notes SET kind=$2, body=$3, source=$4, url=$5, edited_at=now() WHERE id=$1`, id, kind, body, source, url))
}

func (s *Store) DeleteNote(ctx context.Context, id, userID int64, asStaff bool) error {
	owner, err := s.noteOwner(ctx, id)
	if err != nil {
		return err
	}
	if !asStaff && (owner == nil || *owner != userID) {
		return ErrForbidden
	}
	return execOne(s.DB.Exec(ctx, `DELETE FROM word_notes WHERE id=$1`, id))
}

// OnNewNote tells the word's followers.
func (s *Store) OnNewNote(ctx context.Context, wordID, actorID int64, snippet string) error {
	ids, err := s.followers(ctx, wordID)
	if err != nil {
		return err
	}
	return s.notify(ctx, ids, "note", wordID, 0, actorID, snippet)
}

// ResolveByRemoving deletes the comment or note a report points at and closes
// every open report about it.
func (s *Store) ResolveByRemoving(ctx context.Context, reportID, adminID int64) (what string, err error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var cid, nid *int64
	if err := tx.QueryRow(ctx, `SELECT comment_id, note_id FROM reports WHERE id=$1`, reportID).Scan(&cid, &nid); err != nil {
		return "", notFound(err)
	}
	switch {
	case cid != nil:
		what = "comment"
		if _, err := tx.Exec(ctx, `UPDATE reports SET status='resolved', resolved_by=$2, resolved_at=now() WHERE (id=$1 OR comment_id=$3) AND status='open'`, reportID, adminID, *cid); err != nil {
			return "", err
		}
		if _, err := tx.Exec(ctx, `UPDATE comments SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL`, *cid); err != nil {
			return "", err
		}
	case nid != nil:
		what = "note"
		if _, err := tx.Exec(ctx, `UPDATE reports SET status='resolved', resolved_by=$2, resolved_at=now() WHERE (id=$1 OR note_id=$3) AND status='open'`, reportID, adminID, *nid); err != nil {
			return "", err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM word_notes WHERE id=$1`, *nid); err != nil {
			return "", err
		}
	default:
		return "", ErrNotFound
	}
	return what, tx.Commit(ctx)
}

// ---- up-votes on comments and notes ----

// VoteComment adds or takes back one person's up-vote; it returns the new count.
func (s *Store) VoteComment(ctx context.Context, userID, id int64, on bool) (int, error) {
	return s.talkVote(ctx, userID, id, on,
		`SELECT EXISTS(SELECT 1 FROM comments c JOIN words w ON w.id=c.word_id WHERE c.id=$1 AND c.deleted_at IS NULL AND w.hidden_at IS NULL)`,
		`INSERT INTO comment_votes (comment_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
		`DELETE FROM comment_votes WHERE comment_id=$1 AND user_id=$2`,
		`SELECT count(*)::int FROM comment_votes WHERE comment_id=$1`)
}

func (s *Store) VoteNote(ctx context.Context, userID, id int64, on bool) (int, error) {
	return s.talkVote(ctx, userID, id, on,
		`SELECT EXISTS(SELECT 1 FROM word_notes n JOIN words w ON w.id=n.word_id WHERE n.id=$1 AND w.hidden_at IS NULL)`,
		`INSERT INTO note_votes (note_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
		`DELETE FROM note_votes WHERE note_id=$1 AND user_id=$2`,
		`SELECT count(*)::int FROM note_votes WHERE note_id=$1`)
}

func (s *Store) talkVote(ctx context.Context, userID, id int64, on bool, exists, add, del, count string) (int, error) {
	var ok bool
	if err := s.DB.QueryRow(ctx, exists, id).Scan(&ok); err != nil {
		return 0, err
	}
	if !ok {
		return 0, ErrNotFound
	}
	q := del
	if on {
		q = add
	}
	if _, err := s.DB.Exec(ctx, q, id, userID); err != nil {
		return 0, err
	}
	var n int
	err := s.DB.QueryRow(ctx, count, id).Scan(&n)
	return n, err
}
