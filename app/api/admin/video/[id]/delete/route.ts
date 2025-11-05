import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { videoQueries, type Video } from "@/util/databaseD1";
import fs from "node:fs";
import path from "node:path";

// DELETE - Remove a video and its associated files
export async function DELETE(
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

    // Delete the video file if it exists
    if (video.file_path) {
      const videoPath = path.join(process.cwd(), video.file_path);
      try {
        if (fs.existsSync(videoPath)) {
          fs.unlinkSync(videoPath);
          console.log(`Deleted video file: ${videoPath}`);
        }
      } catch (error) {
        console.error(`Error deleting video file: ${videoPath}`, error);
        // Continue with database deletion even if file deletion fails
      }
    }

    // Delete from database (will cascade to posts due to foreign key)
    await videoQueries.delete.run(videoId);

    return NextResponse.json({
      message: "Video deleted successfully",
      videoId,
    });
  } catch (error) {
    console.error("Error deleting video:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
