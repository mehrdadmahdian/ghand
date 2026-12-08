-- «۱۸+»: words or single suggestions that stay on the site but are shown only
-- to people who said they are 18 or older. That statement is self-declared.
ALTER TABLE words ADD COLUMN IF NOT EXISTS adult BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS adult BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS adult_ok BOOLEAN NOT NULL DEFAULT false;
