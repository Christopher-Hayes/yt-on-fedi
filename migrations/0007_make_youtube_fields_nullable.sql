-- Migration: Make youtube_url and youtube_id nullable
-- Date: 2025-12-23
-- Description: Allows videos table to accept NULL values for youtube_url and youtube_id to support non-YouTube videos

-- SQLite doesn't support ALTER COLUMN directly, so we need to recreate the table

-- Step 1: Create new table with nullable youtube_url and youtube_id
CREATE TABLE videos_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  youtube_url TEXT,
  youtube_id TEXT,
  source_type TEXT NOT NULL DEFAULT 'youtube',
  source_url TEXT,
  title TEXT NOT NULL,
  description TEXT,
  thumbnail_url TEXT,
  duration INTEGER,
  uploader TEXT,
  channel TEXT,
  channel_id TEXT,
  channel_url TEXT,
  channel_avatar_url TEXT,
  upload_date TEXT,
  file_path TEXT,
  file_size INTEGER,
  width INTEGER,
  height INTEGER,
  fps REAL,
  vcodec TEXT,
  acodec TEXT,
  format_note TEXT,
  view_count INTEGER,
  like_count INTEGER,
  comment_count INTEGER,
  tags TEXT,
  categories TEXT,
  language TEXT,
  age_limit INTEGER,
  license TEXT,
  cloudflare_uid TEXT,
  cloudflare_playback_hls TEXT,
  cloudflare_playback_dash TEXT,
  cloudflare_thumbnail TEXT,
  mp4_url TEXT,
  cloudflare_stream_id_embed TEXT,
  mp4_url_embed TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  download_progress INTEGER,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Step 2: Copy all data from old table to new table
INSERT INTO videos_new SELECT 
  id, youtube_url, youtube_id, source_type, source_url,
  title, description, thumbnail_url, duration, uploader, channel, 
  channel_id, channel_url, channel_avatar_url, upload_date, file_path, 
  file_size, width, height, fps, vcodec, acodec, format_note, 
  view_count, like_count, comment_count, tags, categories, language, 
  age_limit, license, cloudflare_uid, cloudflare_playback_hls, 
  cloudflare_playback_dash, cloudflare_thumbnail, mp4_url, 
  cloudflare_stream_id_embed, mp4_url_embed, status, download_progress, 
  error_message, created_at, updated_at
FROM videos;

-- Step 3: Drop old table
DROP TABLE videos;

-- Step 4: Rename new table to videos
ALTER TABLE videos_new RENAME TO videos;

-- Step 5: Recreate indexes
CREATE INDEX IF NOT EXISTS idx_videos_source_type ON videos(source_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_videos_youtube_id ON videos(youtube_id) WHERE youtube_id IS NOT NULL;
