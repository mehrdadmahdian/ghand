-- Discussion about a word (on its own page) and extra material people attach
-- to it: poem lines, quotes, usage notes.

CREATE TABLE IF NOT EXISTS comments (
    id         BIGSERIAL PRIMARY KEY,
    word_id    BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    -- One level of replies: a reply points at a top-level comment.
    parent_id  BIGINT REFERENCES comments(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at  TIMESTAMPTZ,
    -- Removed comments keep their place so replies still make sense.
    deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS comments_word_idx ON comments (word_id, created_at);

CREATE TABLE IF NOT EXISTS word_notes (
    id         BIGSERIAL PRIMARY KEY,
    word_id    BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('poem', 'quote', 'usage')),
    body       TEXT NOT NULL,
    source     TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS word_notes_word_idx ON word_notes (word_id, created_at);

-- Reports can point at a comment or a note too.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS comment_id BIGINT REFERENCES comments(id) ON DELETE CASCADE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS note_id BIGINT REFERENCES word_notes(id) ON DELETE CASCADE;
-- One open report per person per thing (the word itself, a suggestion, a
-- comment or a note), instead of one per word.
DROP INDEX IF EXISTS reports_open_once_idx;
CREATE UNIQUE INDEX IF NOT EXISTS reports_open_once_idx ON reports
    (word_id, reporter_id, COALESCE(suggestion_id, 0), COALESCE(comment_id, 0), COALESCE(note_id, 0))
    WHERE status = 'open';

-- Each suggestion carries its own example sentence, written by a person. An
-- equivalent is often not a drop-in swap («روی او کراش دارم» → «به او
-- دلبسته‌ام»), so the site no longer builds one by replacing the loanword.
-- Existing suggestions start empty rather than with machine-made sentences.
ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS example TEXT NOT NULL DEFAULT '';
