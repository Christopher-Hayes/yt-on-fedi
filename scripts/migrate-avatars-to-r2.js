#!/usr/bin/env node

/**
 * Migration script to upload existing local avatar files to Cloudflare R2
 *
 * This script:
 * 1. Scans the public/avatars directory for existing avatar files
 * 2. Uploads them to Cloudflare R2
 * 3. Updates the database to use R2 URLs instead of local paths
 * 4. Optionally deletes local files after successful migration
 *
 * Usage:
 *   pnpm migrate-avatars-to-r2 [--delete-local]
 *
 * Options:
 *   --delete-local    Delete local avatar files after successful upload
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Cloudflare configuration
const CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const R2_BUCKET_NAME = process.env.CLOUDFLARE_R2_BUCKET_NAME || "yt-on-fedi-assets";
const R2_PUBLIC_URL = process.env.CLOUDFLARE_R2_PUBLIC_URL;

if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
  console.error("❌ Missing required environment variables:");
  console.error("   CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set");
  process.exit(1);
}

// Database setup
const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "app.db");
const db = new Database(DB_PATH);

/**
 * Upload a file to R2
 */
async function uploadToR2(localFilePath, r2Key, contentType) {
  const fileBuffer = fs.readFileSync(localFilePath);

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${R2_BUCKET_NAME}/objects/${r2Key}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
        "Content-Type": contentType,
        "Content-Length": fileBuffer.length.toString(),
      },
      body: new Uint8Array(fileBuffer),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to upload to R2: ${response.status} - ${errorText}`);
  }

  // Return the public URL
  if (R2_PUBLIC_URL) {
    return `${R2_PUBLIC_URL}/${r2Key}`;
  }
  return `https://${R2_BUCKET_NAME}.${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${r2Key}`;
}

/**
 * Get content type from file extension
 */
function getContentType(ext) {
  const contentTypes = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
  };
  return contentTypes[ext.toLowerCase()] || "application/octet-stream";
}

async function main() {

  const avatarsDir = path.join(__dirname, "..", "public", "avatars");
  const deleteLocal = process.argv.includes("--delete-local");

  console.log("🚀 Starting avatar migration to Cloudflare R2...\n");
  console.log(`   Bucket: ${R2_BUCKET_NAME}\n`);

  // Check if avatars directory exists
  if (!fs.existsSync(avatarsDir)) {
    console.log("✅ No local avatars directory found. Nothing to migrate.");
    process.exit(0);
  }

  // Get all avatar files
  const avatarFiles = fs.readdirSync(avatarsDir).filter((file) => {
    const ext = path.extname(file).toLowerCase();
    return [".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext);
  });

  if (avatarFiles.length === 0) {
    console.log("✅ No avatar files found. Nothing to migrate.");
    process.exit(0);
  }

  console.log(`Found ${avatarFiles.length} avatar file(s) to migrate:\n`);

  let successCount = 0;
  let errorCount = 0;
  const migrations = [];

  // Process each avatar file
  for (const file of avatarFiles) {
    const channelId = path.basename(file, path.extname(file));
    const localFilePath = path.join(avatarsDir, file);
    const ext = path.extname(file);

    console.log(`📤 Uploading ${file}...`);

    try {
      // Upload to R2
      const r2Key = `avatars/${channelId}${ext}`;
      const contentType = getContentType(ext);
      const r2Url = await uploadToR2(localFilePath, r2Key, contentType);

      console.log(`   ✓ Uploaded to: ${r2Url}`);

      // Track migration for database update
      migrations.push({
        channelId,
        r2Url,
        localFilePath,
      });

      successCount++;
    } catch (error) {
      console.error(`   ✗ Failed to upload ${file}:`, error.message);
      errorCount++;
    }
  }

  console.log(`\n📊 Upload Summary:`);
  console.log(`   ✓ Successful: ${successCount}`);
  console.log(`   ✗ Failed: ${errorCount}\n`);

  // Update database
  if (migrations.length > 0) {
    console.log("📝 Updating database with R2 URLs...\n");

    let dbUpdateCount = 0;

    for (const { channelId, r2Url } of migrations) {
      try {
        // Find videos with this channel_id and update their avatar URLs
        const videos = db
          .prepare("SELECT id, channel_id FROM videos WHERE channel_id = ?")
          .all(channelId);

        for (const video of videos) {
          db.prepare("UPDATE videos SET channel_avatar_url = ? WHERE id = ?").run(
            r2Url,
            video.id,
          );
          dbUpdateCount++;
        }

        if (videos.length > 0) {
          console.log(
            `   ✓ Updated ${videos.length} video(s) for channel ${channelId}`,
          );
        }
      } catch (error) {
        console.error(
          `   ✗ Failed to update database for channel ${channelId}:`,
          error.message,
        );
      }
    }

    console.log(`\n✅ Updated ${dbUpdateCount} video record(s) in database\n`);
  }

  // Delete local files if requested
  if (deleteLocal && migrations.length > 0) {
    console.log("🗑️  Deleting local avatar files...\n");

    let deleteCount = 0;

    for (const { localFilePath } of migrations) {
      try {
        fs.unlinkSync(localFilePath);
        console.log(`   ✓ Deleted ${path.basename(localFilePath)}`);
        deleteCount++;
      } catch (error) {
        console.error(
          `   ✗ Failed to delete ${path.basename(localFilePath)}:`,
          error.message,
        );
      }
    }

    console.log(`\n✅ Deleted ${deleteCount} local avatar file(s)\n`);
  }

  console.log("🎉 Migration complete!\n");

  if (!deleteLocal) {
    console.log(
      "💡 Tip: Run with --delete-local flag to remove local files after migration",
    );
  }

  process.exit(0);
}

main().catch((error) => {
  console.error("❌ Migration failed:", error);
  process.exit(1);
});
