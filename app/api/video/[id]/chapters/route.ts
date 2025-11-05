import { NextResponse } from "next/server";
import { chapterQueries, type Chapter } from "@/util/databaseD1";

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

    return NextResponse.json({
      chapters: chapters.map((chapter) => ({
        title: chapter.title,
        startTime: chapter.start_time,
        endTime: chapter.end_time,
      })),
    });
  } catch (error) {
    console.error("Error fetching chapters:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
