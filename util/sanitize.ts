/**
 * Server-side HTML sanitization utility
 * Sanitizes HTML content from federated sources to prevent XSS attacks
 */

import DOMPurify from "isomorphic-dompurify";

/**
 * Sanitize HTML content using DOMPurify
 * @param html - Raw HTML string to sanitize
 * @returns Sanitized HTML string safe for rendering
 */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p",
      "br",
      "a",
      "strong",
      "em",
      "b",
      "i",
      "u",
      "span",
      "ul",
      "ol",
      "li",
      "blockquote",
      "code",
      "pre",
    ],
    ALLOWED_ATTR: ["href", "rel", "class", "target"],
  });
}
