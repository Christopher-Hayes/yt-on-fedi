import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  videoQueries,
  postQueries,
  oauthTokenQueries,
  type Post,
  type OAuthToken,
} from "@/util/databaseD1";
import { checkRateLimit } from "@/util/rateLimit";

/**
 * Post a comment on a video using the user's Mastodon account
 * POST /api/comments/[videoId]/post
 * Body: { content: string }
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ videoId: string }> },
) {
  try {
    const { videoId } = await params;
    const videoIdNum = Number.parseInt(videoId);

    if (Number.isNaN(videoIdNum)) {
      return NextResponse.json({ error: "Invalid video ID" }, { status: 400 });
    }

    // Get authentication from cookies
    const cookieStore = await cookies();
    const instanceUrl = cookieStore.get("mastodon_instance")?.value;
    const username = cookieStore.get("mastodon_username")?.value;

    if (!instanceUrl || !username) {
      return NextResponse.json(
        { error: "Not authenticated. Please log in with Mastodon." },
        { status: 401 },
      );
    }

    // Get the OAuth token
    const tokenRecord = (await oauthTokenQueries.getByInstanceAndUsername.get(
      instanceUrl,
      username,
    )) as OAuthToken | undefined;

    if (!tokenRecord) {
      return NextResponse.json(
        { error: "OAuth token not found. Please log in again." },
        { status: 401 },
      );
    }

    // Check if token has expired
    if (tokenRecord.expires_at) {
      const expiresAt = new Date(tokenRecord.expires_at);
      if (expiresAt < new Date()) {
        // Token expired - delete it and require re-authentication
        await oauthTokenQueries.delete.run(tokenRecord.id);
        return NextResponse.json(
          { error: "OAuth token expired. Please log in again." },
          { status: 401 },
        );
      }
    }

    // Rate limiting - prevent spam
    const rateLimitKey = `${instanceUrl}:${username}`;
    const rateLimit = checkRateLimit(rateLimitKey);

    if (!rateLimit.allowed) {
      const resetIn = Math.ceil((rateLimit.resetAt - Date.now()) / 1000 / 60);
      return NextResponse.json(
        {
          error: `Rate limit exceeded. Please try again in ${resetIn} minutes.`,
          resetAt: rateLimit.resetAt,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(
              Math.ceil((rateLimit.resetAt - Date.now()) / 1000),
            ),
          },
        },
      );
    }

    // Get the video and post
    const video = await videoQueries.getById.get(videoIdNum);
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    const post = (await postQueries.getByVideoId.get(videoIdNum)) as
      | Post
      | undefined;
    if (!post || !post.is_published) {
      return NextResponse.json(
        { error: "Post not found or not published" },
        { status: 404 },
      );
    }

    // Get the comment content from request body
    const body = await request.json();
    const { content } = body;

    if (!content || content.trim().length === 0) {
      return NextResponse.json(
        { error: "Comment content is required" },
        { status: 400 },
      );
    }

    // First, we need to resolve the ActivityPub URI to a Mastodon status ID
    // Use Mastodon's search API to find the post on the user's instance
    // We search for the ap_id (ActivityPub object ID) which is what federates
    let mastodonStatusId: string | null = null;

    const searchResponse = await fetch(
      `${instanceUrl}/api/v2/search?${new URLSearchParams({
        q: post.ap_id, // Use ap_id (ActivityPub ID) for federation
        type: "statuses",
        resolve: "true",
        limit: "1",
      })}`,
      {
        headers: {
          Authorization: `Bearer ${tokenRecord.access_token}`,
        },
      },
    );

    if (searchResponse.ok) {
      const searchData = await searchResponse.json();
      if (searchData.statuses && searchData.statuses.length > 0) {
        mastodonStatusId = searchData.statuses[0].id;
      }
    } else {
      console.warn("Search failed, will try posting without in_reply_to_id");
    }

    // If we couldn't find the post via search, we can still try posting
    // Some users might want to comment even if federation is delayed
    // The comment will be posted as a standalone status mentioning the video
    const statusBody: {
      status: string;
      in_reply_to_id?: string;
      visibility: string;
    } = {
      status: mastodonStatusId
        ? content
        : `${content}\n\nReplying to: ${post.ap_url}`,
      visibility: "public",
    };

    if (mastodonStatusId) {
      statusBody.in_reply_to_id = mastodonStatusId;
    }

    console.log("📤 [COMMENT] Posting comment to Mastodon...");
    console.log(
      "📤 [COMMENT] In reply to Mastodon ID:",
      mastodonStatusId || "none (standalone)",
    );
    console.log("📤 [COMMENT] Post AP ID:", post.ap_id);
    console.log("📤 [COMMENT] Post AP URL:", post.ap_url);

    // Post the comment to Mastodon as a reply
    const statusResponse = await fetch(`${instanceUrl}/api/v1/statuses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenRecord.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(statusBody),
    });

    if (!statusResponse.ok) {
      const errorText = await statusResponse.text();
      console.error("❌ [COMMENT] Failed to post comment:", errorText);
      return NextResponse.json(
        { error: "Failed to post comment to Mastodon" },
        { status: 500 },
      );
    }

    const statusData = await statusResponse.json();

    console.log("✅ [COMMENT] Posted comment successfully");
    console.log("✅ [COMMENT] Comment URL:", statusData.url);
    console.log("✅ [COMMENT] Comment ID:", statusData.id);
    console.log("✅ [COMMENT] Is threaded reply:", !!mastodonStatusId);

    return NextResponse.json({
      success: true,
      commentUrl: statusData.url,
      commentId: statusData.id,
      isThreadedReply: !!mastodonStatusId,
      note: mastodonStatusId
        ? undefined
        : "Posted as a standalone status with a link since the original post hasn't federated to your instance yet.",
    });
  } catch (error) {
    console.error("Error posting comment:", error);
    return NextResponse.json(
      { error: "Failed to post comment" },
      { status: 500 },
    );
  }
}
