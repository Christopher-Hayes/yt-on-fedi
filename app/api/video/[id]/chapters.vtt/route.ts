import { NextResponse } from "next/server";
import { chapterQueries, type Chapter } from "@/util/databaseD1";

/**
 * Convert seconds to WebVTT timestamp format (HH:MM:SS.mmm)
 */
function secondsToVttTimestamp(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

/**
 * Generate WebVTT file for chapters
 */
function generateChaptersVTT(chapters: Chapter[]): string {
  let vtt = "WEBVTT\n\n";

  for (const chapter of chapters) {
    const startTime = secondsToVttTimestamp(chapter.start_time);
    const endTime = secondsToVttTimestamp(chapter.end_time);

    vtt += `${startTime} --> ${endTime}\n`;
    vtt += `${chapter.title}\n\n`;
  }

  return vtt;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const videoId = Number.parseInt(id);

    if (Number.isNaN(videoId)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    // Get chapters from database
    const chapters = await chapterQueries.getByVideoId.all(videoId) as Chapter[];

    if (chapters.length === 0) {
      return new NextResponse("WEBVTT\n\n", {
        headers: {
          "Content-Type": "text/vtt",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    // Generate VTT file
    const vttContent = generateChaptersVTT(chapters);

    return new NextResponse(vttContent, {
      headers: {
        "Content-Type": "text/vtt",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Error serving chapters VTT:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
