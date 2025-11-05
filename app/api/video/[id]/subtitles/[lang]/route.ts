import { NextResponse } from "next/server";
import {
  subtitleQueries,
  videoQueries,
  type Subtitle,
  type Video,
} from "@/util/databaseD1";
import { getCaptionVTT } from "@/util/cloudflareStream";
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

    // Get video to find Cloudflare UID
    const video = await videoQueries.getById.get(videoId) as Video | undefined;
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // Try to fetch from Cloudflare Stream first
    if (video.cloudflare_uid) {
      try {
        const vttContent = await getCaptionVTT(video.cloudflare_uid, lang);

        // Return VTT file with proper content type
        return new NextResponse(vttContent, {
          headers: {
            "Content-Type": "text/vtt",
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      } catch (cloudflareError) {
        console.warn(
          `Failed to fetch caption from Cloudflare for ${lang}, falling back to local:`,
          cloudflareError,
        );
        // Fall through to local file handling below
      }
    }

    // Fallback: Get subtitle from database and serve from local file
    const subtitle = await subtitleQueries.getByVideoIdAndLanguage.get(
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
    // file_path is like "/subtitles/videoId.lang.vtt" or "cloudflare:uid:lang"
    if (subtitle.file_path.startsWith("cloudflare:")) {
      // This subtitle should be on Cloudflare Stream
      return NextResponse.json(
        {
          error:
            "Caption should be available on Cloudflare Stream but fetch failed",
        },
        { status: 404 },
      );
    }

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
