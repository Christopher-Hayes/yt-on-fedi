-- Migration: add emojis_json column to replies
-- Description: store per-reply custom emoji metadata (per-origin) for render-time replacement

ALTER TABLE replies ADD COLUMN emojis_json TEXT;
