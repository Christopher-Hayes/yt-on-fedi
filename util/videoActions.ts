"use server";

import { auth } from "@/auth";
import {
  videoQueries,
  postQueries,
  type Video,
  type Post,
} from "@/util/databaseD1";
import {
  extractYouTubeId,
  isValidYouTubeUrl,
  fetchVideoMetadata,
  downloadVideo,
  downloadChannelAvatar,
} from "@/util/videoDownloader";
import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";

interface VideoWithPost extends Video {
  post?: Post;
}

/**
 * Check if user is authenticated (required for all video actions)
 */
async function requireAuth() {
  const session = await auth();
  if (!session) {
    throw new Error("Unauthorized");
  }
}

/**
 * Get all videos with their associated posts
 */
export async function getVideos(): Promise<VideoWithPost[]> {
  await requireAuth();

  try {
    const videos = (await videoQueries.getAll.all()) as Video[];

    // For each video, get associated post if exists
    const videosWithPosts = await Promise.all(
      videos.map(async (video) => {
        const post = (await postQueries.getByVideoId.get(video.id)) as
          | Post
          | undefined;
        return { ...video, post };
      }),
    );

    return videosWithPosts;
  } catch (error) {
    console.error("Error fetching videos:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    throw new Error(
      `Failed to fetch videos: ${errorMessage}. This may be a temporary database issue, please refresh the page.`,
    );
  }
}

/**
 * Create a new video from YouTube URL
 */
export async function createVideo(youtubeUrl: string, content?: string) {
  await requireAuth();

  if (!youtubeUrl) {
    throw new Error("YouTube URL is required");
  }

  if (!isValidYouTubeUrl(youtubeUrl)) {
    throw new Error("Invalid YouTube URL");
  }

  const youtubeId = extractYouTubeId(youtubeUrl);
  if (!youtubeId) {
    throw new Error("Could not extract YouTube ID");
  }

  // Check if video already exists
  try {
    const existing = await videoQueries.getByYoutubeId.get(youtubeId);
    if (existing) {
      throw new Error("Video already exists");
    }
  } catch (error) {
    if (error instanceof Error && error.message === "Video already exists") {
      throw error;
    }
    console.error("Error checking for existing video:", error);
    throw new Error(
      `Failed to check if video exists: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }

  // Create video record
  let videoId: number;
  try {
    const result = await videoQueries.create.run(
      youtubeUrl,
      youtubeId,
      "Processing...", // title will be updated after metadata fetch
      null, // description
      null, // thumbnail
      null, // duration
      null, // uploader
      null, // channel
      null, // upload_date
      "pending",
    );
    videoId = Number(result.lastInsertRowid);
  } catch (error) {
    console.error("Error creating video record:", error);
    throw new Error(
      `Failed to create video record: ${error instanceof Error ? error.message : "Unknown error"}. This may be a temporary database issue, please try again.`,
    );
  }

  const video = (await videoQueries.getById.get(videoId)) as Video;

  // Create associated post with empty content initially (will be updated with video title)
  const serverDomain = process.env.SERVER_DOMAIN || "localhost:4000";
  const apId = `https://${serverDomain}/video/${videoId}`;
  const apUrl = apId;

  try {
    await postQueries.create.run(
      videoId,
      content || "", // Use custom content or empty string
      apId,
      apUrl,
    );
  } catch (error) {
    console.error("Error creating post record:", error);
    // Try to clean up the video record if post creation fails
    try {
      await videoQueries.delete.run(videoId);
    } catch (deleteError) {
      console.error("Failed to clean up video record:", deleteError);
    }
    throw new Error(
      `Failed to create post record: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }

  // Start video processing in background (don't await)
  processVideoBackground(videoId, youtubeUrl, content).catch((error) => {
    console.error(`Background processing failed for video ${videoId}:`, error);
  });

  revalidatePath("/admin");
  return { video, message: "Video processing started" };
}

/**
 * Background video processing (separated to avoid blocking)
 */
async function processVideoBackground(
  videoId: number,
  youtubeUrl: string,
  customContent?: string,
) {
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
    await videoQueries.updateMetadata.run(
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
      videoId,
    );

    // Update post content with video title if no custom content was provided
    if (!customContent) {
      await postQueries.updateContent.run(metadata.title, videoId);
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
  }
}

/**
 * Delete a video and its associated files
 */
export async function deleteVideo(videoId: number) {
  await requireAuth();

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;

  if (!video) {
    throw new Error("Video not found");
  }

  // Delete from Cloudflare Stream if it exists
  if (video.cloudflare_uid) {
    try {
      const { deleteVideo: deleteCloudflareVideo } = await import(
        "./cloudflareStream"
      );
      await deleteCloudflareVideo(video.cloudflare_uid);
      console.log(
        `Deleted video from Cloudflare Stream: ${video.cloudflare_uid}`,
      );
    } catch (error) {
      console.error(
        `Error deleting video from Cloudflare Stream: ${video.cloudflare_uid}`,
        error,
      );
      // Continue with database deletion even if Cloudflare deletion fails
    }
  }

  // Delete the local video file if it exists (legacy videos only)
  if (video.file_path) {
    const videoPath = path.join(process.cwd(), video.file_path);
    try {
      if (fs.existsSync(videoPath)) {
        fs.unlinkSync(videoPath);
        console.log(`Deleted local video file: ${videoPath}`);
      }
    } catch (error) {
      console.error(`Error deleting video file: ${videoPath}`, error);
      // Continue with database deletion even if file deletion fails
    }
  }

  // Delete from database (will cascade to posts due to foreign key)
  await videoQueries.delete.run(videoId);

  revalidatePath("/admin");
  return { message: "Video deleted successfully", videoId };
}

/**
 * Retry processing a failed video
 */
export async function retryVideo(videoId: number) {
  await requireAuth();

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;

  if (!video) {
    throw new Error("Video not found");
  }

  // Reset video to pending
  await videoQueries.resetToPending.run(videoId);

  // Start video processing in background (don't await)
  processVideoBackground(videoId, video.youtube_url).catch((error) => {
    console.error(`Background processing failed for video ${videoId}:`, error);
  });

  revalidatePath("/admin");
  return { message: "Video processing restarted", videoId };
}

/**
 * Publish a post (make it visible in the feed)
 */
export async function publishPost(postId: number) {
  await requireAuth();

  const post = await postQueries.getById.get(postId);
  if (!post) {
    throw new Error("Post not found");
  }

  await postQueries.publish.run(postId);

  revalidatePath("/admin");
  revalidatePath("/");
  return { message: "Post published successfully", postId };
}

/**
 * Unpublish a post (hide it from the feed)
 */
export async function unpublishPost(postId: number) {
  await requireAuth();

  const post = await postQueries.getById.get(postId);
  if (!post) {
    throw new Error("Post not found");
  }

  await postQueries.unpublish.run(postId);

  revalidatePath("/admin");
  revalidatePath("/");
  return { message: "Post unpublished successfully", postId };
}

/**
 * Update video title and description
 */
export async function updateVideo(
  videoId: number,
  title: string,
  description: string,
) {
  await requireAuth();

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;

  if (!video) {
    throw new Error("Video not found");
  }

  if (!title || title.trim() === "") {
    throw new Error("Title is required");
  }

  await videoQueries.updateTitleAndDescription.run(
    title,
    description || null,
    videoId,
  );

  revalidatePath("/admin");
  revalidatePath(`/watch/${videoId}`);
  return { message: "Video updated successfully", videoId };
}

/**
 * Get a single video with its post
 */
export async function getVideo(videoId: number): Promise<VideoWithPost> {
  await requireAuth();

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;

  if (!video) {
    throw new Error("Video not found");
  }

  const post = (await postQueries.getByVideoId.get(videoId)) as
    | Post
    | undefined;

  return { ...video, post };
}
