-- «نیازی به جایگزین نیست» is a standing option on every word that anyone
-- signed in can up-vote, like a suggestion. A word shows the status when the
-- option has votes and is not behind the leading suggestion. Replaces the
-- staff/author flag from 012.
CREATE TABLE IF NOT EXISTS no_need_votes (
    word_id    BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (word_id, user_id)
);
CREATE INDEX IF NOT EXISTS no_need_votes_user_idx ON no_need_votes (user_id);
ALTER TABLE words DROP COLUMN IF EXISTS no_need;
