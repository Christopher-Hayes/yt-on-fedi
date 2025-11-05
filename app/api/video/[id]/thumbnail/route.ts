import { NextRequest, NextResponse } from "next/server";
import { videoQueries, type Video } from "@/util/database";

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

    const video = videoQueries.getById.get(videoId) as Video | undefined;

    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // If we have a thumbnail_url, redirect to it
    if (video.thumbnail_url) {
      // If it's already a full URL, redirect
      if (video.thumbnail_url.startsWith("http")) {
        return NextResponse.redirect(video.thumbnail_url);
      }

      // Otherwise, it's a local path, redirect to it
      return NextResponse.redirect(new URL(video.thumbnail_url, request.url));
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
