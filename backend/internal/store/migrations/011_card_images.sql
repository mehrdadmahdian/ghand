-- Image library for share-card backgrounds. Files live on a volume (IMAGE_DIR),
-- never in the database or in git; a row only names them by a random key.
CREATE TABLE IF NOT EXISTS card_images (
    id         BIGSERIAL PRIMARY KEY,
    file_key   TEXT NOT NULL UNIQUE,          -- random hex, names the files on disk
    title      TEXT NOT NULL DEFAULT '',
    category   TEXT NOT NULL DEFAULT '',
    tags       TEXT[] NOT NULL DEFAULT '{}',
    width      INT NOT NULL,
    height     INT NOT NULL,
    tone       TEXT NOT NULL DEFAULT 'dark',  -- 'dark' = light text on it, 'light' = dark text
    focus_x    REAL NOT NULL DEFAULT 0.5,     -- point kept in view when cropped (0..1)
    focus_y    REAL NOT NULL DEFAULT 0.5,
    veil       REAL NOT NULL DEFAULT 0.5,     -- strength of the scrim laid over it (0 none, 1 strong)
    inset      REAL NOT NULL DEFAULT 0,       -- extra margin for text, as a share of the card's short side (framed designs)
    sort       INT NOT NULL DEFAULT 0,
    hidden     BOOLEAN NOT NULL DEFAULT false,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS card_images_order ON card_images (sort, id);

ALTER TABLE words ADD COLUMN IF NOT EXISTS card_image_id BIGINT REFERENCES card_images(id) ON DELETE SET NULL;
