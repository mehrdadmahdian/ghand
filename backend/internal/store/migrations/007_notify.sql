-- People follow words and get notifications about them.
CREATE TABLE IF NOT EXISTS word_follows (
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    word_id    BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, word_id)
);
CREATE INDEX IF NOT EXISTS word_follows_word_idx ON word_follows (word_id);

-- kind: 'suggestion' (new suggestion on a followed word), 'lead' (the leading
-- suggestion changed), 'votes' (your suggestion reached a vote milestone).
CREATE TABLE IF NOT EXISTS notifications (
    id            BIGSERIAL PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind          TEXT NOT NULL,
    word_id       BIGINT REFERENCES words(id) ON DELETE CASCADE,
    suggestion_id BIGINT REFERENCES suggestions(id) ON DELETE CASCADE,
    actor_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
    detail        TEXT NOT NULL DEFAULT '',
    in_app        BOOLEAN NOT NULL DEFAULT TRUE,
    want_email    BOOLEAN NOT NULL DEFAULT FALSE,
    read_at       TIMESTAMPTZ,
    emailed_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, id DESC) WHERE in_app;
CREATE INDEX IF NOT EXISTS notifications_email_idx ON notifications (created_at) WHERE want_email AND emailed_at IS NULL;

-- Per-person choice of which notifications arrive where, e.g.
-- {"suggestion":{"site":true,"email":false}}. Missing keys use the defaults in code.
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_prefs JSONB NOT NULL DEFAULT '{}';

-- The suggestion that led last time, to notice when the lead changes.
ALTER TABLE words ADD COLUMN IF NOT EXISTS lead_id BIGINT REFERENCES suggestions(id) ON DELETE SET NULL;

-- Shown as «ویرایش‌شده».
ALTER TABLE words ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

-- Existing authors follow their own words and the words they suggested on.
INSERT INTO word_follows (user_id, word_id)
SELECT created_by, id FROM words WHERE created_by IS NOT NULL
UNION SELECT created_by, word_id FROM suggestions WHERE created_by IS NOT NULL
ON CONFLICT DO NOTHING;
