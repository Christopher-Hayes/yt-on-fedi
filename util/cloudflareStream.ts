/**
 * Cloudflare Stream Integration
 *
 * This module handles video uploads and management with Cloudflare Stream.
 * It provides functions to upload videos, check their status, and retrieve metadata.
 */

import Cloudflare from "cloudflare";
import fs from "node:fs";
import path from "node:path";

// Initialize Cloudflare client
function getCloudflareClient() {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!apiToken) {
    throw new Error("CLOUDFLARE_API_TOKEN environment variable is required");
  }

  return new Cloudflare({
    apiToken,
  });
}

function getAccountId() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

  if (!accountId) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID environment variable is required");
  }

  // Validate that it's not a 1Password reference
  if (accountId.startsWith("op:")) {
    throw new Error(
      `CLOUDFLARE_ACCOUNT_ID appears to be a 1Password reference: "${accountId}". ` +
        "Please set the actual Cloudflare Account ID value. " +
        "Find your Account ID at: https://dash.cloudflare.com/",
    );
  }

  // Validate format (should be 32 hex characters)
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    console.warn(
      `CLOUDFLARE_ACCOUNT_ID format looks unusual: "${accountId}". ` +
        "Expected a 32-character hexadecimal string.",
    );
  }

  return accountId;
}

export interface CloudflareUploadResult {
  uid: string;
  uploadURL: string;
}

export interface CloudflareVideoMetadata {
  uid: string;
  playbackHls: string;
  playbackDash: string;
  thumbnail: string;
  duration: number;
  status: {
    state: "queued" | "inprogress" | "ready" | "error";
    pctComplete?: string;
    errorReasonCode?: string;
    errorReasonText?: string;
  };
  readyToStream: boolean;
}

/**
 * Upload a video file to Cloudflare Stream using TUS resumable upload protocol
 *
 * Follows Cloudflare's TUS requirements:
 * - Minimum chunk size: 5,242,880 bytes (5 MiB)
 * - Recommended chunk size: 52,428,800 bytes (50 MiB) for reliable connections
 * - Maximum chunk size: 209,715,200 bytes (200 MiB)
 * - Chunk size must be divisible by 256 KiB (262,144 bytes)
 *
 * @param filePath - Path to the video file
 * @param metadata - Optional metadata to attach to the video (supports: name, requiresignedurls, allowedorigins, thumbnailtimestamppct, watermark, scheduleddeletion, maxdurationseconds)
 * @param onProgress - Optional callback for upload progress (0-100)
 * @returns Video UID from Cloudflare Stream
 */
export async function uploadVideoViaTUS(
  filePath: string,
  metadata?: Record<string, unknown>,
  onProgress?: (progress: number) => void,
): Promise<string> {
  const accountId = getAccountId();
  const fileSize = fs.statSync(filePath).size;

  // Cloudflare recommended chunk size: 50 MiB for reliable connections
  // Must be divisible by 256 KiB (262,144 bytes)
  const CHUNK_SIZE = 52_428_800; // 50 MiB = 50 * 1024 * 1024

  // Encode metadata for TUS protocol (Base64 encoded key-value pairs)
  // Supported keys: name, requiresignedurls, allowedorigins, thumbnailtimestamppct,
  // watermark, scheduleddeletion, maxdurationseconds
  let tusMetadata = "";
  if (metadata) {
    const metadataPairs = Object.entries(metadata).map(([key, value]) => {
      const encodedValue = Buffer.from(String(value)).toString("base64");
      return `${key} ${encodedValue}`;
    });
    tusMetadata = metadataPairs.join(",");
  }

  // Initiate TUS upload
  const initResponse = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
        "Tus-Resumable": "1.0.0",
        "Upload-Length": fileSize.toString(),
        ...(tusMetadata && { "Upload-Metadata": tusMetadata }),
      },
    },
  );

  if (!initResponse.ok) {
    const errorText = await initResponse.text();
    throw new Error(
      `TUS initiation failed: ${initResponse.status} ${errorText}`,
    );
  }

  // Get upload URL from Location header
  const uploadURL = initResponse.headers.get("location");
  if (!uploadURL) {
    throw new Error("Failed to get upload URL from TUS initiation response");
  }

  // Get video UID from stream-media-id header (recommended by Cloudflare)
  const uid = initResponse.headers.get("stream-media-id");
  if (!uid) {
    // Fallback to parsing URL if header not present
    const uidMatch = uploadURL.match(/\/stream\/([a-f0-9]+)$/);
    if (!uidMatch?.[1]) {
      throw new Error("Failed to get video UID from response");
    }
    console.warn("stream-media-id header not found, parsed UID from URL");
  }

  console.log(`TUS upload initiated: ${uid} (${fileSize} bytes)`);

  // Upload the file using TUS PATCH requests in chunks
  const fileBuffer = fs.readFileSync(filePath);
  let uploadedBytes = 0;

  while (uploadedBytes < fileSize) {
    const remainingBytes = fileSize - uploadedBytes;

    // Determine chunk size for this iteration
    // Last chunk can be smaller than MIN_CHUNK_SIZE
    const currentChunkSize = Math.min(CHUNK_SIZE, remainingBytes);

    const chunk = fileBuffer.subarray(
      uploadedBytes,
      uploadedBytes + currentChunkSize,
    );

    const patchResponse = await fetch(uploadURL, {
      method: "PATCH",
      headers: {
        "Tus-Resumable": "1.0.0",
        "Upload-Offset": uploadedBytes.toString(),
        "Content-Type": "application/offset+octet-stream",
        Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      },
      body: chunk,
    });

    if (!patchResponse.ok) {
      const errorText = await patchResponse.text();
      throw new Error(
        `TUS upload failed at offset ${uploadedBytes}: ${patchResponse.status} ${errorText}`,
      );
    }

    uploadedBytes += chunk.length;

    // Report progress
    if (onProgress) {
      const progress = Math.floor((uploadedBytes / fileSize) * 100);
      onProgress(progress);
    }

    const percentage = Math.floor((uploadedBytes / fileSize) * 100);
    console.log(
      `Upload progress: ${uploadedBytes.toLocaleString()}/${fileSize.toLocaleString()} bytes (${percentage}%)`,
    );
  }

  console.log(`✅ TUS upload completed: ${fileSize.toLocaleString()} bytes`);
  return uid || "";
}

/**
 * Get video metadata from Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @returns Video metadata including playback URLs and status
 */
export async function getVideoMetadata(
  uid: string,
): Promise<CloudflareVideoMetadata> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  const video = await client.stream.get(uid, {
    account_id: accountId,
  });

  if (!video.uid) {
    throw new Error(`Failed to get video metadata for UID: ${uid}`);
  }

  return {
    uid: video.uid,
    playbackHls: video.playback?.hls || "",
    playbackDash: video.playback?.dash || "",
    thumbnail: video.thumbnail || "",
    duration: video.duration || 0,
    status: {
      state:
        (video.status?.state as "queued" | "inprogress" | "ready" | "error") ||
        "queued",
      pctComplete: video.status?.pctComplete,
      errorReasonCode: video.status?.errorReasonCode,
      errorReasonText: video.status?.errorReasonText,
    },
    readyToStream: video.readyToStream || false,
  };
}

/**
 * Wait for a video to finish processing on Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @param maxWaitTime - Maximum time to wait in milliseconds (default: 30 minutes)
 * @param pollInterval - How often to check status in milliseconds (default: 10 seconds)
 * @returns Final video metadata
 */
export async function waitForVideoReady(
  uid: string,
  maxWaitTime = 30 * 60 * 1000, // 30 minutes
  pollInterval = 10000, // 10 seconds
): Promise<CloudflareVideoMetadata> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitTime) {
    const metadata = await getVideoMetadata(uid);

    if (metadata.readyToStream) {
      return metadata;
    }

    if (metadata.status.state === "error") {
      throw new Error(
        `Video processing failed: ${metadata.status.errorReasonCode} - ${metadata.status.errorReasonText}`,
      );
    }

    // Wait before polling again
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  throw new Error(`Video processing timed out after ${maxWaitTime}ms`);
}

/**
 * Delete a video from Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 */
export async function deleteVideo(uid: string): Promise<void> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  await client.stream.delete(uid, {
    account_id: accountId,
  });
}

/**
 * Upload a caption/subtitle file to Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @param language - BCP 47 language code (e.g., "en", "es", "fr")
 * @param vttFilePath - Path to the WebVTT subtitle file
 * @returns Caption metadata
 */
export async function uploadCaption(
  uid: string,
  language: string,
  vttFilePath: string,
): Promise<{ language: string; label: string; generated: boolean }> {
  const accountId = getAccountId();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!apiToken) {
    throw new Error("CLOUDFLARE_API_TOKEN environment variable is required");
  }

  // Read VTT file content
  const vttContent = fs.readFileSync(vttFilePath);

  // Create multipart form data manually
  const boundary = `----WebKitFormBoundary${Date.now()}${Math.random().toString(36)}`;
  const fileName = path.basename(vttFilePath);

  const formParts = [];

  // Add file part
  formParts.push(
    `--${boundary}\r\n`,
    `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n`,
    `Content-Type: text/vtt\r\n\r\n`,
  );

  const header = Buffer.from(formParts.join(""));
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);

  // Combine all parts
  const body = Buffer.concat([header, vttContent, footer]);

  // Upload caption using direct fetch (multipart/form-data required)
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream/${uid}/captions/${language}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "Content-Length": body.length.toString(),
      },
      body: body,
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Failed to upload caption: ${response.status} - ${errorText}`,
    );
  }

  const result = await response.json();
  const caption = result.result;

  return {
    language: caption.language || language,
    label: caption.label || language.toUpperCase(),
    generated: caption.generated || false,
  };
}

/**
 * Get all captions for a video from Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @returns Array of caption metadata
 */
export async function getCaptions(uid: string): Promise<
  Array<{
    language: string;
    label: string;
    generated: boolean;
    status?: string;
  }>
> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  const captions = [];

  // The SDK returns an async iterator
  for await (const caption of client.stream.captions.get(uid, {
    account_id: accountId,
  })) {
    captions.push({
      language: caption.language || "",
      label: caption.label || "",
      generated: caption.generated || false,
      status: caption.status,
    });
  }

  return captions;
}

/**
 * Get caption WebVTT content from Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @param language - BCP 47 language code
 * @returns WebVTT content as a string
 */
export async function getCaptionVTT(
  uid: string,
  language: string,
): Promise<string> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  const vtt = await client.stream.captions.language.vtt.get(uid, language, {
    account_id: accountId,
  });

  return vtt;
}

/**
 * Delete a caption from Cloudflare Stream
 *
 * @param uid - Cloudflare Stream video UID
 * @param language - BCP 47 language code
 */
export async function deleteCaption(
  uid: string,
  language: string,
): Promise<void> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  await client.stream.captions.language.delete(uid, language, {
    account_id: accountId,
  });
}

/**
 * Create an MP4 download for a video
 *
 * This creates a default MP4 download that can be used for Mastodon compatibility.
 * The MP4 URL will be available at:
 * https://customer-{subdomain}.cloudflarestream.com/{uid}/downloads/default.mp4
 *
 * @param uid - Cloudflare Stream video UID
 * @returns MP4 download URL
 */
export async function createMp4Download(uid: string): Promise<string> {
  const client = getCloudflareClient();
  const accountId = getAccountId();

  try {
    // Create default download (MP4 format)
    await client.stream.downloads.create(uid, {
      account_id: accountId,
      body: {},
    });

    // Get the video metadata to extract the subdomain
    const video = await client.stream.get(uid, {
      account_id: accountId,
    });

    // Extract subdomain from HLS URL (e.g., customer-hrn0pvgcql3sn5ug.cloudflarestream.com)
    const hlsUrl = video.playback?.hls || "";
    const subdomainMatch = hlsUrl.match(
      /https:\/\/(customer-[a-z0-9]+\.cloudflarestream\.com)/,
    );

    if (!subdomainMatch?.[1]) {
      throw new Error(
        "Failed to extract Cloudflare Stream subdomain from HLS URL",
      );
    }

    const subdomain = subdomainMatch[1];
    const mp4Url = `https://${subdomain}/${uid}/downloads/default.mp4`;

    console.log(`✅ MP4 download created: ${mp4Url}`);
    return mp4Url;
  } catch (error) {
    console.error("Failed to create MP4 download:", error);
    throw new Error(`Failed to create MP4 download: ${error}`);
  }
}

/**
 * Upload a video file to Cloudflare Stream (complete workflow)
 *
 * This combines TUS upload and waitForVideoReady into a single convenient function.
 *
 * @param filePath - Path to the video file
 * @param metadata - Optional metadata to attach to the video
 * @param onProgress - Optional callback for upload progress (0-100)
 * @returns Video metadata with playback URLs
 */
export async function uploadAndProcessVideo(
  filePath: string,
  metadata?: Record<string, unknown>,
  onProgress?: (progress: number, stage: "uploading" | "processing") => void,
): Promise<CloudflareVideoMetadata> {
  // Step 1: Upload via TUS protocol
  if (onProgress) {
    onProgress(0, "uploading");
  }

  const uid = await uploadVideoViaTUS(filePath, metadata, (uploadProgress) => {
    if (onProgress) {
      // Upload is 0-80% of total progress, processing is 80-100%
      onProgress(Math.floor(uploadProgress * 0.8), "uploading");
    }
  });

  if (onProgress) {
    onProgress(80, "processing");
  }

  // Step 2: Wait for video to be processed and poll for progress
  let processingProgress = 80;
  const startTime = Date.now();
  const maxWaitTime = 30 * 60 * 1000; // 30 minutes
  const pollInterval = 5000; // 5 seconds

  while (Date.now() - startTime < maxWaitTime) {
    const metadata = await getVideoMetadata(uid);

    // Report gradual progress during processing (80-100%)
    if (metadata.status.state === "inprogress" && metadata.status.pctComplete) {
      // Map Cloudflare's processing percentage (0-100) to our range (80-100)
      const cfProgress = Number.parseFloat(metadata.status.pctComplete);
      processingProgress = 80 + Math.floor(cfProgress * 0.2);
      if (onProgress) {
        onProgress(processingProgress, "processing");
      }
    }

    if (metadata.readyToStream) {
      if (onProgress) {
        onProgress(100, "processing");
      }
      return metadata;
    }

    if (metadata.status.state === "error") {
      throw new Error(
        `Video processing failed: ${metadata.status.errorReasonCode} - ${metadata.status.errorReasonText}`,
      );
    }

    // Wait before polling again
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  throw new Error(`Video processing timed out after ${maxWaitTime}ms`);
}
