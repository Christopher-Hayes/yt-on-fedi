#!/usr/bin/env node

/**
 * Migration script to upload existing local subtitle/caption files to Cloudflare Stream
 *
 * This script:
 * 1. Scans the database for videos with subtitles
 * 2. Uploads local VTT files to Cloudflare Stream
 * 3. Updates the database to reference Cloudflare Stream
 * 4. Optionally deletes local files after successful migration
 *
 * Usage:
 *   pnpm migrate-captions-to-stream [--delete-local]
 *
 * Options:
 *   --delete-local    Delete local VTT files after successful upload
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
const CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;

if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
  console.error("❌ Missing required environment variables:");
  console.error("   CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set");
  process.exit(1);
}

// Database setup
const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "app.db");
const SUBTITLES_DIR =
  process.env.SUBTITLES_DIRECTORY ||
  path.join(__dirname, "..", "public", "subtitles");

const db = new Database(DB_PATH);

/**
 * Upload a caption to Cloudflare Stream
 * Using multipart/form-data as per Cloudflare documentation
 */
async function uploadCaptionToStream(videoUid, language, vttFilePath) {
  const vttContent = fs.readFileSync(vttFilePath);

  // Create multipart form data manually
  const boundary = `----WebKitFormBoundary${Date.now()}${Math.random().toString(36)}`;
  const fileName = path.basename(vttFilePath);

  const formParts = [];

  // Add file part
  formParts.push(
    `--${boundary}\r\n`,
    `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n`,
    `Content-Type: text/vtt\r\n\r\n`,
  );

  const header = Buffer.from(formParts.join(''));
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);

  // Combine all parts
  const body = Buffer.concat([header, vttContent, footer]);

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/stream/${videoUid}/captions/${language}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "Content-Length": body.length.toString(),
      },
      body: body,
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to upload caption: ${response.status} - ${errorText}`);
  }

  const result = await response.json();
  return result.result;
}

async function main() {
  const deleteLocal = process.argv.includes("--delete-local");

  console.log("🚀 Starting caption migration to Cloudflare Stream...\n");

  // Get all videos with Cloudflare UIDs
  const videos = db
    .prepare(
      "SELECT id, youtube_id, cloudflare_uid FROM videos WHERE cloudflare_uid IS NOT NULL",
    )
    .all();

  if (videos.length === 0) {
    console.log("✅ No videos found with Cloudflare UIDs. Nothing to migrate.");
    process.exit(0);
  }

  console.log(`Found ${videos.length} video(s) on Cloudflare Stream\n`);

  let totalSubtitles = 0;
  let successCount = 0;
  let errorCount = 0;
  let skippedCount = 0;
  const migrations = [];

  for (const video of videos) {
    console.log(`📹 Processing video ${video.id} (${video.youtube_id})...`);

    // Get subtitles for this video
    const subtitles = db
      .prepare(
        "SELECT * FROM subtitles WHERE video_id = ? AND file_path NOT LIKE 'cloudflare:%'",
      )
      .all(video.id);

    if (subtitles.length === 0) {
      console.log("   No local subtitles found (already migrated or none available)\n");
      continue;
    }

    totalSubtitles += subtitles.length;

    for (const subtitle of subtitles) {
      const fileName = path.basename(subtitle.file_path);
      const localFilePath = path.join(SUBTITLES_DIR, fileName);

      if (!fs.existsSync(localFilePath)) {
        console.log(`   ⚠️  Skipping ${subtitle.language}: file not found (${fileName})`);
        skippedCount++;
        continue;
      }

      console.log(`   📤 Uploading ${subtitle.language} (${subtitle.language_name})...`);

      try {
        // Upload to Cloudflare Stream
        await uploadCaptionToStream(
          video.cloudflare_uid,
          subtitle.language,
          localFilePath,
        );

        console.log(`      ✓ Uploaded to Cloudflare Stream`);

        // Update database
        db.prepare(
          "UPDATE subtitles SET file_path = ? WHERE id = ?",
        ).run(`cloudflare:${video.cloudflare_uid}:${subtitle.language}`, subtitle.id);

        migrations.push({
          videoId: video.id,
          language: subtitle.language,
          localFilePath,
        });

        successCount++;
      } catch (error) {
        console.error(`      ✗ Failed to upload: ${error.message}`);
        errorCount++;
      }
    }

    console.log("");
  }

  console.log(`📊 Migration Summary:`);
  console.log(`   Total subtitles found: ${totalSubtitles}`);
  console.log(`   ✓ Successfully uploaded: ${successCount}`);
  console.log(`   ✗ Failed: ${errorCount}`);
  console.log(`   ⚠️  Skipped (file not found): ${skippedCount}\n`);

  // Delete local files if requested
  if (deleteLocal && migrations.length > 0) {
    console.log("🗑️  Deleting local subtitle files...\n");

    let deleteCount = 0;

    for (const { localFilePath } of migrations) {
      try {
        fs.unlinkSync(localFilePath);
        console.log(`   ✓ Deleted ${path.basename(localFilePath)}`);
        deleteCount++;
      } catch (error) {
        console.error(
          `   ✗ Failed to delete ${path.basename(localFilePath)}: ${error.message}`,
        );
      }
    }

    console.log(`\n✅ Deleted ${deleteCount} local subtitle file(s)\n`);
  }

  console.log("🎉 Migration complete!\n");

  if (!deleteLocal && migrations.length > 0) {
    console.log(
      "💡 Tip: Run with --delete-local flag to remove local files after migration",
    );
  }

  db.close();
  process.exit(0);
}

main().catch((error) => {
  console.error("❌ Migration failed:", error);
  db.close();
  process.exit(1);
});
