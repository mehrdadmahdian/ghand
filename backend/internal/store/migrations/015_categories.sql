-- Fields a word belongs to (medicine, law, slang, ...), so people can browse
-- the area they know. Staff manage the list and assign words; a word can sit
-- in several categories.
CREATE TABLE IF NOT EXISTS categories (
    id         BIGSERIAL PRIMARY KEY,
    slug       TEXT NOT NULL UNIQUE,   -- used in links: /?cat=medicine
    name       TEXT NOT NULL,
    position   INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS word_categories (
    word_id     BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (word_id, category_id)
);
CREATE INDEX IF NOT EXISTS word_categories_cat_idx ON word_categories (category_id);

-- A starting list; staff can rename, add or remove these in the admin panel.
INSERT INTO categories (slug, name, position) VALUES
    ('medicine',  'پزشکی و سلامت',     10),
    ('science',   'علمی',              20),
    ('tech',      'فناوری و رایانه',    30),
    ('law',       'حقوقی و اداری',     40),
    ('business',  'اقتصاد و کسب‌وکار',  50),
    ('media',     'هنر و رسانه',       60),
    ('sport',     'ورزش',              70),
    ('daily',     'روزمره',            80),
    ('slang',     'زبان کوچه',         90),
    ('profanity', 'ناسزا',             100)
ON CONFLICT (slug) DO NOTHING;
