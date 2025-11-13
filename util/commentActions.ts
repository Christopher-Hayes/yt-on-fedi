"use server";

import {
  videoQueries,
  postQueries,
  replyQueries,
  type Post,
  type Reply,
} from "@/util/databaseD1";

/**
 * Get all comments (replies) for a video
 */
export async function getComments(videoId: number): Promise<Reply[]> {
  try {
    // Get the video and post
    const video = await videoQueries.getById.get(videoId);
    if (!video) {
      throw new Error("Video not found");
    }

    const post = (await postQueries.getByVideoId.get(videoId)) as
      | Post
      | undefined;
    if (!post) {
      throw new Error("Post not found");
    }

    // Get all replies for this post
    const replies = (await replyQueries.getByPostId.all(post.id)) as Reply[];

    return replies;
  } catch (error) {
    console.error("Error fetching comments:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to fetch comments";
    throw new Error(errorMessage);
  }
}

/**
 * Get the ActivityPub URL for a video's post
 */
export async function getPostUrl(videoId: number): Promise<string | null> {
  try {
    const post = (await postQueries.getByVideoId.get(videoId)) as
      | Post
      | undefined;
    return post?.ap_id || null;
  } catch (error) {
    console.error("Error fetching post URL:", error);
    return null;
  }
}
