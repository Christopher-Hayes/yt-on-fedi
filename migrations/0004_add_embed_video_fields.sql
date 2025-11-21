-- Add fields for separate 720p video version for Mastodon embeds
-- Migration: 0004_add_embed_video_fields.sql
-- Created: 2025-11-21

ALTER TABLE videos ADD COLUMN cloudflare_stream_id_embed TEXT;
ALTER TABLE videos ADD COLUMN mp4_url_embed TEXT;
