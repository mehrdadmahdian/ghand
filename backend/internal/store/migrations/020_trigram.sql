-- Fuzzy matching for "did you mean" when a search finds nothing (launch item 16).
-- pg_trgm is a standard contrib extension; the database owner (the POSTGRES_USER
-- of the Postgres image) is allowed to create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
