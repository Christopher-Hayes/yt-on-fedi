/**
 * Cloudflare R2 Storage Utilities
 *
 * This module provides utilities for storing and retrieving non-video files
 * (avatars, thumbnails, etc.) using Cloudflare R2 object storage.
 *
 * R2 is used for static assets while Cloudflare Stream is used for video hosting.
 */

import Cloudflare from "cloudflare";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

const CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const R2_BUCKET_NAME =
  process.env.CLOUDFLARE_R2_BUCKET_NAME || "yt-on-fedi-assets";
const R2_PUBLIC_URL = process.env.CLOUDFLARE_R2_PUBLIC_URL; // Optional: custom domain for R2 bucket

if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
  throw new Error(
    "Missing required Cloudflare credentials: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set",
  );
}

// Initialize Cloudflare client
const cloudflare = new Cloudflare({
  apiToken: CLOUDFLARE_API_TOKEN,
});

/**
 * Ensure R2 bucket exists, create if needed
 */
export async function ensureBucket(): Promise<void> {
  try {
    // Check if bucket exists
    await cloudflare.r2.buckets.get(R2_BUCKET_NAME, {
      account_id: CLOUDFLARE_ACCOUNT_ID!,
    });
    console.log(`✅ R2 bucket '${R2_BUCKET_NAME}' exists`);
  } catch (_error) {
    // Bucket doesn't exist, create it
    console.log(`Creating R2 bucket '${R2_BUCKET_NAME}'...`);
    await cloudflare.r2.buckets.create({
      account_id: CLOUDFLARE_ACCOUNT_ID!,
      name: R2_BUCKET_NAME,
      locationHint: "wnam", // West North America - adjust based on your needs
      storageClass: "Standard",
    });
    console.log(`✅ Created R2 bucket '${R2_BUCKET_NAME}'`);
  }
}

/**
 * Upload a file to R2 from a local file path
 *
 * @param localFilePath - Absolute path to the local file
 * @param r2Key - The key/path to store the file under in R2 (e.g., "avatars/channel-id.jpg")
 * @param contentType - MIME type of the file
 * @returns The public URL to access the file
 */
export async function uploadFile(
  localFilePath: string,
  r2Key: string,
  contentType: string,
): Promise<string> {
  try {
    // Read file into buffer
    const fileBuffer = fs.readFileSync(localFilePath);

    // Upload to R2 using the S3-compatible API
    // Note: The Cloudflare SDK uses the REST API, but for file uploads we need to use
    // the S3-compatible API directly or use the Workers R2 bindings
    // For now, we'll use a direct fetch to the R2 API
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${R2_BUCKET_NAME}/objects/${r2Key}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          "Content-Type": contentType,
          "Content-Length": fileBuffer.length.toString(),
        },
        body: new Uint8Array(fileBuffer),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Failed to upload to R2: ${response.status} - ${errorText}`,
      );
    }

    // Return the public URL
    return getPublicUrl(r2Key);
  } catch (error) {
    console.error(`Error uploading file to R2 (${r2Key}):`, error);
    throw error;
  }
}

/**
 * Upload a buffer directly to R2
 *
 * @param buffer - File content as a Buffer
 * @param r2Key - The key/path to store the file under in R2
 * @param contentType - MIME type of the file
 * @returns The public URL to access the file
 */
export async function uploadBuffer(
  buffer: Buffer,
  r2Key: string,
  contentType: string,
): Promise<string> {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${R2_BUCKET_NAME}/objects/${r2Key}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          "Content-Type": contentType,
          "Content-Length": buffer.length.toString(),
        },
        body: new Uint8Array(buffer),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Failed to upload to R2: ${response.status} - ${errorText}`,
      );
    }

    return getPublicUrl(r2Key);
  } catch (error) {
    console.error(`Error uploading buffer to R2 (${r2Key}):`, error);
    throw error;
  }
}

/**
 * Delete a file from R2
 *
 * @param r2Key - The key/path of the file to delete
 */
export async function deleteFile(r2Key: string): Promise<void> {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${R2_BUCKET_NAME}/objects/${r2Key}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
        },
      },
    );

    if (!response.ok && response.status !== 404) {
      const errorText = await response.text();
      throw new Error(
        `Failed to delete from R2: ${response.status} - ${errorText}`,
      );
    }

    console.log(`Deleted file from R2: ${r2Key}`);
  } catch (error) {
    console.error(`Error deleting file from R2 (${r2Key}):`, error);
    throw error;
  }
}

/**
 * Get the public URL for an R2 object
 *
 * @param r2Key - The key/path of the file
 * @returns The public URL to access the file
 */
export function getPublicUrl(r2Key: string): string {
  if (R2_PUBLIC_URL) {
    // Use custom domain if configured
    return `${R2_PUBLIC_URL}/${r2Key}`;
  }

  // Use the default R2.dev URL
  // Note: You need to enable public access on your R2 bucket for this to work
  return `https://${R2_BUCKET_NAME}.${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${r2Key}`;
}

/**
 * Upload channel avatar to R2
 *
 * @param localFilePath - Path to the downloaded avatar file
 * @param channelId - YouTube channel ID
 * @returns Public URL to the uploaded avatar
 */
export async function uploadChannelAvatar(
  localFilePath: string,
  channelId: string,
): Promise<string> {
  const ext = path.extname(localFilePath);
  const r2Key = `avatars/${channelId}${ext}`;
  const contentType = getContentType(ext);

  return await uploadFile(localFilePath, r2Key, contentType);
}

/**
 * Upload video thumbnail to R2
 *
 * @param localFilePath - Path to the thumbnail file
 * @param videoId - Video ID or YouTube ID
 * @returns Public URL to the uploaded thumbnail
 */
export async function uploadThumbnail(
  localFilePath: string,
  videoId: string,
): Promise<string> {
  const ext = path.extname(localFilePath);
  const r2Key = `thumbnails/${videoId}${ext}`;
  const contentType = getContentType(ext);

  return await uploadFile(localFilePath, r2Key, contentType);
}

/**
 * Delete channel avatar from R2
 *
 * @param channelId - YouTube channel ID
 */
export async function deleteChannelAvatar(channelId: string): Promise<void> {
  // Try common image extensions
  const extensions = [".jpg", ".jpeg", ".png", ".webp"];

  for (const ext of extensions) {
    try {
      await deleteFile(`avatars/${channelId}${ext}`);
    } catch (_error) {
      // Ignore errors, file might not exist with this extension
    }
  }
}

/**
 * Get content type from file extension
 */
function getContentType(ext: string): string {
  const contentTypes: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
  };

  return contentTypes[ext.toLowerCase()] || "application/octet-stream";
}

/**
 * List all files in R2 bucket with a given prefix
 *
 * @param prefix - Object key prefix to filter by (e.g., "avatars/")
 * @returns Array of object keys
 */
export async function listFiles(prefix?: string): Promise<string[]> {
  try {
    // Note: The Cloudflare SDK doesn't provide a direct list objects method
    // This would require using the S3-compatible API or Workers R2 bindings
    // For now, this is a placeholder
    console.warn(
      "listFiles is not yet implemented - requires S3-compatible API",
    );
    return [];
  } catch (error) {
    console.error("Error listing files in R2:", error);
    return [];
  }
}
