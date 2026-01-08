"use server";

import {
  videoQueries,
  postQueries,
  replyQueries,
  type Post,
  type Reply as DbReply,
} from "@/util/databaseD1";
import type { CustomEmoji } from "@/util/emojiTypes";

export type Reply = Omit<DbReply, "emojis_json"> & {
  emojis: CustomEmoji[];
};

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
    const replies = (await replyQueries.getByPostId.all(post.id)) as DbReply[];

    console.log(
      "[commentActions] Raw replies from DB:",
      replies.map((r) => ({
        id: r.id,
        emojis_json: r.emojis_json,
        content_preview: r.content.substring(0, 50),
      })),
    );

    return replies.map((reply) => {
      const emojis = parseEmojis(reply.emojis_json);
      console.log(
        "[commentActions] Parsed emojis for reply",
        reply.id,
        ":",
        emojis,
      );
      return {
        ...reply,
        emojis,
      };
    });
  } catch (error) {
    console.error("Error fetching comments:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to fetch comments";
    throw new Error(errorMessage);
  }
}

function parseEmojis(emojisJson: string | null): CustomEmoji[] {
  if (!emojisJson) return [];
  try {
    const parsed = JSON.parse(emojisJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (e): e is CustomEmoji =>
          typeof e === "object" &&
          e !== null &&
          typeof (e as { name?: unknown }).name === "string" &&
          typeof (e as { url?: unknown }).url === "string",
      );
    }
  } catch (error) {
    console.warn("Failed to parse emojis_json for reply", error);
  }
  return [];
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
