import youtubedl from "youtube-dl-exec";
import path from "node:path";
import fs from "node:fs";
import { videoQueries } from "./database";

const VIDEOS_DIR =
  process.env.VIDEOS_DIRECTORY || path.join(process.cwd(), "public", "videos");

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
}

// Ensure videos directory exists
if (!fs.existsSync(VIDEOS_DIR)) {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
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

    const info = (await ytdlp(youtubeUrl, options)) as YouTubeInfo;

    return {
      title: info.title || "Untitled Video",
      description: info.description || null,
      thumbnail: info.thumbnail || null,
      duration: info.duration || null,
      youtubeId: info.id || extractYouTubeId(youtubeUrl),
    };
  } catch (error) {
    console.error("Error fetching video metadata:", error);
    throw new Error("Failed to fetch video metadata from YouTube");
  }
}

/**
 * Download video from YouTube
 */
export async function downloadVideo(
  videoId: number,
  youtubeUrl: string,
  youtubeId: string,
): Promise<void> {
  try {
    // Update status to downloading
    videoQueries.updateStatus.run("downloading", null, videoId);

    const outputPath = path.join(VIDEOS_DIR, `${youtubeId}.mp4`);

    // Download video with optimal settings for web playback
    const downloadOptions = {
      output: outputPath,
      format: "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
      mergeOutputFormat: "mp4",
      noCheckCertificates: true,
      noWarnings: true,
      addHeader: ["referer:youtube.com", "user-agent:googlebot"],
      cookiesFromBrowser: COOKIES_BROWSER,
      // Limit file size to prevent huge downloads (optional)
      // maxFilesize: "500M",
    } as Record<string, unknown>;

    await ytdlp(youtubeUrl, downloadOptions);

    // Get file stats
    const stats = fs.statSync(outputPath);
    const relativePath = `/videos/${youtubeId}.mp4`;

    // Update database with file info
    videoQueries.updateFileInfo.run(relativePath, stats.size, videoId);

    console.log(`✅ Successfully downloaded video ${videoId}: ${relativePath}`);
  } catch (error) {
    console.error(`Error downloading video ${videoId}:`, error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    videoQueries.updateStatus.run("error", errorMessage, videoId);
    throw error;
  }
}

/**
 * Process a new video: fetch metadata and start download
 */
export async function processVideo(videoId: number, youtubeUrl: string) {
  try {
    // Mark as processing
    videoQueries.updateStatus.run("processing", null, videoId);

    // Fetch metadata first
    const metadata = await fetchVideoMetadata(youtubeUrl);

    // Update video with metadata
    videoQueries.updateMetadata.run(
      metadata.title,
      metadata.description,
      metadata.thumbnail,
      metadata.duration,
      videoId,
    );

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
    videoQueries.updateStatus.run("error", errorMessage, videoId);
    // Don't re-throw - we've already handled the error by updating the database
  }
}

/**
 * Delete video file from filesystem
 */
export function deleteVideoFile(filePath: string): void {
  try {
    const fullPath = path.join(process.cwd(), "public", filePath);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      console.log(`Deleted video file: ${filePath}`);
    }
  } catch (error) {
    console.error(`Error deleting video file ${filePath}:`, error);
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
