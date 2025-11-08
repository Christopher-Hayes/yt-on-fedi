/**
 * Simple in-memory rate limiter for comment posting
 * Tracks comment attempts per user per time window
 */

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

// Store rate limit data in memory (per-instance, resets on server restart)
const rateLimitMap = new Map<string, RateLimitEntry>();

// Configuration
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_COMMENTS_PER_WINDOW = 10; // Max 10 comments per 15 minutes

/**
 * Check if a user has exceeded the rate limit
 * @param key - Unique identifier for the user (e.g., "instance:username")
 * @returns { allowed: boolean, remaining: number, resetAt: number }
 */
export function checkRateLimit(key: string): {
  allowed: boolean;
  remaining: number;
  resetAt: number;
} {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  // No entry or window expired - allow and create new entry
  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(key, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return {
      allowed: true,
      remaining: MAX_COMMENTS_PER_WINDOW - 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    };
  }

  // Within window - check if limit exceeded
  if (entry.count >= MAX_COMMENTS_PER_WINDOW) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.resetAt,
    };
  }

  // Increment count and allow
  entry.count++;
  return {
    allowed: true,
    remaining: MAX_COMMENTS_PER_WINDOW - entry.count,
    resetAt: entry.resetAt,
  };
}

/**
 * Clean up expired entries periodically to prevent memory leaks
 */
export function cleanupExpiredEntries(): void {
  const now = Date.now();
  for (const [key, entry] of rateLimitMap.entries()) {
    if (entry.resetAt < now) {
      rateLimitMap.delete(key);
    }
  }
}

// Run cleanup every 30 minutes
setInterval(cleanupExpiredEntries, 30 * 60 * 1000);
