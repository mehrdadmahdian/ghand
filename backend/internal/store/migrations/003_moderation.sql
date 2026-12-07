ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

-- Hidden words stay in the database but disappear from every public list.
ALTER TABLE words ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS reports (
    id            BIGSERIAL PRIMARY KEY,
    word_id       BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    suggestion_id BIGINT REFERENCES suggestions(id) ON DELETE CASCADE,
    reporter_id   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason        TEXT NOT NULL CHECK (reason IN ('off_topic', 'offensive', 'spam', 'duplicate', 'other')),
    note          TEXT NOT NULL DEFAULT '',
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    resolved_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status, created_at DESC);
-- One open report per person per word.
CREATE UNIQUE INDEX IF NOT EXISTS reports_open_once_idx ON reports (word_id, reporter_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS contact_messages (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    name       TEXT NOT NULL DEFAULT '',
    email      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Email digest of words that still need votes. Double opt-in: confirmed_at is
-- set only after the link in the confirmation email is opened.
CREATE TABLE IF NOT EXISTS subscriptions (
    id           BIGSERIAL PRIMARY KEY,
    email        TEXT NOT NULL,
    user_id      BIGINT REFERENCES users(id) ON DELETE CASCADE,
    token        TEXT NOT NULL UNIQUE,
    confirmed_at TIMESTAMPTZ,
    last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_email_idx ON subscriptions (lower(email));

-- Two kinds of vote: 'find' = a good Persian equivalent already exists and we
-- pick it; 'coin' = nothing fits yet, so people build a brand-new word.
ALTER TABLE words ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'find' CHECK (kind IN ('find', 'coin'));
