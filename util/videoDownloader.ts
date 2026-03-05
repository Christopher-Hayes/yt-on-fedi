import youtubedl from "youtube-dl-exec";
import path from "node:path";
import fs from "node:fs";
import { videoQueries, chapterQueries, subtitleQueries } from "./databaseD1";
import {
  uploadAndProcessVideo,
  uploadCaption,
  type CloudflareVideoMetadata,
} from "./cloudflareStream";
import { uploadChannelAvatar } from "./cloudflareR2";

const TEMP_VIDEOS_DIR =
  process.env.TEMP_VIDEOS_DIRECTORY ||
  path.join(process.cwd(), "temp", "videos");
const SUBTITLES_DIR =
  process.env.SUBTITLES_DIRECTORY ||
  path.join(process.cwd(), "public", "subtitles");

// Configure yt-dlp binary path - use system binary instead of bundled one
const ytdlp = youtubedl.create(process.env.YT_DLP_PATH || "yt-dlp");

// Cookie configuration - only one method should be used
const COOKIES_FILE = process.env.YT_DLP_COOKIES;
const COOKIES_BROWSER = process.env.YT_DLP_COOKIES_BROWSER;

// Validate that only one cookie method is configured
if (COOKIES_FILE && COOKIES_BROWSER) {
  throw new Error(
    "Configuration error: Both YT_DLP_COOKIES and YT_DLP_COOKIES_BROWSER are set. Please use only one cookie method.",
  );
}

// Maximum file size for Mastodon video embeds (100 MB)
const MAX_MASTODON_VIDEO_SIZE = 100 * 1024 * 1024;

// Maximum original video size to attempt compression (200 MB)
// Videos larger than this are unlikely to compress below 100 MB at 720p
// Typical compression ratio is 30-40%, so 200 MB * 0.4 = 80 MB (safe margin)
const MAX_ORIGINAL_SIZE_FOR_COMPRESSION = 200 * 1024 * 1024;

/**
 * Get cookie options for yt-dlp
 * Supports either cookies file path or browser cookie extraction
 */
function getCookieOptions(): Record<string, string> {
  if (COOKIES_FILE) {
    // Use cookies from file
    if (!fs.existsSync(COOKIES_FILE)) {
      console.warn(
        `⚠️  Warning: Cookies file not found at ${COOKIES_FILE}. YouTube downloads may fail for age-restricted or bot-protected videos.`,
      );
      return {};
    }
    console.log(`🍪 Using cookies from file: ${COOKIES_FILE}`);
    return { cookies: COOKIES_FILE };
  }

  if (COOKIES_BROWSER) {
    // Use cookies from browser
    console.log(`🍪 Using cookies from browser: ${COOKIES_BROWSER}`);
    return { cookiesFromBrowser: COOKIES_BROWSER };
  }

  // No cookies configured - warn user
  console.warn(
    "⚠️  Warning: No cookie configuration found. Set YT_DLP_COOKIES_BROWSER (recommended) or YT_DLP_COOKIES to avoid YouTube bot detection.",
  );
  return {};
}

interface YouTubeInfo {
  title?: string;
  description?: string;
  thumbnail?: string;
  duration?: number;
  id?: string;
  uploader?: string;
  channel?: string;
  channel_id?: string;
  channel_url?: string;
  upload_date?: string;
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  format?: string;
  format_note?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  tags?: string[];
  categories?: string[];
  language?: string;
  age_limit?: number;
  license?: string;
  chapters?: Array<{
    title: string;
    start_time: number;
    end_time: number;
  }>;
  subtitles?: Record<string, Array<{ ext: string }>>;
  automatic_captions?: Record<string, Array<{ ext: string }>>;
}

// Ensure temp videos and subtitles directories exist
if (!fs.existsSync(TEMP_VIDEOS_DIR)) {
  fs.mkdirSync(TEMP_VIDEOS_DIR, { recursive: true });
}
if (!fs.existsSync(SUBTITLES_DIR)) {
  fs.mkdirSync(SUBTITLES_DIR, { recursive: true });
}

/**
 * Compress video to 720p using ffmpeg for Mastodon embeds
 * Only creates the compressed version if the result is under 100 MB
 *
 * @param inputPath - Path to the original HD video file
 * @param outputPath - Path where the compressed 720p video should be saved
 * @returns Path to the compressed video if successful and under 100 MB, null otherwise
 */
async function compressVideoFor720p(
  inputPath: string,
  outputPath: string,
): Promise<string | null> {
  try {
    console.log("🔄 Compressing video to 720p for Mastodon embed...");

    const { promisify } = await import("node:util");
    const { exec } = await import("node:child_process");
    const execAsync = promisify(exec);

    // Use ffmpeg to compress and resize to 720p
    // -vf scale=-2:720 - Scale to 720p height, width auto (divisible by 2)
    // -c:v libx264 - H.264 codec
    // -preset medium - Balance between encoding speed and compression
    // -crf 23 - Constant Rate Factor (18-28 range, 23 is default, higher = smaller file)
    // -c:a aac - AAC audio codec
    // -b:a 128k - Audio bitrate 128 kbps
    // -movflags +faststart - Enable streaming (moov atom at start)
    const ffmpegCommand = `ffmpeg -i "${inputPath}" -vf "scale=-2:720" -c:v libx264 -preset medium -crf 23 -c:a aac -b:a 128k -movflags +faststart "${outputPath}" -y`;

    await execAsync(ffmpegCommand);

    // Check if file exists and get size
    if (!fs.existsSync(outputPath)) {
      console.log("❌ Compressed video file not created");
      return null;
    }

    const fileSize = fs.statSync(outputPath).size;
    const fileSizeMB = Math.round(fileSize / 1024 / 1024);

    console.log(`✅ Compressed video created: ${fileSizeMB} MB`);

    // Check if under 100 MB limit
    if (fileSize >= MAX_MASTODON_VIDEO_SIZE) {
      console.log(
        `⏭️  Compressed video still too large for Mastodon (${fileSizeMB} MB >= 100 MB), deleting...`,
      );
      fs.unlinkSync(outputPath);
      return null;
    }

    console.log(
      `✅ Compressed video is under 100 MB (${fileSizeMB} MB), will use for Mastodon embeds`,
    );
    return outputPath;
  } catch (error) {
    console.error("Error compressing video:", error);
    // Clean up output file if it exists
    if (fs.existsSync(outputPath)) {
      try {
        fs.unlinkSync(outputPath);
      } catch (_cleanupError) {
        // Ignore cleanup errors
      }
    }
    return null;
  }
}

/**
 * Extract YouTube video ID from various URL formats
 */
export function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/,
    /youtube\.com\/embed\/([^&\n?#]+)/,
    /youtube\.com\/v\/([^&\n?#]+)/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Validate if a URL is a valid YouTube URL
 */
export function isValidYouTubeUrl(url: string): boolean {
  return extractYouTubeId(url) !== null;
}

/**
 * Fetch video metadata from YouTube without downloading
 */
export async function fetchVideoMetadata(youtubeUrl: string) {
  try {
    const options = {
      dumpSingleJson: true,
      noCheckCertificates: true,
      noWarnings: true,
      preferFreeFormats: true,
      addHeader: ["referer:youtube.com", "user-agent:googlebot"],
      ...getCookieOptions(),
    } as Record<string, unknown>;

    const info = (await ytdlp(youtubeUrl, options)) as unknown as YouTubeInfo;

    return {
      title: info.title || "Untitled Video",
      description: info.description || null,
      thumbnail: info.thumbnail || null,
      duration: info.duration || null,
      youtubeId: info.id || extractYouTubeId(youtubeUrl),
      uploader: info.uploader || info.channel || null,
      channel: info.channel || info.uploader || null,
      channelId: info.channel_id || null,
      channelUrl: info.channel_url || null,
      uploadDate: info.upload_date || null,
      width: info.width || null,
      height: info.height || null,
      fps: info.fps || null,
      vcodec: info.vcodec || null,
      acodec: info.acodec || null,
      formatNote: info.format_note || null,
      viewCount: info.view_count || null,
      likeCount: info.like_count || null,
      commentCount: info.comment_count || null,
      tags: info.tags ? JSON.stringify(info.tags) : null,
      categories: info.categories ? JSON.stringify(info.categories) : null,
      language: info.language || null,
      ageLimit: info.age_limit || null,
      license: info.license || null,
      chapters: info.chapters || null,
    };
  } catch (error) {
    console.error("Error fetching video metadata:", error);
    throw new Error("Failed to fetch video metadata from YouTube");
  }
}

/**
 * Download channel avatar/thumbnail using yt-dlp and upload to R2
 * Returns the public URL to the avatar in R2
 */
export async function downloadChannelAvatar(
  channelUrl: string,
  channelId: string,
): Promise<string | null> {
  const tempAvatarDir = path.join(TEMP_VIDEOS_DIR, "avatars");

  try {
    // Create temporary directory for avatar download
    if (!fs.existsSync(tempAvatarDir)) {
      fs.mkdirSync(tempAvatarDir, { recursive: true });
    }

    const outputTemplate = path.join(tempAvatarDir, `${channelId}.%(ext)s`);

    // Download the channel avatar to temp directory
    await ytdlp(channelUrl, {
      writeThumbnail: true,
      skipDownload: true,
      playlistItems: "0",
      output: outputTemplate,
      noCheckCertificates: true,
      noWarnings: true,
      ...getCookieOptions(),
    } as Record<string, unknown>);

    // Find the downloaded avatar file
    const files = fs.readdirSync(tempAvatarDir);
    const avatarFile = files.find((file) => file.startsWith(channelId));

    if (!avatarFile) {
      console.warn(`No avatar file found for channel ${channelId}`);
      return null;
    }

    const localFilePath = path.join(tempAvatarDir, avatarFile);

    // Upload to Cloudflare R2
    const r2Url = await uploadChannelAvatar(localFilePath, channelId);

    // Clean up temporary file
    try {
      fs.unlinkSync(localFilePath);
    } catch (cleanupError) {
      console.warn(
        `Failed to delete temporary avatar file: ${localFilePath}`,
        cleanupError,
      );
    }

    return r2Url;
  } catch (error) {
    console.error("Error downloading channel avatar:", error);

    // Clean up temp directory on error
    try {
      const files = fs.readdirSync(tempAvatarDir);
      for (const file of files) {
        if (file.startsWith(channelId)) {
          fs.unlinkSync(path.join(tempAvatarDir, file));
        }
      }
    } catch (_cleanupError) {
      // Ignore cleanup errors
    }

    return null;
  }
}

/**
 * Process downloaded subtitle files and upload to Cloudflare Stream
 * Also saves metadata to database for tracking
 */
async function processSubtitles(
  videoId: number,
  youtubeId: string,
  cloudflareUid: string,
): Promise<void> {
  try {
    // Look for subtitle files in the temp videos directory (where yt-dlp saves them)
    const files = fs.readdirSync(TEMP_VIDEOS_DIR);
    const subtitleFiles = files.filter(
      (file) => file.startsWith(youtubeId) && file.endsWith(".vtt"),
    );

    for (const file of subtitleFiles) {
      // Parse filename to extract language code
      // Format examples: {youtubeId}.{lang}.vtt, {youtubeId}.{lang}-{orig}.vtt
      const parts = file
        .replace(`${youtubeId}.`, "")
        .replace(".vtt", "")
        .split("-");
      const lang = parts[0];

      // Skip if it's a translated subtitle (e.g., "ar-en" means Arabic translated from English)
      // or complex language codes like "pt-PT", "zh-Hans"
      if (parts.length > 1 || lang.includes(".")) {
        console.log(`Skipping translated/complex subtitle: ${file}`);
        continue;
      }

      const isAutoGenerated = file.includes("auto");
      const vttFilePath = path.join(TEMP_VIDEOS_DIR, file);

      try {
        // Upload to Cloudflare Stream
        const caption = await uploadCaption(cloudflareUid, lang, vttFilePath);
        console.log(
          `✅ Uploaded caption to Cloudflare Stream: ${lang} (${caption.label})`,
        );

        // Save to database for reference (even though we'll fetch from Stream)
        // This helps us track which captions are available without API calls
        await subtitleQueries.create.run(
          videoId,
          lang,
          caption.label,
          `cloudflare:${cloudflareUid}:${lang}`, // Store reference to Cloudflare Stream
          isAutoGenerated ? 1 : 0,
        );

        console.log(`✅ Saved caption metadata: ${lang} (${caption.label})`);
      } catch (uploadError) {
        console.error(`Failed to upload caption ${lang}:`, uploadError);
        // Continue with other captions even if one fails
      }

      // Clean up temporary VTT file
      try {
        fs.unlinkSync(vttFilePath);
      } catch (_cleanupError) {
        console.warn(`Failed to delete temporary caption file: ${vttFilePath}`);
      }
    }
  } catch (error) {
    console.error(`Error processing subtitles for video ${videoId}:`, error);
    // Don't throw - subtitles are optional
  }
}

/**
 * Save chapters to database from metadata
 */
async function saveChapters(
  videoId: number,
  chapters: YouTubeInfo["chapters"],
): Promise<void> {
  try {
    if (!chapters || chapters.length === 0) {
      return;
    }

    // Clear existing chapters
    await chapterQueries.deleteByVideoId.run(videoId);

    // Insert new chapters
    for (const chapter of chapters) {
      await chapterQueries.create.run(
        videoId,
        chapter.title,
        chapter.start_time,
        chapter.end_time,
      );
    }

    console.log(`✅ Saved ${chapters.length} chapters for video ${videoId}`);
  } catch (error) {
    console.error(`Error saving chapters for video ${videoId}:`, error);
    // Don't throw - chapters are optional
  }
}

/**
 * Download video from YouTube and upload to Cloudflare Stream
 */
export async function downloadVideo(
  videoId: number,
  youtubeUrl: string,
  youtubeId: string,
): Promise<void> {
  let tempFilePath: string | null = null;

  try {
    // Update status to downloading
    await videoQueries.updateStatus.run("downloading", null, videoId);
    await videoQueries.updateProgress.run(0, videoId);

    const outputPath = path.join(TEMP_VIDEOS_DIR, `${youtubeId}.mp4`);
    tempFilePath = outputPath;

    // Delete existing file if it exists to ensure fresh download with progress
    if (fs.existsSync(outputPath)) {
      fs.unlinkSync(outputPath);
    }

    // Download video with optimal settings for web playback
    // Limit to 1440p to balance quality and file size
    const downloadOptions = {
      output: outputPath,
      format:
        "bestvideo[ext=mp4][height<=1440]+bestaudio[ext=m4a]/best[ext=mp4][height<=1440]/best",
      mergeOutputFormat: "mp4",
      noCheckCertificates: true,
      noWarnings: true,
      addHeader: [
        "referer:youtube.com",
        "user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      ],
      ...getCookieOptions(),
      // Download subtitles (English only to avoid rate limits)
      writeSubs: true,
      writeAutoSubs: true,
      subFormat: "vtt",
      subLangs: "en",
      convertSubs: "vtt",
      // Enable progress output - use string flag for better compatibility
      newline: true,
    } as Record<string, unknown>;

    // Use .exec() to get the subprocess for progress tracking
    const subprocess = ytdlp.exec(youtubeUrl, downloadOptions);

    let lastProgress = 0;
    let progressBuffer = "";
    // Throttle D1 progress updates: only write every 5% to avoid hammering the API
    const PROGRESS_UPDATE_INTERVAL = 5;

    function maybeUpdateProgress(rawPercent: number) {
      const progress = Math.floor(rawPercent);
      const bucket =
        Math.floor(progress / PROGRESS_UPDATE_INTERVAL) *
        PROGRESS_UPDATE_INTERVAL;
      if (bucket !== lastProgress && progress >= 0 && progress <= 100) {
        lastProgress = bucket;
        videoQueries.updateProgress
          .run(Math.floor(bucket * 0.2), videoId)
          .catch((err: unknown) => console.warn("[progress update]", err));
      }
    }

    // Parse stdout for progress
    subprocess.stdout?.on("data", (data: Buffer) => {
      const output = data.toString();

      progressBuffer += output;
      const lines = progressBuffer.split("\n");
      progressBuffer = lines.pop() || ""; // Keep incomplete line in buffer

      for (const line of lines) {
        // Parse progress from yt-dlp output
        // Example: [download]  45.2% of 123.45MiB at 1.23MiB/s ETA 00:30
        const progressMatch = line.match(/\[download\]\s+(\d+\.?\d*)%/);
        if (progressMatch) {
          maybeUpdateProgress(Number.parseFloat(progressMatch[1]));
        }
      }
    });

    // Also check stderr for progress (yt-dlp outputs to stderr by default)
    subprocess.stderr?.on("data", (data: Buffer) => {
      const output = data.toString();

      for (const line of output.split("\n")) {
        const progressMatch = line.match(/\[download\]\s+(\d+\.?\d*)%/);
        if (progressMatch) {
          maybeUpdateProgress(Number.parseFloat(progressMatch[1]));
        }
      }
    });

    // Wait for download to complete
    await subprocess;

    console.log(`✅ Downloaded video to temporary location: ${outputPath}`);

    // Update status to processing (uploading to Cloudflare)
    await videoQueries.updateStatus.run("processing", null, videoId);
    await videoQueries.updateProgress.run(20, videoId);

    // Fetch video metadata to get the title for naming
    const videoMetadata = await fetchVideoMetadata(youtubeUrl);
    const videoTitle = videoMetadata.title || "Untitled Video";

    // Upload HD version to Cloudflare Stream (includes TUS upload + Cloudflare processing)
    console.log("📤 Uploading HD video to Cloudflare Stream...");
    const cloudflareMetadata = await uploadAndProcessVideo(
      outputPath,
      {
        name: `${videoTitle} (HD)`,
        youtubeId,
        youtubeUrl,
      },
      (progress, stage) => {
        // HD upload + processing is 30% of total progress (20-50%)
        const totalProgress = 20 + Math.floor(progress * 0.3);
        // Note: Fire and forget - don't await to avoid blocking progress updates
        videoQueries.updateProgress
          .run(totalProgress, videoId)
          .catch(console.error);
        console.log(`HD ${stage}: ${progress}% (total: ${totalProgress}%)`);
      },
    );

    console.log(
      `✅ HD video uploaded to Cloudflare Stream: ${cloudflareMetadata.uid}`,
    );

    // Create MP4 download for the HD version
    console.log("📦 Creating MP4 download for HD video...");
    const { createMp4Download } = await import("./cloudflareStream");
    const hdMp4Url = await createMp4Download(cloudflareMetadata.uid);
    console.log(`✅ HD MP4 download available at: ${hdMp4Url}`);

    // Update progress after HD upload complete (50%)
    await videoQueries.updateProgress.run(50, videoId);

    // Get file size of original HD video to determine if compression is worthwhile
    const originalFileSize = fs.statSync(outputPath).size;
    const originalFileSizeMB = Math.round(originalFileSize / 1024 / 1024);
    console.log(`📊 Original HD video size: ${originalFileSizeMB} MB`);

    // Try to create 720p compressed version for Mastodon embeds
    // Skip compression if original file is too large (unlikely to compress below 100 MB)
    const compressed720pPath = path.join(
      TEMP_VIDEOS_DIR,
      `${youtubeId}_720p.mp4`,
    );
    let compressedVideoPath: string | null = null;

    if (originalFileSize > MAX_ORIGINAL_SIZE_FOR_COMPRESSION) {
      const maxSizeMB = Math.round(
        MAX_ORIGINAL_SIZE_FOR_COMPRESSION / 1024 / 1024,
      );
      console.log(
        `⏭️  Skipping 720p compression: original file (${originalFileSizeMB} MB) exceeds threshold (${maxSizeMB} MB)`,
      );
      console.log(
        `   Videos larger than ${maxSizeMB} MB are unlikely to compress below 100 MB at 720p`,
      );
    } else {
      console.log(
        `🔄 Original file size (${originalFileSizeMB} MB) is within compression threshold, attempting 720p compression...`,
      );
      compressedVideoPath = await compressVideoFor720p(
        outputPath,
        compressed720pPath,
      );
    }

    let embedCloudflareUid: string | null = null;
    let embedMp4Url: string | null = null;

    if (compressedVideoPath) {
      try {
        console.log("📤 Uploading 720p embed video to Cloudflare Stream...");
        const embedCloudflareMetadata = await uploadAndProcessVideo(
          compressedVideoPath,
          {
            name: `${videoTitle} (720p Embed)`,
            youtubeId: `${youtubeId}_embed`,
            youtubeUrl,
          },
          (progress, stage) => {
            // Embed upload + processing is 20% of total progress (50-70%)
            const totalProgress = 50 + Math.floor(progress * 0.2);
            // Note: Fire and forget - don't await to avoid blocking progress updates
            videoQueries.updateProgress
              .run(totalProgress, videoId)
              .catch(console.error);
            console.log(
              `720p Embed ${stage}: ${progress}% (total: ${totalProgress}%)`,
            );
          },
        );

        embedCloudflareUid = embedCloudflareMetadata.uid;
        console.log(
          `✅ 720p embed video uploaded to Cloudflare Stream: ${embedCloudflareUid}`,
        );

        // Create MP4 download for the 720p embed version only
        console.log("📦 Creating MP4 download for 720p embed video...");
        const { createMp4Download } = await import("./cloudflareStream");
        embedMp4Url = await createMp4Download(embedCloudflareUid);
        console.log(`✅ MP4 download available at: ${embedMp4Url}`);

        // Clean up compressed video file
        if (fs.existsSync(compressedVideoPath)) {
          fs.unlinkSync(compressedVideoPath);
          console.log(
            `🗑️ Deleted temporary compressed file: ${compressedVideoPath}`,
          );
        }
      } catch (embedError) {
        console.error(
          "Error uploading 720p embed video, continuing without it:",
          embedError,
        );
        // Clean up compressed video file on error
        if (fs.existsSync(compressedVideoPath)) {
          try {
            fs.unlinkSync(compressedVideoPath);
          } catch (_cleanupError) {
            // Ignore cleanup errors
          }
        }
      }
    } else {
      console.log(
        "⏭️  Skipping 720p embed video creation (compression failed or too large)",
      );
    }

    // Update progress after embed processing complete (70%)
    await videoQueries.updateProgress.run(70, videoId);

    // Process and upload subtitle files to Cloudflare Stream (15% of progress)
    console.log("📝 Processing and uploading subtitles...");
    await processSubtitles(videoId, youtubeId, cloudflareMetadata.uid);
    await videoQueries.updateProgress.run(85, videoId);
    console.log(`✅ Subtitles processed`);

    await videoQueries.updateProgress.run(90, videoId);

    // Update database with Cloudflare Stream info (HD version)
    await videoQueries.updateCloudflareInfo.run(
      cloudflareMetadata.uid,
      cloudflareMetadata.playbackHls,
      cloudflareMetadata.playbackDash,
      cloudflareMetadata.thumbnail,
      videoId,
    );

    // Update database with MP4 download URL (HD version)
    await videoQueries.updateMp4Url.run(hdMp4Url, videoId);
    console.log(`✅ Stored HD MP4 download URL`);

    // Update database with embed video info (720p version for Mastodon)
    if (embedCloudflareUid && embedMp4Url) {
      await videoQueries.updateEmbedVideoInfo.run(
        embedCloudflareUid,
        embedMp4Url,
        videoId,
      );
      console.log(`✅ Stored embed video info for Mastodon embeds`);
    }

    // Update database with file size (HD version) - use previously calculated value
    await videoQueries.updateFileSize.run(originalFileSize, videoId);
    console.log(`✅ Stored HD file size: ${originalFileSizeMB} MB`);

    await videoQueries.updateProgress.run(100, videoId);

    // Clean up temporary file
    if (fs.existsSync(outputPath)) {
      fs.unlinkSync(outputPath);
      console.log(`🗑️ Deleted temporary file: ${outputPath}`);
    }
  } catch (error) {
    console.error(`Error downloading video ${videoId}:`, error);

    // Extract the most useful error message from execa/yt-dlp errors.
    // execa errors carry `stderr` and `stdout` with the actual yt-dlp output.
    let errorMessage = error instanceof Error ? error.message : "Unknown error";
    if (error && typeof error === "object") {
      const execaError = error as {
        stderr?: string;
        stdout?: string;
        shortMessage?: string;
      };
      const ytdlpOutput = (execaError.stderr || execaError.stdout || "").trim();
      if (ytdlpOutput) {
        // Take the last 1000 chars to stay within DB limits while capturing the actual error
        const trimmed = ytdlpOutput.slice(-1000);
        errorMessage = `yt-dlp error:\n${trimmed}`;
        console.error(`yt-dlp output:\n${ytdlpOutput}`);
      }
    }

    await videoQueries.updateStatus.run("error", errorMessage, videoId);

    // Clean up temporary file on error
    if (tempFilePath && fs.existsSync(tempFilePath)) {
      try {
        fs.unlinkSync(tempFilePath);
        console.log(`🗑️ Cleaned up temporary file after error: ${tempFilePath}`);
      } catch (cleanupError) {
        console.error("Error cleaning up temporary file:", cleanupError);
      }
    }

    throw error;
  }
}

/**
 * Process a new video: fetch metadata and start download
 */
export async function processVideo(videoId: number, youtubeUrl: string) {
  try {
    // Mark as processing
    await videoQueries.updateStatus.run("processing", null, videoId);

    // Fetch metadata first
    const metadata = await fetchVideoMetadata(youtubeUrl);

    // Download channel avatar if we have a channel URL
    let channelAvatarUrl: string | null = null;
    if (metadata.channelUrl && metadata.channelId) {
      channelAvatarUrl = await downloadChannelAvatar(
        metadata.channelUrl,
        metadata.channelId,
      );
    }

    // Update video with metadata
    const params = [
      metadata.title,
      metadata.description,
      metadata.thumbnail,
      metadata.duration,
      metadata.uploader,
      metadata.channel,
      metadata.channelId,
      metadata.channelUrl,
      channelAvatarUrl,
      metadata.uploadDate,
      metadata.width,
      metadata.height,
      metadata.fps,
      metadata.vcodec,
      metadata.acodec,
      metadata.formatNote,
      metadata.viewCount,
      metadata.likeCount,
      metadata.commentCount,
      metadata.tags,
      metadata.categories,
      metadata.language,
      metadata.ageLimit,
      metadata.license,
      videoId,
    ];
    console.log(`Updating metadata with ${params.length} parameters`);
    await videoQueries.updateMetadata.run(...params);

    // Save chapters if available
    if (metadata.chapters) {
      await saveChapters(videoId, metadata.chapters);
    }

    // Start download
    await downloadVideo(
      videoId,
      youtubeUrl,
      metadata.youtubeId || String(videoId),
    );
  } catch (error) {
    console.error(`Error processing video ${videoId}:`, error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    await videoQueries.updateStatus.run("error", errorMessage, videoId);
    // Don't re-throw - we've already handled the error by updating the database
  }
}

/**
 * Delete video from Cloudflare Stream (both HD and embed versions)
 * Note: Local file deletion is no longer needed since videos are stored in Cloudflare
 */
export async function deleteVideoFile(
  cloudflareUid: string | null,
  cloudflareUidEmbed: string | null = null,
): Promise<void> {
  const { deleteVideo } = await import("./cloudflareStream");

  // Delete HD version
  try {
    if (!cloudflareUid) {
      console.log("No Cloudflare UID provided, skipping HD video deletion");
    } else {
      await deleteVideo(cloudflareUid);
      console.log(`Deleted HD video from Cloudflare Stream: ${cloudflareUid}`);
    }
  } catch (error) {
    console.error(
      `Error deleting HD video from Cloudflare Stream ${cloudflareUid}:`,
      error,
    );
    // Don't throw - continue to try deleting embed version
  }

  // Delete embed version (720p for Mastodon)
  try {
    if (!cloudflareUidEmbed) {
      console.log(
        "No embed Cloudflare UID provided, skipping embed video deletion",
      );
    } else {
      await deleteVideo(cloudflareUidEmbed);
      console.log(
        `Deleted embed video from Cloudflare Stream: ${cloudflareUidEmbed}`,
      );
    }
  } catch (error) {
    console.error(
      `Error deleting embed video from Cloudflare Stream ${cloudflareUidEmbed}:`,
      error,
    );
    // Don't throw - allow the database deletion to proceed even if Cloudflare deletion fails
  }
}

/**
 * Get video file size in human-readable format
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Math.round((bytes / k ** i) * 100) / 100} ${sizes[i]}`;
}

/**
 * Format duration in seconds to HH:MM:SS
 */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}
