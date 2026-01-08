"use server";

import { Emoji } from "@fedify/fedify/vocab";
import type { CustomEmoji } from "@/util/emojiTypes";

/**
 * Extract custom emojis from ActivityPub tags
 * @param tags Array of tags from a Note or Actor
 * @returns Array of custom emojis found in the tags
 */
export async function extractCustomEmojis(
  tags: unknown[],
): Promise<CustomEmoji[]> {
  const emojis: CustomEmoji[] = [];

  for (const tag of tags) {
    // Check if this tag is an Emoji type
    if (tag instanceof Emoji) {
      const name = tag.name?.toString();
      const icon = await tag.getIcon();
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
