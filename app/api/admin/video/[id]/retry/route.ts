import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { videoQueries, type Video } from "@/util/databaseD1";
import { processVideo } from "@/util/videoDownloader";

// POST - Retry a failed video
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const videoId = Number(id);

    if (Number.isNaN(videoId)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    const video = await videoQueries.getById.get(videoId) as Video | undefined;

    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // Reset video to pending
    await videoQueries.resetToPending.run(videoId);

    // Start video processing in background (don't await)
    processVideo(videoId, video.youtube_url).catch((error) => {
      console.error(
        `Background processing failed for video ${videoId}:`,
        error,
      );
    });

    return NextResponse.json({
      message: "Video processing restarted",
      videoId,
    });
  } catch (error) {
    console.error("Error retrying video:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
