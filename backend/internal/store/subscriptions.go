package store

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type Subscription struct {
	ID          int64
	Email       string
	Token       string
	ConfirmedAt *time.Time
	LastSentAt  time.Time
}

func newToken() string {
	b := make([]byte, 24)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

const subCols = `id, email, token, confirmed_at, last_sent_at`

func scanSub(row pgx.Row) (*Subscription, error) {
	var s Subscription
	if err := row.Scan(&s.ID, &s.Email, &s.Token, &s.ConfirmedAt, &s.LastSentAt); err != nil {
		return nil, notFound(err)
	}
	return &s, nil
}

// Subscribe creates (or returns) the subscription for an email. When confirmed
// is true (the email is already verified, e.g. Google sign-in) it is active at once.
func (s *Store) Subscribe(ctx context.Context, email string, userID *int64, confirmed bool) (*Subscription, error) {
	sub, err := scanSub(s.DB.QueryRow(ctx, `SELECT `+subCols+` FROM subscriptions WHERE lower(email)=lower($1)`, email))
	if err == nil {
		if confirmed && sub.ConfirmedAt == nil {
			return scanSub(s.DB.QueryRow(ctx, `UPDATE subscriptions SET confirmed_at=now(), user_id=COALESCE(user_id,$2) WHERE id=$1 RETURNING `+subCols, sub.ID, userID))
		}
		return sub, nil
	}
	if !errors.Is(err, ErrNotFound) {
		return nil, err
	}
	var conf *time.Time
	if confirmed {
		now := time.Now()
		conf = &now
	}
	return scanSub(s.DB.QueryRow(ctx, `INSERT INTO subscriptions (email, user_id, token, confirmed_at) VALUES ($1,$2,$3,$4)
		ON CONFLICT ((lower(email))) DO UPDATE SET email=EXCLUDED.email RETURNING `+subCols, email, userID, newToken(), conf))
}

func (s *Store) SubscriptionByEmail(ctx context.Context, email string) (*Subscription, error) {
	return scanSub(s.DB.QueryRow(ctx, `SELECT `+subCols+` FROM subscriptions WHERE lower(email)=lower($1)`, email))
}

func (s *Store) ConfirmSubscription(ctx context.Context, token string) error {
	tag, err := s.DB.Exec(ctx, `UPDATE subscriptions SET confirmed_at=COALESCE(confirmed_at, now()), last_sent_at=now() WHERE token=$1`, token)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) Unsubscribe(ctx context.Context, token string) error {
	tag, err := s.DB.Exec(ctx, `DELETE FROM subscriptions WHERE token=$1`, token)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) UnsubscribeEmail(ctx context.Context, email string) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM subscriptions WHERE lower(email)=lower($1)`, email)
	return err
}

// DueSubscriptions returns confirmed subscriptions not mailed within `every`.
func (s *Store) DueSubscriptions(ctx context.Context, every time.Duration) ([]Subscription, error) {
	rows, err := s.DB.Query(ctx, `SELECT `+subCols+` FROM subscriptions
		WHERE confirmed_at IS NOT NULL AND last_sent_at < now() - make_interval(secs => $1) LIMIT 500`, every.Seconds())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Subscription
	for rows.Next() {
		var sub Subscription
		if err := rows.Scan(&sub.ID, &sub.Email, &sub.Token, &sub.ConfirmedAt, &sub.LastSentAt); err != nil {
			return nil, err
		}
		out = append(out, sub)
	}
	return out, rows.Err()
}

func (s *Store) MarkDigestSent(ctx context.Context, id int64) error {
	_, err := s.DB.Exec(ctx, `UPDATE subscriptions SET last_sent_at=now() WHERE id=$1`, id)
	return err
}

// WordsNeedingVotes: visible words created after `since` that still have few votes.
func (s *Store) WordsNeedingVotes(ctx context.Context, since time.Time, limit int) ([]Word, error) {
	words, err := s.ListWords(ctx, ListOpts{Sort: "new", Limit: 50})
	if err != nil {
		return nil, err
	}
	var out []Word
	for _, w := range words {
		if w.CreatedAt.After(since) && w.VoteCount < 10 {
			out = append(out, w)
			if len(out) == limit {
				break
			}
		}
	}
	return out, nil
}
