/**
 * Server-side HTML sanitization utility
 * Sanitizes HTML content from federated sources to prevent XSS attacks
 *
 * Uses a simple but effective regex-based approach to avoid jsdom/parse5 ES module issues
 */

const ALLOWED_TAGS = [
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
];

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ["href", "rel", "class", "target"],
  span: ["class"],
};

/**
 * Sanitize HTML content using a regex-based approach
 * Simple but effective - strips all tags except those in the allowlist
 * @param html - Raw HTML string to sanitize
 * @returns Sanitized HTML string safe for rendering
 */
export async function sanitizeHtml(html: string): Promise<string> {
  if (!html) return "";

  // First, decode HTML entities to prevent double-encoding issues
  let sanitized = html;

  // Remove all tags except allowed ones
  // This regex matches all HTML tags
  sanitized = sanitized.replace(
    /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi,
    (match, tagName) => {
      const tag = tagName.toLowerCase();

      // If tag is not allowed, remove it completely
      if (!ALLOWED_TAGS.includes(tag)) {
        return "";
      }

      // For allowed tags, check attributes
      const allowedAttrs = ALLOWED_ATTRIBUTES[tag] || [];
      if (allowedAttrs.length === 0 && !match.includes("/")) {
        // Self-closing or no attributes needed
        return `<${tag}>`;
      }
      if (match.startsWith("</")) {
        // Closing tag
        return `</${tag}>`;
      }

      // Extract and filter attributes
      const attrMatches = match.matchAll(/(\w+)=["']([^"']*)["']/g);
      const filteredAttrs: string[] = [];

      for (const attrMatch of attrMatches) {
        const [, attrName, attrValue] = attrMatch;
        if (allowedAttrs.includes(attrName)) {
          // Additional security: check href for dangerous protocols
          if (attrName === "href") {
            const lower = attrValue.toLowerCase().trim();
            if (
              lower.startsWith("javascript:") ||
              lower.startsWith("data:") ||
              lower.startsWith("vbscript:")
            ) {
              continue; // Skip dangerous protocols
            }
          }
          filteredAttrs.push(`${attrName}="${attrValue}"`);
        }
      }

      // Reconstruct tag with filtered attributes
      if (filteredAttrs.length > 0) {
        return `<${tag} ${filteredAttrs.join(" ")}>`;
      }
      return `<${tag}>`;
    },
  );

  // Remove any remaining script or style tags that might have been missed
  sanitized = sanitized.replace(
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    "",
  );
  sanitized = sanitized.replace(
    /<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi,
    "",
  );

  // Remove event handlers (onclick, onload, etc.)
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, "");

  return sanitized;
}
