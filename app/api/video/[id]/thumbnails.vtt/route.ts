import { NextRequest, NextResponse } from "next/server";
import { videoQueries, type Video } from "@/util/databaseD1";

/**
 * Generate a WebVTT file with thumbnail URLs for the video timeline
 * Uses Cloudflare Stream's thumbnail API to generate thumbnails on-the-fly
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const videoId = Number.parseInt(id);

  if (Number.isNaN(videoId)) {
    return new NextResponse("Invalid video ID", { status: 400 });
  }

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;

  if (!video || !video.cloudflare_uid) {
    return new NextResponse("Video not found", { status: 404 });
  }

  const duration = video.duration || 0;
  if (duration === 0) {
    return new NextResponse("Video duration not available", { status: 404 });
  }

  // Generate thumbnails every 15 seconds
  const interval = 15;
  const cues: string[] = [];

  // Get the Cloudflare Stream account subdomain from the HLS URL
  // Format: https://customer-XXXXX.cloudflarestream.com/...
  const hlsUrl = video.cloudflare_playback_hls || "";
  const match = hlsUrl.match(
    /https:\/\/(customer-[^.]+\.cloudflarestream\.com)/,
  );
  const streamDomain = match ? match[1] : null;

  if (!streamDomain) {
    return new NextResponse("Unable to determine Cloudflare Stream domain", {
      status: 500,
    });
  }

  for (let time = 0; time < duration; time += interval) {
    const startTime = formatVTTTime(time);
    const endTime = formatVTTTime(Math.min(time + interval, duration));

    // Generate Cloudflare Stream thumbnail URL
    // Format: https://customer-XXXXX.cloudflarestream.com/{uid}/thumbnails/thumbnail.jpg?time=XXs&height=90
    const thumbnailUrl = `https://${streamDomain}/${video.cloudflare_uid}/thumbnails/thumbnail.jpg?time=${time}s&height=90`;

    cues.push(`${startTime} --> ${endTime}\n${thumbnailUrl}`);
  }

  const vttContent = `WEBVTT\n\n${cues.join("\n\n")}`;

  return new NextResponse(vttContent, {
    headers: {
      "Content-Type": "text/vtt",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

/**
 * Format time in seconds to VTT timestamp format (HH:MM:SS.mmm)
 */
function formatVTTTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);

  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms.toString().padStart(3, "0")}`;
}
