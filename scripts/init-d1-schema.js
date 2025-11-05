#!/usr/bin/env node

/**
 * Initialize Cloudflare D1 Database Schema
 * 
 * This script creates all necessary tables, indexes, and seed data
 * in a Cloudflare D1 database.
 * 
 * Usage:
 *   node scripts/init-d1-schema.js
 * 
 * Environment variables required:
 *   CLOUDFLARE_ACCOUNT_ID
 *   CLOUDFLARE_D1_DATABASE_ID
 *   CLOUDFLARE_API_TOKEN
 */

import { CloudflareD1Client } from "../util/cloudflareD1.ts";

async function initSchema() {
  console.log("🚀 Initializing D1 database schema...\n");

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !databaseId || !apiToken) {
    console.error("❌ Missing required environment variables:");
    console.error("   - CLOUDFLARE_ACCOUNT_ID");
    console.error("   - CLOUDFLARE_D1_DATABASE_ID");
    console.error("   - CLOUDFLARE_API_TOKEN");
    process.exit(1);
  }

  const d1 = new CloudflareD1Client(accountId, databaseId, apiToken, {
    debug: true,
  });

  try {
    // Get database info
    console.log("📊 Fetching database information...");
    const dbInfo = await d1.getDatabaseInfo();
    console.log(`   Database: ${dbInfo.name}`);
    console.log(`   UUID: ${dbInfo.uuid}`);
    console.log(`   Created: ${dbInfo.created_at}`);
    console.log(`   Tables: ${dbInfo.num_tables}\n`);

    // Create tables
    console.log("📋 Creating tables...");

    // Users table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        bio TEXT,
        avatar_url TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    console.log("   ✅ users");

    // Videos table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        youtube_url TEXT NOT NULL,
        youtube_id TEXT NOT NULL UNIQUE,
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
        cloudflare_uid TEXT,
        cloudflare_playback_hls TEXT,
        cloudflare_playback_dash TEXT,
        cloudflare_thumbnail TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        download_progress INTEGER,
        error_message TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    console.log("   ✅ videos");

    // Posts table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        video_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        published_at TEXT,
        ap_id TEXT NOT NULL UNIQUE,
        ap_url TEXT NOT NULL,
        is_published INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
      )
    `);
    console.log("   ✅ posts");

    // Followers table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS followers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id TEXT NOT NULL UNIQUE,
        inbox_url TEXT NOT NULL,
        shared_inbox_url TEXT,
        followed_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    console.log("   ✅ followers");

    // Chapters table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS chapters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        video_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        start_time REAL NOT NULL,
        end_time REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
      )
    `);
    console.log("   ✅ chapters");

    // Subtitles table
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS subtitles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        video_id INTEGER NOT NULL,
        language TEXT NOT NULL,
        language_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        is_auto_generated INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
        UNIQUE(video_id, language)
      )
    `);
    console.log("   ✅ subtitles\n");

    // Create indexes
    console.log("🔍 Creating indexes...");
    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status)",
    );
    console.log("   ✅ idx_videos_status");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_videos_youtube_id ON videos(youtube_id)",
    );
    console.log("   ✅ idx_videos_youtube_id");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_posts_video_id ON posts(video_id)",
    );
    console.log("   ✅ idx_posts_video_id");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(is_published)",
    );
    console.log("   ✅ idx_posts_published");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_followers_actor_id ON followers(actor_id)",
    );
    console.log("   ✅ idx_followers_actor_id");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_chapters_video_id ON chapters(video_id)",
    );
    console.log("   ✅ idx_chapters_video_id");

    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_subtitles_video_id ON subtitles(video_id)",
    );
    console.log("   ✅ idx_subtitles_video_id\n");

    // Seed default user
    console.log("👤 Creating default user...");
    const userCountResult = await d1.query({
      sql: "SELECT COUNT(*) as count FROM users",
    });

    const userCount = userCountResult.results[0]?.count || 0;

    if (userCount === 0) {
      const username = process.env.ACTOR_USERNAME || "videos";
      const displayName = process.env.ACTOR_DISPLAY_NAME || "Video Bot";
      const bio = "Sharing YouTube videos on the fediverse 🎥";

      await d1.query({
        sql: "INSERT INTO users (username, display_name, bio) VALUES (?, ?, ?)",
        params: [username, displayName, bio],
      });

      console.log(`   ✅ Created user: @${username}\n`);
    } else {
      console.log("   ℹ️  User already exists, skipping\n");
    }

    // Final verification
    console.log("✨ Verifying schema...");
    const finalDbInfo = await d1.getDatabaseInfo();
    console.log(`   Total tables: ${finalDbInfo.num_tables}`);
    console.log(`   Database size: ${(finalDbInfo.file_size / 1024).toFixed(2)} KB\n`);

    console.log("✅ Schema initialization complete!\n");
  } catch (error) {
    console.error("❌ Error initializing schema:", error);
    process.exit(1);
  }
}

// Run the script
initSchema();
