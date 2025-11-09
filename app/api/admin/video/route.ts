import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { videoQueries, postQueries, type Video } from "@/util/databaseD1";
import {
  extractYouTubeId,
  isValidYouTubeUrl,
  processVideo,
} from "@/util/videoDownloader";

// GET - List all videos
export async function GET() {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const videos = (await videoQueries.getAll.all()) as Video[];

    // For each video, get associated post if exists
    const videosWithPosts = await Promise.all(
      videos.map(async (video) => {
        const post = await postQueries.getByVideoId.get(video.id);
        return { ...video, post };
      }),
    );

    return NextResponse.json({ videos: videosWithPosts });
  } catch (error) {
    console.error("Error fetching videos:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// POST - Create new video from YouTube URL
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { youtubeUrl, content } = await request.json();

    if (!youtubeUrl) {
      return NextResponse.json(
        { error: "YouTube URL is required" },
        { status: 400 },
      );
    }

    if (!isValidYouTubeUrl(youtubeUrl)) {
      return NextResponse.json(
        { error: "Invalid YouTube URL" },
        { status: 400 },
      );
    }

    const youtubeId = extractYouTubeId(youtubeUrl);
    if (!youtubeId) {
      return NextResponse.json(
        { error: "Could not extract YouTube ID" },
        { status: 400 },
      );
    }

    // Check if video already exists
    const existing = await videoQueries.getByYoutubeId.get(youtubeId);
    if (existing) {
      return NextResponse.json(
        { error: "Video already exists", video: existing },
        { status: 409 },
      );
    }

    // Create video record
    const result = await videoQueries.create.run(
      youtubeUrl,
      youtubeId,
      "Processing...", // title will be updated after metadata fetch
      null, // description
      null, // thumbnail
      null, // duration
      "pending",
    );

    const videoId = Number(result.lastInsertRowid);
    const video = (await videoQueries.getById.get(videoId)) as Video;

    // Create associated post
    const serverDomain = process.env.SERVER_DOMAIN || "localhost:4000";
    // ap_id is the ActivityPub object ID (for federation)
    // ap_url is the human-readable URL (for web browsers)
    const apId = `https://${serverDomain}/video/${videoId}`;
    const apUrl = `https://${serverDomain}/video/${videoId}`;

    await postQueries.create.run(
      videoId,
      content || `Check out this video: ${video.title}`,
      apId,
      apUrl,
    );

    // Start video processing in background (don't await)
    processVideo(videoId, youtubeUrl).catch((error) => {
      console.error(
        `Background processing failed for video ${videoId}:`,
        error,
      );
    });

    return NextResponse.json({ video, message: "Video processing started" });
  } catch (error) {
    console.error("Error creating video:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
