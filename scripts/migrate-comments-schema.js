/**
 * Migration script to add comments-related tables to D1 database
 * Run this once to add the replies, oauth_apps, and oauth_tokens tables
 */

import { createD1Client } from "../util/cloudflareD1.ts";

async function migrate() {
  console.log("Starting comments schema migration...");
  const d1 = createD1Client();

  try {
    // Create replies table
    console.log("Creating replies table...");
    await d1.exec(`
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
      )
    `);
    console.log("✓ replies table created");

    // Create oauth_apps table
    console.log("Creating oauth_apps table...");
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS oauth_apps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        instance_url TEXT NOT NULL UNIQUE,
        client_id TEXT NOT NULL,
        client_secret TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    console.log("✓ oauth_apps table created");

    // Create oauth_tokens table
    console.log("Creating oauth_tokens table...");
    await d1.exec(`
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        oauth_app_id INTEGER NOT NULL,
        access_token TEXT NOT NULL,
        username TEXT NOT NULL,
        instance_url TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT,
        FOREIGN KEY (oauth_app_id) REFERENCES oauth_apps(id) ON DELETE CASCADE
      )
    `);
    console.log("✓ oauth_tokens table created");

    // Create indexes
    console.log("Creating indexes...");
    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_replies_post_id ON replies(post_id)"
    );
    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_replies_ap_id ON replies(ap_id)"
    );
    await d1.exec(
      "CREATE INDEX IF NOT EXISTS idx_oauth_tokens_instance ON oauth_tokens(instance_url, username)"
    );
    console.log("✓ indexes created");

    console.log("\n✅ Migration completed successfully!");
    console.log("\nNew tables:");
    console.log("  - replies");
    console.log("  - oauth_apps");
    console.log("  - oauth_tokens");

  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  }
}

migrate();
