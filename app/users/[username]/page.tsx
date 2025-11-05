import { headers } from "next/headers";
import { NextResponse } from "next/server";
import {
  userQueries,
  postQueries,
  type User,
  type Post,
  type Video,
} from "@/util/database";

interface ProfilePageProps {
  params: Promise<{ username: string }>;
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  const { username } = await params;
  const headersList = await headers();
  const accept = headersList.get("accept") || "";

  // Get user from database
  const user = userQueries.get.get() as User | undefined;

  if (!user || user.username !== username) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <h1 className="text-2xl font-bold">User not found</h1>
      </div>
    );
  }

  // Check if request is from ActivityPub client
  if (
    accept.includes("application/activity+json") ||
    accept.includes("application/ld+json")
  ) {
    // Return ActivityPub Actor JSON - redirect to /users/{username} route
    // which is handled by Fedify
    const actorUri = `https://${process.env.SERVER_DOMAIN}/users/${username}`;
    return NextResponse.redirect(actorUri, 307);
  }

  // Return HTML for browsers
  const publishedPosts = postQueries.getPublished.all() as Array<Post & Video>;

  return (
    <div className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-card border border-border rounded-lg shadow-lg p-8 mb-8">
          <h1 className="text-4xl font-bold mb-2">{user.display_name}</h1>
          <p className="text-xl text-muted-foreground mb-4">@{user.username}</p>
          {user.bio && <p className="text-lg">{user.bio}</p>}
        </div>

        <div className="bg-card border border-border rounded-lg shadow-lg p-8">
          <h2 className="text-2xl font-bold mb-6">Published Videos</h2>
          {publishedPosts.length === 0 ? (
            <p className="text-muted-foreground">No videos published yet.</p>
          ) : (
            <div className="grid gap-6">
              {publishedPosts.map((post) => (
                <div
                  key={post.id}
                  className="border border-border rounded-lg p-6 hover:shadow-md hover:border-primary/50 transition-all"
                >
                  <h3 className="text-xl font-semibold mb-2">{post.title}</h3>
                  <p className="mb-4">{post.content}</p>
                  <div className="flex justify-between items-center text-sm text-muted-foreground">
                    <span>
                      Published:{" "}
                      {new Date(post.published_at || "").toLocaleDateString()}
                    </span>
                    <a
                      href={`/video/${post.video_id}`}
                      className="text-primary hover:underline"
                    >
                      Watch Video →
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
