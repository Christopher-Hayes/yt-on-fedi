import { NextResponse } from "next/server";
import { subtitleQueries, type Subtitle } from "@/util/database";
import fs from "node:fs";
import path from "node:path";

const SUBTITLES_DIR =
  process.env.SUBTITLES_DIRECTORY ||
  path.join(process.cwd(), "public", "subtitles");

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; lang: string }> },
) {
  try {
    const { id, lang } = await params;
    const videoId = Number.parseInt(id);

    if (Number.isNaN(videoId)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    // Get subtitle from database
    const subtitle = subtitleQueries.getByVideoIdAndLanguage.get(
      videoId,
      lang,
    ) as Subtitle | undefined;

    if (!subtitle) {
      return NextResponse.json(
        { error: "Subtitle not found" },
        { status: 404 },
      );
    }

    // Read subtitle file from configured directory
    // file_path is like "/subtitles/videoId.lang.vtt"
    const fileName = path.basename(subtitle.file_path);
    const filePath = path.join(SUBTITLES_DIR, fileName);

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const fileContent = fs.readFileSync(filePath, "utf-8");

    // Return VTT file with proper content type
    return new NextResponse(fileContent, {
      headers: {
        "Content-Type": "text/vtt",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Error serving subtitle:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
