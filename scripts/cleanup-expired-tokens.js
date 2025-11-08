#!/usr/bin/env node

/**
 * Cleanup Expired OAuth Tokens
 * 
 * This script deletes expired OAuth tokens from the database to maintain security
 * and reduce data storage. Run this periodically via cron or manually.
 * 
 * Usage:
 *   node scripts/cleanup-expired-tokens.js
 *   
 * Recommended cron schedule (daily at 2 AM):
 *   0 2 * * * cd /path/to/app && node scripts/cleanup-expired-tokens.js
 */

const Database = require("better-sqlite3");
const path = require("node:path");

const DATABASE_PATH =
  process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "app.db");

try {
  const db = new Database(DATABASE_PATH);
  db.pragma("foreign_keys = ON");

  // Delete expired tokens
  const result = db
    .prepare(
      `
    DELETE FROM oauth_tokens
    WHERE expires_at IS NOT NULL 
    AND datetime(expires_at) < datetime('now')
  `,
    )
    .run();

  console.log(
    `✓ Cleanup complete: Deleted ${result.changes} expired OAuth token(s)`,
  );

  // Also log remaining active tokens (without showing sensitive data)
  const activeTokens = db
    .prepare(
      `
    SELECT COUNT(*) as count 
    FROM oauth_tokens 
    WHERE expires_at IS NULL OR datetime(expires_at) >= datetime('now')
  `,
    )
    .get();

  console.log(`  Active tokens remaining: ${activeTokens.count}`);

  db.close();
  process.exit(0);
} catch (error) {
  console.error("✗ Error cleaning up expired tokens:", error.message);
  process.exit(1);
}
