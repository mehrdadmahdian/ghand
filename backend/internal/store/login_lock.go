package store

import (
	"context"
	"time"
)

const (
	LoginMaxFails = 5                // wrong passwords in a row before the lock
	LoginLockFor  = 15 * time.Minute // how long the lock lasts
)

// LockedUntil returns when the account's password sign-in unlocks, or nil when it isn't locked.
func (s *Store) LockedUntil(ctx context.Context, id int64) (*time.Time, error) {
	var t *time.Time
	err := s.DB.QueryRow(ctx, `SELECT locked_until FROM users WHERE id=$1 AND locked_until > now()`, id).Scan(&t)
	if err != nil {
		return nil, nil // no row or not locked
	}
	return t, nil
}

// RecordLoginFailure counts a wrong password. It returns the lock time when this
// failure locks the account.
func (s *Store) RecordLoginFailure(ctx context.Context, id int64) (*time.Time, error) {
	var fails int
	var until *time.Time
	err := s.DB.QueryRow(ctx, `UPDATE users SET
			failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END,
			locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE locked_until END
		WHERE id=$1
		RETURNING failed_logins, locked_until`, id, LoginMaxFails, LoginLockFor.Seconds()).Scan(&fails, &until)
	if err != nil {
		return nil, err
	}
	if until != nil && until.After(time.Now()) {
		return until, nil
	}
	return nil, nil
}

// ClearLoginFailures resets the count after a successful sign-in.
func (s *Store) ClearLoginFailures(ctx context.Context, id int64) error {
	_, err := s.DB.Exec(ctx, `UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=$1 AND (failed_logins<>0 OR locked_until IS NOT NULL)`, id)
	return err
}
