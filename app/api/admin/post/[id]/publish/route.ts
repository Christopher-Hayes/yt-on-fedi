import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  postQueries,
  videoQueries,
  followerQueries,
  userQueries,
  type Post,
  type Video,
  type User,
  type Follower,
} from "@/util/databaseD1";
import { federation } from "@/util/federation";
import { Create, Note, Video as FedifyVideo } from "@fedify/fedify";
import { Temporal } from "@js-temporal/polyfill";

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

    const post = await postQueries.getById.get(postId) as Post | undefined;
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Get the video info
    const video = await videoQueries.getById.get(post.video_id) as Video | undefined;
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // Publish the post
    await postQueries.publish.run(postId);

    // Get updated post with published_at timestamp
    const publishedPost = await postQueries.getById.get(postId) as Post;

    // Broadcast Create activity to followers
    const user = await userQueries.get.get() as User | undefined;
    const followers = await followerQueries.getAll.all() as Follower[];

    if (user && followers.length > 0) {
      try {
        // Convert published_at to Temporal.Instant
        // @ts-ignore - Temporal polyfill version mismatch
        const publishedInstant: Temporal.Instant | null =
          publishedPost.published_at
            ? Temporal.Instant.from(
                new Date(publishedPost.published_at).toISOString(),
              )
            : null;

        // Prepare attachments array
        const attachments: FedifyVideo[] = [];
        if (video.file_path) {
          attachments.push(
            new FedifyVideo({
              url: new URL(
                `https://${process.env.SERVER_DOMAIN}/api/video/${video.id}`,
              ),
              mediaType: "video/mp4",
              name: video.title,
            }),
          );
        }

        // Create the Note object
        const note = new Note({
          id: new URL(publishedPost.ap_id),
          url: new URL(publishedPost.ap_url),
          content: publishedPost.content,
          // @ts-ignore - Temporal polyfill version mismatch
          published: publishedInstant,
          attachments: attachments.length > 0 ? attachments : undefined,
          to: new URL("https://www.w3.org/ns/activitystreams#Public"),
        });

        // Create the Create activity
        const createActivity = new Create({
          id: new URL(`${publishedPost.ap_id}/activity`),
          actor: new URL(
            `https://${process.env.SERVER_DOMAIN}/users/${user.username}`,
          ),
          object: note,
          // @ts-ignore - Temporal polyfill version mismatch
          published: publishedInstant,
          to: new URL("https://www.w3.org/ns/activitystreams#Public"),
        });

        // Send to all followers
        const ctx = federation.createContext(
          new URL(`https://${process.env.SERVER_DOMAIN}`),
        );

        for (const follower of followers) {
          try {
            await ctx.sendActivity(
              { identifier: user.username },
              {
                id: new URL(follower.actor_id),
                inboxId: new URL(follower.inbox_url),
              },
              createActivity,
              { preferSharedInbox: true },
            );
            console.log(`Sent Create activity to ${follower.actor_id}`);
          } catch (error) {
            console.error(
              `Failed to send Create activity to ${follower.actor_id}:`,
              error,
            );
            // Continue with other followers even if one fails
          }
        }

        console.log(
          `Broadcasted Create activity to ${followers.length} followers`,
        );
      } catch (error) {
        console.error("Error broadcasting Create activity:", error);
        // Don't fail the publish operation if broadcasting fails
      }
    }

    return NextResponse.json({ success: true, message: "Post published" });
  } catch (error) {
    console.error("Error publishing post:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
