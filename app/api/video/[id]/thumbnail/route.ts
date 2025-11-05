import { NextRequest, NextResponse } from "next/server";
import { videoQueries, type Video } from "@/util/databaseD1";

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

    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // Prefer Cloudflare thumbnail if available
    const thumbnailUrl = video.cloudflare_thumbnail || video.thumbnail_url;

    // If we have a thumbnail URL, redirect to it
    if (thumbnailUrl) {
      // If it's already a full URL, redirect
      if (thumbnailUrl.startsWith("http")) {
        return NextResponse.redirect(thumbnailUrl);
      }

      // Otherwise, it's a local path, redirect to it
      return NextResponse.redirect(new URL(thumbnailUrl, request.url));
    }

    // If no thumbnail, return 404
    return NextResponse.json({ error: "Thumbnail not found" }, { status: 404 });
  } catch (error) {
    console.error("Error serving thumbnail:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
