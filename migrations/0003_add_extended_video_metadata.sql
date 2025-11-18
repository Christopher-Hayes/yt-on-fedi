-- Migration: Add extended video metadata fields
-- Date: 2025-01-18
-- Description: Adds additional metadata fields from yt-dlp including resolution, codecs, views, likes, tags, etc.

-- Add video quality and technical metadata
ALTER TABLE videos ADD COLUMN width INTEGER;
ALTER TABLE videos ADD COLUMN height INTEGER;
ALTER TABLE videos ADD COLUMN fps REAL;
ALTER TABLE videos ADD COLUMN vcodec TEXT;
ALTER TABLE videos ADD COLUMN acodec TEXT;
ALTER TABLE videos ADD COLUMN format_note TEXT;

-- Add engagement metrics
ALTER TABLE videos ADD COLUMN view_count INTEGER;
ALTER TABLE videos ADD COLUMN like_count INTEGER;
ALTER TABLE videos ADD COLUMN comment_count INTEGER;

-- Add categorization and metadata
ALTER TABLE videos ADD COLUMN tags TEXT; -- JSON array stored as TEXT
ALTER TABLE videos ADD COLUMN categories TEXT; -- JSON array stored as TEXT
ALTER TABLE videos ADD COLUMN language TEXT;
ALTER TABLE videos ADD COLUMN age_limit INTEGER;
ALTER TABLE videos ADD COLUMN license TEXT;
