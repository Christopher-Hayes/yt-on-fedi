import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { postQueries } from "@/util/databaseD1";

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
    const postId = Number.parseInt(id);

    if (Number.isNaN(postId)) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const post = await postQueries.getById.get(postId);
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Unpublish the post
    await postQueries.unpublish.run(postId);

    // TODO: Send Delete activity to followers

    return NextResponse.json({ success: true, message: "Post unpublished" });
  } catch (error) {
    console.error("Error unpublishing post:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
