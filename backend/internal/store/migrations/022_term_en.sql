-- English form of the word (e.g. «comment» for «کامنت»), shown next to the Persian term.
-- Optional; empty means none was given.
ALTER TABLE words ADD COLUMN IF NOT EXISTS term_en TEXT NOT NULL DEFAULT '';
