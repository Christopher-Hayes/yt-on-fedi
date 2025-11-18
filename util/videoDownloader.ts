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

// Browser to extract cookies from (chrome, firefox, edge, etc.)
const COOKIES_BROWSER = process.env.YT_DLP_COOKIES_BROWSER || "firefox";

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
      cookiesFromBrowser: COOKIES_BROWSER,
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
      cookiesFromBrowser: COOKIES_BROWSER,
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
    // Limit to 1080p to balance quality and file size
    const downloadOptions = {
      output: outputPath,
      format:
        "bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4][height<=1080]/best",
      mergeOutputFormat: "mp4",
      noCheckCertificates: true,
      noWarnings: true,
      addHeader: ["referer:youtube.com", "user-agent:googlebot"],
      cookiesFromBrowser: COOKIES_BROWSER,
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
          const progress = Math.floor(Number.parseFloat(progressMatch[1]));

          // Only update if progress changed by at least 1%
          // Download is 20% of total progress (0-20%)
          if (progress !== lastProgress && progress >= 0 && progress <= 100) {
            lastProgress = progress;
            // Note: Fire and forget - don't await to avoid blocking progress updates
            videoQueries.updateProgress
              .run(Math.floor(progress * 0.2), videoId)
              .catch(console.error);
          }
        }
      }
    });

    // Also check stderr for progress (yt-dlp outputs to stderr by default)
    subprocess.stderr?.on("data", (data: Buffer) => {
      const output = data.toString();

      const lines = output.split("\n");

      for (const line of lines) {
        const progressMatch = line.match(/\[download\]\s+(\d+\.?\d*)%/);
        if (progressMatch) {
          const progress = Math.floor(Number.parseFloat(progressMatch[1]));

          if (progress !== lastProgress && progress >= 0 && progress <= 100) {
            lastProgress = progress;
            // Download is 20% of total progress (0-20%)
            // Note: Fire and forget - don't await to avoid blocking progress updates
            videoQueries.updateProgress
              .run(Math.floor(progress * 0.2), videoId)
              .catch(console.error);
          }
        }
      }
    });

    // Wait for download to complete
    await subprocess;

    console.log(`✅ Downloaded video to temporary location: ${outputPath}`);

    // Update status to processing (uploading to Cloudflare)
    await videoQueries.updateStatus.run("processing", null, videoId);
    await videoQueries.updateProgress.run(20, videoId);

    // Upload to Cloudflare Stream (includes TUS upload + Cloudflare processing)
    console.log("📤 Uploading video to Cloudflare Stream...");
    const cloudflareMetadata = await uploadAndProcessVideo(
      outputPath,
      {
        youtubeId,
        youtubeUrl,
      },
      (progress, stage) => {
        // Upload + processing is 60% of total progress (20-80%)
        const totalProgress = 20 + Math.floor(progress * 0.6);
        // Note: Fire and forget - don't await to avoid blocking progress updates
        videoQueries.updateProgress
          .run(totalProgress, videoId)
          .catch(console.error);
        console.log(`${stage}: ${progress}% (total: ${totalProgress}%)`);
      },
    );

    console.log(
      `✅ Video uploaded to Cloudflare Stream: ${cloudflareMetadata.uid}`,
    );

    // Update progress after upload complete (80%)
    await videoQueries.updateProgress.run(80, videoId);

    // Process and upload subtitle files to Cloudflare Stream (10% of progress)
    console.log("📝 Processing and uploading subtitles...");
    await processSubtitles(videoId, youtubeId, cloudflareMetadata.uid);
    await videoQueries.updateProgress.run(90, videoId);
    console.log(`✅ Subtitles processed`);

    // Check file size before creating MP4 download
    // Only create MP4 download if video is under 100 MB (for Mastodon compatibility)
    const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100 MB in bytes
    const fileSize = fs.statSync(outputPath).size;
    const fileSizeMB = Math.round(fileSize / 1024 / 1024);

    let mp4Url: string | null = null;

    if (fileSize < MAX_VIDEO_SIZE) {
      // Create MP4 download for Mastodon compatibility (10% of progress)
      console.log(
        `📦 Creating MP4 download for federated posts (${fileSizeMB} MB)...`,
      );
      const { createMp4Download } = await import("./cloudflareStream");
      mp4Url = await createMp4Download(cloudflareMetadata.uid);
      console.log(`✅ MP4 download available at: ${mp4Url}`);
    } else {
      console.log(
        `⏭️  Skipping MP4 download creation - video too large for Mastodon (${fileSizeMB} MB >= 100 MB)`,
      );
    }

    await videoQueries.updateProgress.run(100, videoId);

    // Update database with Cloudflare Stream info
    await videoQueries.updateCloudflareInfo.run(
      cloudflareMetadata.uid,
      cloudflareMetadata.playbackHls,
      cloudflareMetadata.playbackDash,
      cloudflareMetadata.thumbnail,
      videoId,
    );

    // Update database with MP4 URL (null if video is too large)
    await videoQueries.updateMp4Url.run(mp4Url, videoId);

    // Update database with file size
    await videoQueries.updateFileSize.run(fileSize, videoId);
    console.log(`✅ Stored file size: ${fileSizeMB} MB`);

    // Clean up temporary file
    if (fs.existsSync(outputPath)) {
      fs.unlinkSync(outputPath);
      console.log(`🗑️ Deleted temporary file: ${outputPath}`);
    }
  } catch (error) {
    console.error(`Error downloading video ${videoId}:`, error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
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
 * Delete video from Cloudflare Stream
 * Note: Local file deletion is no longer needed since videos are stored in Cloudflare
 */
export async function deleteVideoFile(
  cloudflareUid: string | null,
): Promise<void> {
  try {
    if (!cloudflareUid) {
      console.log("No Cloudflare UID provided, skipping video deletion");
      return;
    }

    // Delete from Cloudflare Stream
    const { deleteVideo } = await import("./cloudflareStream");
    await deleteVideo(cloudflareUid);
    console.log(`Deleted video from Cloudflare Stream: ${cloudflareUid}`);
  } catch (error) {
    console.error(
      `Error deleting video from Cloudflare Stream ${cloudflareUid}:`,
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
