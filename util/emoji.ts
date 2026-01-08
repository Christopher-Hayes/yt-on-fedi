"use server";

import { Emoji } from "@fedify/fedify/vocab";
import type { Context } from "@fedify/fedify";
import type { CustomEmoji } from "@/util/emojiTypes";

/**
 * Extract custom emojis from ActivityPub tags
 * @param tags Array of tags from a Note or Actor
 * @param ctx Fedify context needed to fetch icon data
 * @returns Array of custom emojis found in the tags
 */
export async function extractCustomEmojis(
  tags: unknown[],
  ctx: Context<void>,
): Promise<CustomEmoji[]> {
  const emojis: CustomEmoji[] = [];

  for (const tag of tags) {
    // Check if this tag is an Emoji type
    if (tag instanceof Emoji) {
      const name = tag.name?.toString();
      const icon = await tag.getIcon(ctx);
      const url = icon?.url?.toString();

      if (name && url && isSafeEmojiUrl(url)) {
        emojis.push({
          id: tag.id?.toString(),
          name,
          url,
          static_url: url, // Assume static URL is the same unless we have better info
        });
      }
    }
  }

  return emojis;
}

function isSafeEmojiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
