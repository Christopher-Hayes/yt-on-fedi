import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { videoQueries, postQueries } from "@/util/databaseD1";
import { uploadVideoViaTUS, getVideoMetadata } from "@/util/cloudflareStream";
import { createD1Client } from "@/util/cloudflareD1";
import fs from "node:fs";
import path from "node:path";
import { writeFile } from "node:fs/promises";

export async function POST(request: NextRequest) {
  try {
    // Check auth
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const content = formData.get("content") as string;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    // Save file temporarily
    const tempDir =
      process.env.TEMP_VIDEOS_DIRECTORY ||
      path.join(process.cwd(), "temp", "videos");

    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const filename = `upload-${Date.now()}-${file.name}`;
    const tempPath = path.join(tempDir, filename);

    await writeFile(tempPath, buffer);

    // Create video record
    const serverDomain =
      process.env.NEXT_PUBLIC_SERVER_DOMAIN || "localhost:4000";
    const result = await videoQueries.create.run(
      null, // youtube_url
      null, // youtube_id
      title,
      description || null,
      null, // thumbnail
      null, // duration
      null, // uploader
      null, // channel
      null, // upload_date
      "processing",
    );

    const videoId = Number(result.lastInsertRowid);

    // Update source_type and source_url
    const d1 = createD1Client();
    await d1.query({
      sql: "UPDATE videos SET source_type = ?, source_url = ? WHERE id = ?",
      params: ["local", file.name, videoId],
    });

    // Create associated post
    const apId = `https://${serverDomain}/video/${videoId}`;
    const apUrl = apId;

    await postQueries.create.run(videoId, content || "", apId, apUrl);

    // Start background processing
    processLocalVideo(videoId, tempPath, title).catch((error) => {
      console.error(
        `Background processing failed for video ${videoId}:`,
        error,
      );
    });

    return NextResponse.json({
      success: true,
      message: "Video upload started",
      videoId,
    });
  } catch (error) {
    console.error("Error uploading video:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to upload video",
      },
      { status: 500 },
    );
  }
}

async function processLocalVideo(
  videoId: number,
  filePath: string,
  title: string,
) {
  try {
    const d1 = createD1Client();

    // Update progress
    await videoQueries.updateProgress.run(20, videoId);

    // Upload to Cloudflare Stream
    const uid = await uploadVideoViaTUS(filePath, { name: title });

    // Update progress to 80%
    await videoQueries.updateProgress.run(80, videoId);

    // Get initial metadata (don't wait for full processing)
    const metadata = await getVideoMetadata(uid);

    // Update video with Cloudflare Stream info
    await videoQueries.updateCloudflareInfo.run(
      uid,
      metadata.playbackHls || null,
      metadata.playbackDash || null,
      metadata.thumbnail || null,
      videoId,
    );

    // Get file stats for size
    const stats = fs.statSync(filePath);
    await d1.query({
      sql: "UPDATE videos SET file_size = ? WHERE id = ?",
      params: [stats.size, videoId],
    });

    // Mark as cloudflare_processing (video uploaded but Cloudflare is still optimizing)
    await videoQueries.updateStatus.run("cloudflare_processing", null, videoId);
    await videoQueries.updateProgress.run(100, videoId);

    // Start background check for when video is fully ready
    checkVideoReadiness(videoId, uid).catch((error) => {
      console.error(`Error checking video readiness for ${videoId}:`, error);
    });

    // Clean up temp file
    fs.unlinkSync(filePath);
  } catch (error) {
    console.error(`Error processing local video ${videoId}:`, error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    await videoQueries.updateStatus.run("error", errorMessage, videoId);

    // Clean up temp file on error
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (cleanupError) {
      console.error("Error cleaning up temp file:", cleanupError);
    }
  }
}

/**
 * Background job to check when Cloudflare finishes processing
 */
async function checkVideoReadiness(videoId: number, streamUid: string) {
  try {
    let retries = 0;
    const maxRetries = 120; // Check for up to 10 minutes

    while (retries < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, 5000)); // Wait 5 seconds

      const metadata = await getVideoMetadata(streamUid);

      if (metadata.readyToStream) {
        // Video is fully ready, update status
        await videoQueries.updateStatus.run("ready", null, videoId);
        console.log(`✅ Video ${videoId} is now fully ready`);
        return;
      }

      retries++;
    }

    // Timeout - mark as ready anyway since it's playable
    console.warn(
      `⚠️ Video ${videoId} processing check timed out, marking as ready`,
    );
    await videoQueries.updateStatus.run("ready", null, videoId);
  } catch (error) {
    console.error(`Error checking video readiness for ${videoId}:`, error);
    // Don't mark as error - video is still usable
  }
}
