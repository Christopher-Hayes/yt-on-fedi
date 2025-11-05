#!/usr/bin/env node

/**
 * Process subtitles and chapters for videos that were already downloaded
 * This is a one-time migration script
 */

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const VIDEOS_DIR = process.env.VIDEOS_DIRECTORY || path.join(process.cwd(), "public", "videos");
const SUBTITLES_DIR = process.env.SUBTITLES_DIRECTORY || path.join(process.cwd(), "public", "subtitles");
const DB_PATH = path.join(process.cwd(), "data", "app.db");

// Ensure subtitles directory exists
if (!fs.existsSync(SUBTITLES_DIR)) {
  fs.mkdirSync(SUBTITLES_DIR, { recursive: true });
}

const db = new Database(DB_PATH);

// Get all videos
const videos = db.prepare("SELECT id, youtube_id FROM videos WHERE status = 'ready' AND youtube_id IS NOT NULL").all();

console.log(`Found ${videos.length} videos to process`);

for (const video of videos) {
  console.log(`\nProcessing video ${video.id}: ${video.youtube_id}`);

  // Find subtitle files for this video
  const files = fs.readdirSync(VIDEOS_DIR);
  const subtitleFiles = files.filter(
    (file) => file.startsWith(video.youtube_id) && file.endsWith(".vtt")
  );

  console.log(`  Found ${subtitleFiles.length} subtitle files`);

  for (const file of subtitleFiles) {
    try {
      // Parse filename to extract language code
      // Format examples: {youtubeId}.{lang}.vtt, {youtubeId}.{lang}-{orig}.vtt
      const parts = file.replace(`${video.youtube_id}.`, "").replace(".vtt", "").split("-");
      const lang = parts[0];

      // Skip if it's a translation subtitle (e.g., "ar-en" means Arabic translated from English)
      if (parts.length > 1) {
        console.log(`  Skipping translated subtitle: ${file}`);
        continue;
      }

      // Move file from videos directory to subtitles directory
      const oldPath = path.join(VIDEOS_DIR, file);
      const newFileName = `${video.youtube_id}.${lang}.vtt`;
      const newPath = path.join(SUBTITLES_DIR, newFileName);

      if (oldPath !== newPath && fs.existsSync(oldPath)) {
        fs.copyFileSync(oldPath, newPath); // Copy instead of rename to be safe
        console.log(`  Copied ${file} -> ${newFileName}`);
      }

      // Get language name (simplified mapping)
      const languageNames = {
        en: "English",
        es: "Spanish",
        fr: "French",
        de: "German",
        ja: "Japanese",
        ko: "Korean",
        zh: "Chinese",
        pt: "Portuguese",
        ru: "Russian",
        ar: "Arabic",
        hi: "Hindi",
        it: "Italian",
        nl: "Dutch",
        pl: "Polish",
        tr: "Turkish",
      };

      const languageName = languageNames[lang] || lang.toUpperCase();
      const relativePath = `/subtitles/${newFileName}`;

      // Check if subtitle already exists in database
      const existing = db.prepare(
        "SELECT id FROM subtitles WHERE video_id = ? AND language = ?"
      ).get(video.id, lang);

      if (existing) {
        console.log(`  Subtitle ${lang} already in database, skipping`);
        continue;
      }

      // Save to database (we can't easily tell if it's auto-generated, so default to 1)
      db.prepare(
        "INSERT INTO subtitles (video_id, language, language_name, file_path, is_auto_generated) VALUES (?, ?, ?, ?, ?)"
      ).run(video.id, lang, languageName, relativePath, 1);

      console.log(`  ✅ Added subtitle: ${lang} (${languageName})`);
    } catch (error) {
      console.error(`  Error processing ${file}:`, error.message);
    }
  }
}

db.close();
console.log("\n✅ Migration complete!");
