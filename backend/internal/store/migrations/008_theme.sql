-- Each person can pick the site's colour theme; '' means "use the site default".
ALTER TABLE users ADD COLUMN IF NOT EXISTS theme TEXT NOT NULL DEFAULT '';
