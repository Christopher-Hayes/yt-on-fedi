import { notFound } from "next/navigation";
import Image from "next/image";
import {
  videoQueries,
  postQueries,
  type Video,
  type Post,
} from "@/util/databaseD1";
import type { Metadata } from "next";
import MediaPlayerWrapper from "../../../components/mediaPlayerWrapper";
import CollapsibleDescription from "@/components/collapsibleDescription";
import ChannelAvatar from "@/components/channelAvatar";
import CommentSection from "@/components/commentSection";
import { UploadDate } from "@/components/uploadDate";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const videoId = Number.parseInt(id);

  if (Number.isNaN(videoId)) {
    return { title: "Video Not Found" };
  }

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;
  const post = video
    ? ((await postQueries.getByVideoId.get(videoId)) as Post | undefined)
    : undefined;

  if (!video || !post || !post.is_published) {
    return { title: "Video Not Found" };
  }

  const serverDomain =
    process.env.NEXT_PUBLIC_SERVER_DOMAIN || "localhost:4000";

  return {
    title: video.title,
    description: video.description || post.content,
    openGraph: {
      title: video.title,
      description: video.description || post.content,
      images: video.thumbnail_url ? [video.thumbnail_url] : [],
      type: "video.other",
      url: `https://${serverDomain}/watch/${videoId}`,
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

  const video = (await videoQueries.getById.get(videoId)) as Video | undefined;
  const post = video
    ? ((await postQueries.getByVideoId.get(videoId)) as Post | undefined)
    : undefined;

  if (!video || !post || !post.is_published || video.status !== "ready") {
    notFound();
  }

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundImage: `linear-gradient(
          160deg,
          hsl(0deg 0% 0%) 0%,
          hsl(0deg 100% 3%) 60%,
          hsl(0deg 100% 3%) 74%,
          hsl(0deg 100% 3%) 82%,
          hsl(0deg 100% 3%) 88%,
          hsl(0deg 100% 3%) 92%,
          hsl(0deg 100% 3%) 94%,
          hsl(0deg 100% 3%) 96%,
          hsl(0deg 100% 3%) 98%,
          hsl(0deg 100% 3%) 99%,
          hsl(0deg 100% 3%) 99%,
          hsl(0deg 100% 3%) 100%,
          hsl(0deg 100% 4%) 100%
      )`,
      }}
    >
      {/* Video player with padding from top */}
      <div className="w-full pt-12 md:pt-[6vh] mb-4 xl:mb-[6vh]">
        <div className="size-full max-[1600px]:max-w-screen-xl max-w-[80vw] max-h-[70vh] mx-auto lg:px-4 md:px-8 flex justify-center">
          <MediaPlayerWrapper
            videoId={videoId}
            cloudflarePlaybackHls={video.cloudflare_playback_hls}
            cloudflarePlaybackDash={video.cloudflare_playback_dash}
            cloudflareThumbnail={video.cloudflare_thumbnail}
            mp4Url={video.mp4_url}
          />
        </div>
      </div>

      {/* Content below video */}
      <div className="max-w-7xl mx-auto px-4 md:pb-8 pb-8">
        {/* Title and Date row */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
          <h1 className="text-2xl md:text-3xl font-bold flex-1">
            {video.source_type === "youtube" && video.youtube_url ? (
              <a
                href={video.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                {video.title}
              </a>
            ) : (
              <span>{video.title}</span>
            )}
          </h1>
        </div>

        {/* YouTube Uploader/Channel Info or Source Info */}
        {video.source_type === "youtube" ? (
          <div className="flex items-center gap-3 mb-8">
            <a
              href={video.channel_url ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              <ChannelAvatar
                channelAvatarUrl={video.channel_avatar_url}
                uploaderName={video.uploader}
                channelName={video.channel}
              />
            </a>
            <div>
              <div className="font-semibold text-base">
                <a
                  href={video.channel_url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                >
                  {video.uploader || video.channel || "YouTube Channel"}
                </a>
              </div>
              <div className="text-sm text-muted-foreground">
                YouTube Creator
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-6">
            <div className="text-sm text-muted-foreground">
              {video.source_type === "url" ? (
                <>
                  <span className="opacity-70">
                    Uploaded from direct video URL
                  </span>
                  {video.source_url && (
                    <>
                      {" · "}
                      <a
                        href={video.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline text-primary"
                      >
                        View source
                      </a>
                    </>
                  )}
                </>
              ) : (
                <span className="opacity-70">Uploaded from local file</span>
              )}
            </div>
          </div>
        )}

        {/* Video Description */}
        {video.description && (
          <div className="mb-6 flex flex-wrap-reverse md:flex-nowrap gap-4 md:gap-12">
            <CollapsibleDescription
              description={video.description}
              className="grow w-full max-w-screen-md"
            />
            {/* small stats block - only show for YouTube videos */}
            {video.source_type === "youtube" && (
              <div className="shrink-0 text-sm text-muted-foreground mt-2">
                <div>
                  {video.upload_date && (
                    <span className="block text-sm text-muted-foreground mt-2">
                      <span className="opacity-70">Uploaded to YouTube </span>{" "}
                      <UploadDate uploadDate={video.upload_date} />
                    </span>
                  )}
                </div>
                <div className="flex gap-4">
                  {video.view_count && (
                    <span className="block text-sm text-muted-foreground mt-2">
                      {video.view_count.toLocaleString()}{" "}
                      <span className="opacity-70">views</span>
                    </span>
                  )}
                  {video.like_count && (
                    <span className="block text-sm text-muted-foreground mt-2">
                      {video.like_count.toLocaleString()}{" "}
                      <span className="opacity-70">likes</span>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Comments section */}
        <CommentSection videoId={videoId} />
      </div>
      <footer className="mt-8 py-8 px-4 flex items-center justify-center">
        <a
          className="opacity-50 text-muted-foreground flex items-center gap-2 hover:underline hover:underline-offset-4 focus:underline focus:underline-offset-4 hover:text-fg focus:text-fg"
          href="https://codeberg.org/chris-hayes/yt-on-fedi"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            aria-hidden
            src="/code.svg"
            alt="Source code icon"
            width={16}
            height={16}
          />
          <span className="text-xs font-mono">source</span>
        </a>
      </footer>
    </div>
  );
}
