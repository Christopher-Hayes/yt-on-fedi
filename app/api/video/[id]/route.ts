import { NextRequest, NextResponse } from "next/server";
import { videoQueries, type Video } from "@/util/databaseD1";
import fs from "node:fs";
import path from "node:path";

/**
 * Legacy video streaming endpoint
 *
 * NOTE: This endpoint is deprecated in favor of Cloudflare Stream.
 * It remains for backward compatibility with videos that were uploaded
 * before the Cloudflare Stream migration. New videos use Cloudflare Stream
 * and are served directly from their HLS/DASH URLs in the VideoPlayer component.
 *
 * For new videos, check video.cloudflare_playback_hls or video.cloudflare_playback_dash.
 */

const VIDEOS_DIR =
  process.env.VIDEOS_DIRECTORY || path.join(process.cwd(), "public", "videos");

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const videoId = Number.parseInt(id);

    if (Number.isNaN(videoId)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    const video = await videoQueries.getById.get(videoId) as Video | undefined;

    if (!video || !video.file_path) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // Get the absolute file path - use VIDEOS_DIR instead of hardcoded public path
    // video.file_path is stored as "/videos/videoId.mp4", so we extract just the filename
    const filename = path.basename(video.file_path);
    const filePath = path.join(VIDEOS_DIR, filename);

    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Video file not found" },
        { status: 404 },
      );
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;

    // Get range from headers
    const range = request.headers.get("range");

    if (range) {
      // Parse range header
      const parts = range.replace(/bytes=/, "").split("-");
      const start = Number.parseInt(parts[0], 10);
      const end = parts[1] ? Number.parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;

      // Create read stream for the specific range
      const stream = fs.createReadStream(filePath, { start, end });

      // Convert Node.js stream to Web ReadableStream
      const webStream = new ReadableStream({
        start(controller) {
          stream.on("data", (chunk: string | Buffer) => {
            const buffer =
              typeof chunk === "string" ? Buffer.from(chunk) : chunk;
            controller.enqueue(new Uint8Array(buffer));
          });
          stream.on("end", () => {
            controller.close();
          });
          stream.on("error", (err) => {
            controller.error(err);
          });
        },
        cancel() {
          stream.destroy();
        },
      });

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": chunkSize.toString(),
          "Content-Type": "video/mp4",
        },
      });
    }

    // No range requested, send entire file
    const stream = fs.createReadStream(filePath);

    // Convert Node.js stream to Web ReadableStream
    const webStream = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk: string | Buffer) => {
          const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
          controller.enqueue(new Uint8Array(buffer));
        });
        stream.on("end", () => {
          controller.close();
        });
        stream.on("error", (err) => {
          controller.error(err);
        });
      },
      cancel() {
        stream.destroy();
      },
    });

    return new NextResponse(webStream, {
      headers: {
        "Content-Length": fileSize.toString(),
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
      },
    });
  } catch (error) {
    console.error("Error streaming video:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
