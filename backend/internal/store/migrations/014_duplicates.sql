-- Duplicate words. fa_norm folds the ways one Persian word gets typed
-- (Arabic ي/ك, ۀ/ة, hamza forms, diacritics, tatweel, half-space, spaces and
-- punctuation, Latin case) so «ای‌میل» and «ایمیل» meet. A new word whose
-- normalised term matches a word already on the site is not published: it is
-- kept here for staff, who merge it into the existing word or add it anyway.
CREATE OR REPLACE FUNCTION fa_norm(t TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT regexp_replace(
        translate(lower(t), 'يىكۀةأإآٱؤ', 'ییکههااااو'),
        '[[:space:]ً-ٰٟـ​-‏.,،؛:!؟?«»"''()_-]', '', 'g')
$$;

CREATE INDEX IF NOT EXISTS words_norm_idx ON words (fa_norm(term));

CREATE TABLE IF NOT EXISTS word_dupes (
    id           BIGSERIAL PRIMARY KEY,
    word_id      BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE, -- the word it matched
    user_id      BIGINT REFERENCES users(id) ON DELETE CASCADE,
    term         TEXT NOT NULL,
    context      TEXT NOT NULL DEFAULT '',
    kind         TEXT NOT NULL DEFAULT 'find',
    card_color   TEXT NOT NULL DEFAULT '',
    card_pattern TEXT NOT NULL DEFAULT '',
    suggestions  TEXT[] NOT NULL DEFAULT '{}',
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'merged', 'added')),
    reason       TEXT NOT NULL DEFAULT '',
    new_word_id  BIGINT REFERENCES words(id) ON DELETE SET NULL,
    decided_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS word_dupes_status_idx ON word_dupes (status, created_at DESC);
