"use server";

import { auth } from "@/auth";
import {
  videoQueries,
  postQueries,
  followerQueries,
  userQueries,
  type Video,
  type Post,
  type User,
  type Follower,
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
import { federation } from "@/util/federation";
import { Create, Note, Video as FedifyVideo } from "@fedify/fedify";
import { Temporal } from "@js-temporal/polyfill";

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
  const serverDomain =
    process.env.NEXT_PUBLIC_SERVER_DOMAIN || "localhost:4000";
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

  // Delete from Cloudflare Stream if it exists (both HD and embed versions)
  if (video.cloudflare_uid) {
    try {
      const { deleteVideoFile } = await import("./videoDownloader");
      await deleteVideoFile(
        video.cloudflare_uid,
        video.cloudflare_stream_id_embed,
      );
      console.log(
        `Deleted videos from Cloudflare Stream: ${video.cloudflare_uid}${video.cloudflare_stream_id_embed ? ` and ${video.cloudflare_stream_id_embed}` : ""}`,
      );
    } catch (error) {
      console.error(
        `Error deleting videos from Cloudflare Stream: ${video.cloudflare_uid}`,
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

  const post = (await postQueries.getById.get(postId)) as Post | undefined;
  if (!post) {
    throw new Error("Post not found");
  }

  // Get the video info
  const video = (await videoQueries.getById.get(post.video_id)) as
    | Video
    | undefined;
  if (!video) {
    throw new Error("Video not found");
  }

  // Publish the post
  await postQueries.publish.run(postId);

  // Get updated post with published_at timestamp
  const publishedPost = (await postQueries.getById.get(postId)) as Post;

  // Broadcast Create activity to followers
  const user = (await userQueries.get.get()) as User | undefined;
  const followers = (await followerQueries.getAll.all()) as Follower[];

  if (user && followers.length > 0) {
    try {
      // Convert published_at to Temporal.Instant
      const publishedInstant: Temporal.Instant | null =
        publishedPost.published_at
          ? Temporal.Instant.from(
              new Date(publishedPost.published_at).toISOString(),
            )
          : null;

      // Prepare attachments array
      const attachments: FedifyVideo[] = [];
      if (video.cloudflare_playback_hls) {
        // Use Cloudflare Stream HLS URL for federated video attachment
        attachments.push(
          new FedifyVideo({
            url: new URL(video.cloudflare_playback_hls),
            mediaType: "application/x-mpegURL",
            name: video.title,
          }),
        );
      } else if (video.file_path) {
        // Legacy: use local video file
        attachments.push(
          new FedifyVideo({
            url: new URL(
              `https://${process.env.NEXT_PUBLIC_SERVER_DOMAIN}/api/video/${video.id}`,
            ),
            mediaType: "video/mp4",
            name: video.title,
          }),
        );
      }

      // Create the Note object
      const note = new Note({
        id: new URL(publishedPost.ap_id),
        url: new URL(publishedPost.ap_url),
        content: publishedPost.content,
        published: publishedInstant,
        attachments: attachments.length > 0 ? attachments : undefined,
        to: new URL("https://www.w3.org/ns/activitystreams#Public"),
      });

      // Create the Create activity
      const createActivity = new Create({
        id: new URL(`${publishedPost.ap_id}/activity`),
        actor: new URL(
          `https://${process.env.NEXT_PUBLIC_SERVER_DOMAIN}/users/${user.username}`,
        ),
        object: note,
        published: publishedInstant,
        to: new URL("https://www.w3.org/ns/activitystreams#Public"),
      });

      // Send to all followers
      const ctx = federation.createContext(
        new URL(`https://${process.env.NEXT_PUBLIC_SERVER_DOMAIN}`),
      );

      for (const follower of followers) {
        try {
          await ctx.sendActivity(
            { identifier: user.username },
            {
              id: new URL(follower.actor_id),
              inboxId: new URL(follower.inbox_url),
            },
            createActivity,
            { preferSharedInbox: true },
          );
          console.log(`Sent Create activity to ${follower.actor_id}`);
        } catch (error) {
          console.error(
            `Failed to send Create activity to ${follower.actor_id}:`,
            error,
          );
          // Continue with other followers even if one fails
        }
      }

      console.log(
        `Broadcasted Create activity to ${followers.length} followers`,
      );
    } catch (error) {
      console.error("Error broadcasting Create activity:", error);
      // Don't fail the publish operation if broadcasting fails
    }
  }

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
