#!/usr/bin/env node

/**
 * Reset a stuck video back to pending status
 * Usage: node scripts/reset-stuck-video.js <video_id>
 */

const Database = require("better-sqlite3");
const path = require("path");

const DB_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "app.db");

const videoId = process.argv[2];

if (!videoId) {
  console.error("Usage: node scripts/reset-stuck-video.js <video_id>");
  process.exit(1);
}

const db = new Database(DB_PATH);

// Get current video status
const video = db.prepare("SELECT * FROM videos WHERE id = ?").get(videoId);

if (!video) {
  console.error(`Video with ID ${videoId} not found`);
  process.exit(1);
}

console.log("Current video status:");
console.log(`  ID: ${video.id}`);
console.log(`  Title: ${video.title}`);
console.log(`  URL: ${video.youtube_url}`);
console.log(`  Status: ${video.status}`);
if (video.error_message) {
  console.log(`  Error: ${video.error_message}`);
}

// Reset to pending
db.prepare(`
  UPDATE videos 
  SET status = 'pending', error_message = NULL, updated_at = datetime('now')
  WHERE id = ?
`).run(videoId);

console.log("\n✅ Video reset to pending status!");
console.log("You can now retry the video from the admin dashboard.");

db.close();
