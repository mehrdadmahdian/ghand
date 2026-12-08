-- Demo data marker. Rows with is_demo = true come only from the local
-- `demo-seed` command and are removed by `demo-wipe`. Never set in production.
ALTER TABLE users       ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE words       ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS users_demo_idx ON users (is_demo) WHERE is_demo;
