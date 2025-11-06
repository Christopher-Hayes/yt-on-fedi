import { NextResponse } from "next/server";
import {
  videoQueries,
  postQueries,
  replyQueries,
  type Reply,
  type Post,
} from "@/util/databaseD1";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ videoId: string }> },
) {
  try {
    const { videoId } = await params;
    const videoIdNum = Number.parseInt(videoId);

    if (Number.isNaN(videoIdNum)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    // Get the video and post
    const video = await videoQueries.getById.get(videoIdNum);
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    const post = (await postQueries.getByVideoId.get(videoIdNum)) as
      | Post
      | undefined;
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Get all replies for this post
    const replies = (await replyQueries.getByPostId.all(post.id)) as Reply[];

    return NextResponse.json({ replies });
  } catch (error) {
    console.error("Error fetching comments:", error);
    return NextResponse.json(
      { error: "Failed to fetch comments" },
      { status: 500 },
    );
  }
}
