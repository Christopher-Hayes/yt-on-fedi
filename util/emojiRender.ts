import type { CustomEmoji } from "./emojiTypes";

/**
 * Replace custom emoji shortcodes in text with HTML img tags
 * @param text The text content to process
 * @param emojis Array of custom emojis to replace
 * @param className Optional CSS class for the img tags
 * @returns Text with emoji shortcodes replaced by img tags
 */
export function replaceCustomEmojis(
  text: string,
  emojis: CustomEmoji[],
  className = "inline-emoji",
): string {
  let processedText = text;

  for (const emoji of emojis) {
    const shortcode = emoji.name;
    const imgTag = `<img src="${emoji.url}" alt="${shortcode}" title="${shortcode}" class="${className}" style="display: inline; height: 1.2em; width: auto; vertical-align: text-top; margin: 0 0.1em;" loading="lazy" />`;

    processedText = processedText.replace(
      new RegExp(escapeRegExp(shortcode), "g"),
      imgTag,
    );
  }

  return processedText;
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
