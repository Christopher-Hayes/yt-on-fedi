import { notFound } from "next/navigation";
import { videoQueries, postQueries, userQueries, type Video, type Post, type User } from "@/util/database";
import type { Metadata } from "next";
import VideoPlayer from "./VideoPlayer";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const videoId = Number.parseInt(id);

  if (Number.isNaN(videoId)) {
    return { title: "Video Not Found" };
  }

  const video = videoQueries.getById.get(videoId) as Video | undefined;
  const post = video ? (postQueries.getByVideoId.get(videoId) as Post | undefined) : undefined;

  if (!video || !post || !post.is_published) {
    return { title: "Video Not Found" };
  }

  const serverDomain = process.env.SERVER_DOMAIN || "localhost:4000";

  return {
    title: video.title,
    description: video.description || post.content,
    openGraph: {
      title: video.title,
      description: video.description || post.content,
      images: video.thumbnail_url ? [video.thumbnail_url] : [],
      type: "video.other",
      url: `https://${serverDomain}/video/${videoId}`,
    },
    twitter: {
      card: "player",
      title: video.title,
      description: video.description || post.content,
      images: video.thumbnail_url ? [video.thumbnail_url] : [],
    },
  };
}

export default async function VideoPage({ params }: Props) {
  const { id } = await params;
  const videoId = Number.parseInt(id);

  if (Number.isNaN(videoId)) {
    notFound();
  }

  const video = videoQueries.getById.get(videoId) as Video | undefined;
  const post = video ? (postQueries.getByVideoId.get(videoId) as Post | undefined) : undefined;
  const user = userQueries.get.get() as User | undefined;

  if (!video || !post || !post.is_published || video.status !== "ready") {
    notFound();
  }

  return (
    <div className="min-h-screen bg-bg">
      <div className="max-w-5xl mx-auto p-4 md:p-8">
        {/* Video Player */}
        <div className="bg-white rounded-lg shadow-lg overflow-hidden mb-6">
          <VideoPlayer videoId={videoId} />

          <div className="p-6">
            <h1 className="text-3xl font-bold text-text mb-4">{video.title}</h1>

            {/* Author Info */}
            {user && (
              <div className="flex items-center gap-3 mb-4 pb-4 border-b">
                <div className="w-12 h-12 bg-highlight rounded-full flex items-center justify-center text-2xl">
                  {user.display_name[0]}
                </div>
                <div>
                  <div className="font-bold text-text">{user.display_name}</div>
                  <div className="text-sm text-text-muted">@{user.username}</div>
                </div>
              </div>
            )}

            {/* Post Content */}
            <div className="mb-4">
              <p className="text-text whitespace-pre-wrap">{post.content}</p>
            </div>

            {/* Video Description */}
            {video.description && (
              <div className="bg-gray-50 rounded-lg p-4 mb-4">
                <h2 className="font-bold text-text mb-2">Description</h2>
                <p className="text-text-muted text-sm whitespace-pre-wrap">{video.description}</p>
              </div>
            )}

            {/* Metadata */}
            <div className="text-sm text-text-muted space-y-1">
              {video.duration && (
                <div>
                  Duration: {Math.floor(video.duration / 60)}:{String(video.duration % 60).padStart(2, "0")}
                </div>
              )}
              {post.published_at && (
                <div>
                  Published: {new Date(post.published_at).toLocaleDateString()}
                </div>
              )}
              <div className="mt-4">
                <a
                  href={`/@${user?.username}`}
                  className="text-highlight hover:underline"
                >
                  View more videos from @{user?.username}
                </a>
              </div>
            </div>

            {/* ActivityPub Link */}
            <div className="mt-6 pt-6 border-t">
              <div className="text-sm text-text-muted">
                ActivityPub ID: <code className="bg-gray-100 px-2 py-1 rounded text-xs">{post.ap_id}</code>
              </div>
            </div>
          </div>
        </div>

        {/* Future: Comments section will go here */}
        <div className="bg-white rounded-lg shadow-lg p-6 text-center text-text-muted">
          <p>Comments from the fediverse will appear here (coming soon)</p>
        </div>
      </div>
    </div>
  );
}
