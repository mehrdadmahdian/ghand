-- Links to earlier discussions of a word anywhere on the web (an X thread, an
-- Instagram post, a Telegram channel, a news piece, a dictionary page), each
-- with a short summary of what people concluded there. They live with the
-- word's other notes as kind 'link'; body is the summary, source the title.
ALTER TABLE word_notes ADD COLUMN IF NOT EXISTS url TEXT NOT NULL DEFAULT '';
ALTER TABLE word_notes DROP CONSTRAINT IF EXISTS word_notes_kind_check;
ALTER TABLE word_notes ADD CONSTRAINT word_notes_kind_check CHECK (kind IN ('poem', 'quote', 'usage', 'link'));
