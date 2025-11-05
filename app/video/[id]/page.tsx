import { notFound } from "next/navigation";
import { videoQueries, postQueries, type Video, type Post } from "@/util/database";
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

  if (!video || !post || !post.is_published || video.status !== "ready") {
    notFound();
  }

  // Format the upload date nicely
  const formatUploadDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    // YouTube upload_date format is YYYYMMDD
    if (dateStr.length === 8) {
      const year = dateStr.substring(0, 4);
      const month = dateStr.substring(4, 6);
      const day = dateStr.substring(6, 8);
      return new Date(`${year}-${month}-${day}`).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    }
    // Fallback to standard date parsing
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  return (
    <div className="min-h-screen">
      {/* More immersive layout - full width video player */}
      <div className="w-full bg-black">
        <div className="max-w-7xl mx-auto">
          <VideoPlayer videoId={videoId} />
        </div>
      </div>

      {/* Content below video */}
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
        {/* Title */}
        <h1 className="text-2xl md:text-3xl font-bold mb-4">{video.title}</h1>

        {/* Video metadata row */}
        <div className="flex items-center gap-4 mb-6 text-sm text-muted-foreground">
          {video.upload_date && (
            <span>{formatUploadDate(video.upload_date)}</span>
          )}
        </div>

        {/* YouTube Uploader/Channel Info */}
        <div className="flex items-center gap-3 mb-6 pb-6 border-b border-border">
          <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-2xl text-primary-foreground font-bold">
            {(video.uploader || video.channel || 'Y')[0]}
          </div>
          <div>
            <div className="font-semibold text-base">
              {video.uploader || video.channel || 'YouTube Channel'}
            </div>
            <div className="text-sm text-muted-foreground">YouTube Creator</div>
          </div>
        </div>

        {/* Video Description */}
        {video.description && (
          <div className="bg-secondary rounded-xl p-4 mb-6">
            <h2 className="font-semibold mb-2">Description</h2>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{video.description}</p>
          </div>
        )}

        {/* Comments placeholder */}
        <div className="bg-card border border-border rounded-xl p-6 text-center text-muted-foreground">
          <p>Comments from the fediverse will appear here (coming soon)</p>
        </div>
      </div>
    </div>
  );
}
