-- Staff roles: the super admin (users.role = 'admin', set only from the CLI)
-- defines roles with a set of permissions and gives them to people.
CREATE TABLE IF NOT EXISTS roles (
    id          BIGSERIAL PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    permissions TEXT[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id BIGINT REFERENCES roles(id) ON DELETE SET NULL;

-- Every staff action is written here.
CREATE TABLE IF NOT EXISTS admin_log (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id   BIGINT,
    detail      TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_log_created_idx ON admin_log (created_at DESC);

-- The share-card look the word's owner picked.
ALTER TABLE words ADD COLUMN IF NOT EXISTS card_color TEXT NOT NULL DEFAULT '';
ALTER TABLE words ADD COLUMN IF NOT EXISTS card_pattern TEXT NOT NULL DEFAULT '';

-- Example sentences are shown under a «نمونه» label now; drop the old
-- «مثلاً:» prefix from the stored text.
UPDATE words SET context = regexp_replace(context, '^مثلا[ًً]?\s*[:：]\s*', '') WHERE context ~ '^مثلا';
