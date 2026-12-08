-- Publishing queue: prepared words wait hidden (hidden_at set) with a queue
-- position, and a background job publishes them a few per day.
ALTER TABLE words ADD COLUMN IF NOT EXISTS queued_pos BIGINT;
CREATE INDEX IF NOT EXISTS words_queue_idx ON words (queued_pos) WHERE queued_pos IS NOT NULL;

CREATE TABLE IF NOT EXISTS settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
