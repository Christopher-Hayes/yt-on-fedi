/**
 * Server-side HTML sanitization utility
 * Sanitizes HTML content from federated sources to prevent XSS attacks
 */

/**
 * Sanitize HTML content using DOMPurify
 * Uses dynamic import to avoid Next.js build-time issues with jsdom
 * @param html - Raw HTML string to sanitize
 * @returns Sanitized HTML string safe for rendering
 */
export async function sanitizeHtml(html: string): Promise<string> {
  // Lazy load DOMPurify to avoid Next.js build errors with jsdom
  // This ensures it's only loaded at runtime, not during static generation
  const { default: DOMPurify } = await import("isomorphic-dompurify");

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
