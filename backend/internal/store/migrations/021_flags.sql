-- Staff can mark an account as suspicious with a short reason. It doesn't block
-- anything; it helps the next person who looks at the account (launch item 17).
ALTER TABLE users ADD COLUMN IF NOT EXISTS flagged_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS flag_note TEXT NOT NULL DEFAULT '';
