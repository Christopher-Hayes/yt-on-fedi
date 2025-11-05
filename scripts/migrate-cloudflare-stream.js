#!/usr/bin/env node
/**
 * Migration script to add Cloudflare Stream fields to videos table
 * 
 * This adds:
 * - cloudflare_uid: Cloudflare Stream video UID
 * - cloudflare_playback_hls: HLS playback URL
 * - cloudflare_playback_dash: DASH playback URL
 * - cloudflare_thumbnail: Cloudflare thumbnail URL
 */

import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "app.db");

const db = new Database(DB_PATH);

console.log("🔄 Starting Cloudflare Stream migration...");

try {
  // Add cloudflare_uid column
  try {
    db.exec(`ALTER TABLE videos ADD COLUMN cloudflare_uid TEXT`);
    console.log("✅ Added cloudflare_uid column");
  } catch {
    console.log("ℹ️  cloudflare_uid column already exists");
  }

  // Add cloudflare_playback_hls column
  try {
    db.exec(`ALTER TABLE videos ADD COLUMN cloudflare_playback_hls TEXT`);
    console.log("✅ Added cloudflare_playback_hls column");
  } catch {
    console.log("ℹ️  cloudflare_playback_hls column already exists");
  }

  // Add cloudflare_playback_dash column
  try {
    db.exec(`ALTER TABLE videos ADD COLUMN cloudflare_playback_dash TEXT`);
    console.log("✅ Added cloudflare_playback_dash column");
  } catch {
    console.log("ℹ️  cloudflare_playback_dash column already exists");
  }

  // Add cloudflare_thumbnail column
  try {
    db.exec(`ALTER TABLE videos ADD COLUMN cloudflare_thumbnail TEXT`);
    console.log("✅ Added cloudflare_thumbnail column");
  } catch {
    console.log("ℹ️  cloudflare_thumbnail column already exists");
  }

  // Create index on cloudflare_uid for faster lookups
  try {
    db.exec(`CREATE INDEX IF NOT EXISTS idx_videos_cloudflare_uid ON videos(cloudflare_uid)`);
    console.log("✅ Created index on cloudflare_uid");
  } catch {
    console.log("ℹ️  Index on cloudflare_uid already exists");
  }

  console.log("✅ Migration completed successfully!");
} catch (error) {
  console.error("❌ Migration failed:", error);
  process.exit(1);
} finally {
  db.close();
}
