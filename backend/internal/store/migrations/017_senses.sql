-- Senses: one loanword can mean different things in different settings
-- (obsession → «وسواس» about work, «شیدایی» in love). Each sense has a short
-- label, its own example sentence, its own suggestions, votes, leader and
-- «نیازی به جایگزین نیست» option. Every word has at least one sense; the first
-- one (lowest position) is the main sense and its sentence stays in
-- words.context so the existing word forms keep working.
CREATE TABLE IF NOT EXISTS word_senses (
    id         BIGSERIAL PRIMARY KEY,
    word_id    BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    label      TEXT NOT NULL DEFAULT '',
    context    TEXT NOT NULL DEFAULT '', -- unused for the main sense (see words.context)
    position   INT NOT NULL DEFAULT 0,
    lead_id    BIGINT,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS word_senses_word_idx ON word_senses (word_id, position, id);
CREATE UNIQUE INDEX IF NOT EXISTS word_senses_label_idx ON word_senses (word_id, lower(label)) WHERE label <> '';

-- Every existing word gets its main sense, carrying the current leader.
INSERT INTO word_senses (word_id, position, lead_id, created_by, created_at)
SELECT w.id, 0, w.lead_id, w.created_by, w.created_at FROM words w
WHERE NOT EXISTS (SELECT 1 FROM word_senses s WHERE s.word_id = w.id);

-- New words get their main sense automatically, whoever inserts them
-- (new-word form, queue import, demo seed, duplicate review).
CREATE OR REPLACE FUNCTION word_main_sense() RETURNS trigger AS $$
BEGIN
    INSERT INTO word_senses (word_id, position, created_by) VALUES (NEW.id, 0, NEW.created_by);
    RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS words_main_sense ON words;
CREATE TRIGGER words_main_sense AFTER INSERT ON words FOR EACH ROW EXECUTE FUNCTION word_main_sense();

-- Fills sense_id with the word's main sense when an insert leaves it out.
CREATE OR REPLACE FUNCTION fill_main_sense() RETURNS trigger AS $$
BEGIN
    IF NEW.sense_id IS NULL THEN
        SELECT id INTO NEW.sense_id FROM word_senses WHERE word_id = NEW.word_id ORDER BY position, id LIMIT 1;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS sense_id BIGINT REFERENCES word_senses(id) ON DELETE CASCADE;
UPDATE suggestions s SET sense_id = ws.id FROM word_senses ws WHERE ws.word_id = s.word_id AND s.sense_id IS NULL;
ALTER TABLE suggestions ALTER COLUMN sense_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS suggestions_sense_idx ON suggestions (sense_id);
-- The same Persian word may win in two senses, so uniqueness is per sense.
DROP INDEX IF EXISTS suggestions_word_text_idx;
CREATE UNIQUE INDEX IF NOT EXISTS suggestions_sense_text_idx ON suggestions (sense_id, lower(text));
DROP TRIGGER IF EXISTS suggestions_main_sense ON suggestions;
CREATE TRIGGER suggestions_main_sense BEFORE INSERT ON suggestions FOR EACH ROW EXECUTE FUNCTION fill_main_sense();

ALTER TABLE word_senses ADD CONSTRAINT word_senses_lead_fk FOREIGN KEY (lead_id) REFERENCES suggestions(id) ON DELETE SET NULL;

-- «نیازی به جایگزین نیست» is voted per sense.
ALTER TABLE no_need_votes ADD COLUMN IF NOT EXISTS sense_id BIGINT REFERENCES word_senses(id) ON DELETE CASCADE;
UPDATE no_need_votes n SET sense_id = ws.id FROM word_senses ws WHERE ws.word_id = n.word_id AND n.sense_id IS NULL;
ALTER TABLE no_need_votes ALTER COLUMN sense_id SET NOT NULL;
ALTER TABLE no_need_votes DROP CONSTRAINT IF EXISTS no_need_votes_pkey;
ALTER TABLE no_need_votes ADD PRIMARY KEY (sense_id, user_id);
CREATE INDEX IF NOT EXISTS no_need_votes_word_idx ON no_need_votes (word_id);
DROP TRIGGER IF EXISTS no_need_votes_main_sense ON no_need_votes;
CREATE TRIGGER no_need_votes_main_sense BEFORE INSERT ON no_need_votes FOR EACH ROW EXECUTE FUNCTION fill_main_sense();
