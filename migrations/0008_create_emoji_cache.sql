-- Migration: Create emoji cache table
-- Description: Cache custom emojis from federated servers for incremental rendering

CREATE TABLE IF NOT EXISTS emoji_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  server TEXT NOT NULL,
  shortcode TEXT NOT NULL,
  image_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(server, shortcode)
);

CREATE INDEX IF NOT EXISTS idx_emoji_cache_lookup ON emoji_cache(server, shortcode);
