-- Migration: Add mp4_url column to videos table
-- Date: 2025-11-08
-- Description: Adds mp4_url column to store Cloudflare Stream MP4 download URL for Mastodon compatibility

-- Add mp4_url column to videos table
ALTER TABLE videos ADD COLUMN mp4_url TEXT;

-- Create index for mp4_url lookups
CREATE INDEX IF NOT EXISTS idx_videos_mp4_url ON videos(mp4_url);
