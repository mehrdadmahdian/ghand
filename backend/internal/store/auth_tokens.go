package store

import (
	"context"
	"time"
)

// IssueAuthToken stores a new one-time token (hash only) for a user. Older
// unused tokens of the same purpose are dropped, so only the latest link works.
func (s *Store) IssueAuthToken(ctx context.Context, userID int64, purpose string, hash []byte, ttl time.Duration) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `DELETE FROM auth_tokens WHERE user_id=$1 AND purpose=$2 AND used_at IS NULL`, userID, purpose); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)`,
		hash, userID, purpose, time.Now().Add(ttl)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// ConsumeAuthToken marks a token as used and returns its user. It fails with
// ErrNotFound when the token is unknown, expired, already used or for another purpose.
func (s *Store) ConsumeAuthToken(ctx context.Context, hash []byte, purpose string) (int64, error) {
	var userID int64
	err := s.DB.QueryRow(ctx, `UPDATE auth_tokens SET used_at=now()
		WHERE token_hash=$1 AND purpose=$2 AND used_at IS NULL AND expires_at > now()
		RETURNING user_id`, hash, purpose).Scan(&userID)
	if err != nil {
		return 0, notFound(err)
	}
	return userID, nil
}
