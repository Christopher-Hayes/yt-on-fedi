-- Migration: Add quote_authorizations table for FEP-044f quote approval stamps
-- This table stores QuoteAuthorization objects that prove consent for quote posts

CREATE TABLE IF NOT EXISTS quote_authorizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stamp_id TEXT NOT NULL UNIQUE,  -- The URI of the QuoteAuthorization object (e.g., https://watch.hayes.software/users/{username}/stamps/{id})
  quote_post_uri TEXT NOT NULL,   -- The URI of the quote post (interactingObject)
  quoted_object_uri TEXT NOT NULL, -- The URI of our post being quoted (interactionTarget)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stamp_id ON quote_authorizations(stamp_id);
CREATE INDEX IF NOT EXISTS idx_quote_post_uri ON quote_authorizations(quote_post_uri);
