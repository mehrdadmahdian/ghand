-- Per-account sign-in lock: after too many wrong passwords in a row the account
-- refuses password sign-in for a while, whatever the IP (launch item 13).
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_logins INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
