-- Migration: Add comments and OAuth support
-- Date: 2025-11-05
-- Description: Adds tables for fediverse comments, Mastodon OAuth apps, and user tokens

-- Create replies table for storing fediverse comments
CREATE TABLE IF NOT EXISTS replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  ap_id TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL,
  actor_username TEXT NOT NULL,
  actor_display_name TEXT NOT NULL,
  actor_avatar_url TEXT,
  actor_url TEXT NOT NULL,
  content TEXT NOT NULL,
  published_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

-- Create oauth_apps table for Mastodon OAuth client registrations
CREATE TABLE IF NOT EXISTS oauth_apps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  instance_url TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL,
  client_secret TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Create oauth_tokens table for user authentication
CREATE TABLE IF NOT EXISTS oauth_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  oauth_app_id INTEGER NOT NULL,
  access_token TEXT NOT NULL,
  username TEXT NOT NULL,
  instance_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  FOREIGN KEY (oauth_app_id) REFERENCES oauth_apps(id) ON DELETE CASCADE
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_replies_post_id ON replies(post_id);
CREATE INDEX IF NOT EXISTS idx_replies_ap_id ON replies(ap_id);
CREATE INDEX IF NOT EXISTS idx_oauth_tokens_instance ON oauth_tokens(instance_url, username);
