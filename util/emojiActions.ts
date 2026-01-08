"use server";

import { emojiCacheQueries } from "@/util/databaseD1";

/**
 * Fetch emoji image URL for a given server and shortcode
 * Automatically fetches from the fediverse if not cached
 * @param server The fediverse server (e.g., "mastodon.social")
 * @param shortcode The emoji shortcode (e.g., ":BlobhajHoldAsp:")
 * @returns The emoji image URL or null if not found
 */
export async function fetchEmojiUrl(
  server: string,
  shortcode: string,
): Promise<string | null> {
  try {
    // Check cache first
    const cached = await emojiCacheQueries.get.get(server, shortcode);
    if (cached) {
      return cached.image_url;
    }

    // Fetch from server
    const emojiUrl = await fetchEmojiFromServer(server, shortcode);
    if (emojiUrl) {
      // Cache it
      await emojiCacheQueries.create.run(server, shortcode, emojiUrl);
      return emojiUrl;
    }

    return null;
  } catch (error) {
    console.error(
      `[fetchEmojiUrl] Error fetching emoji ${shortcode} from ${server}:`,
      error,
    );
    return null;
  }
}

/**
 * Fetch emoji from a fediverse server's custom_emojis API
 */
async function fetchEmojiFromServer(
  server: string,
  shortcode: string,
): Promise<string | null> {
  try {
    // Remove colons from shortcode if present
    const cleanShortcode = shortcode.replace(/^:|:$/g, "");

    // Try the Mastodon API endpoint for custom emojis
    const url = `https://${server}/api/v1/custom_emojis`;
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      console.error(
        `[fetchEmojiFromServer] Failed to fetch from ${url}: ${response.status}`,
      );
      return null;
    }

    const emojis = (await response.json()) as Array<{
      shortcode: string;
      url: string;
      static_url?: string;
    }>;

    // Find matching emoji
    const emoji = emojis.find((e) => e.shortcode === cleanShortcode);
    if (emoji) {
      return emoji.url || emoji.static_url || null;
    }

    console.warn(
      `[fetchEmojiFromServer] Emoji ${shortcode} not found on ${server}`,
    );
    return null;
  } catch (error) {
    console.error(`[fetchEmojiFromServer] Error:`, error);
    return null;
  }
}
