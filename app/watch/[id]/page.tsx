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
import { Grip } from "lucide-react";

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
      {/* Content ABOVE video */}
      <header className="max-w-screen-2xl mx-auto flex flex-col lg:flex-row gap-4 justify-between lg:items-center px-8 3xl:px-0 pt-8 md:pt-16">
        {/* Title */}
        <h1 className="text-2xl lg:text-3xl font-bold flex-1">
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

        {/* YouTube Uploader/Channel Info or Source Info */}
        {video.source_type === "youtube" ? (
          <div className="flex flex-row lg:flex-row-reverse items-center gap-4 lg:text-right">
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
      </header>

      {/* Video player with padding from top */}
      <div className="w-full my-4 xl:my-12">
        <div className="size-full max-[1600px]:max-w-screen-xl max-w-[80vw] mx-auto px-0 lg:px-8 flex justify-center">
          <MediaPlayerWrapper
            videoId={videoId}
            cloudflarePlaybackHls={video.cloudflare_playback_hls}
            cloudflarePlaybackDash={video.cloudflare_playback_dash}
            cloudflareThumbnail={video.cloudflare_thumbnail}
            mp4Url={video.mp4_url}
          />
        </div>
      </div>

      {/* Content BELOW video */}
      <div className="max-w-screen-2xl mx-auto px-4 md:pb-8 pb-8">
        <div className="mb-6 grid lg:grid-cols-2 items-start gap-4 md:gap-12">
          <div className="flex flex-col gap-2">
            {/* Video Description */}
            {video.description && (
              <CollapsibleDescription
                description={video.description}
                className="grow w-full max-w-screen-md"
              />
            )}

            {/* "watch in local video player" block */}
            {video.mp4_url && (
              <div className="hidden lg:block mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-4 shadow-lg shadow-black/10 backdrop-blur">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      Watch in your own video player
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Drag this MP4 link into VLC, mpv, SMPlayer, or any player
                      you love.
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Tip: you can also right-click and copy the link if you
                      prefer.
                    </p>
                  </div>
                  <a
                    href={video.mp4_url}
                    draggable
                    className="group inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary shadow-[0_10px_40px_-20px_rgba(0,0,0,0.6)] transition hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/15 hover:shadow-primary/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="flex items-center justify-center rounded-full p-1 text-primary">
                      <Grip className="size-5" aria-hidden />
                    </span>
                    <span className="whitespace-nowrap">
                      Drag this on video player
                    </span>
                  </a>
                </div>
              </div>
            )}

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

          {/* Comments section */}
          <CommentSection videoId={videoId} />
        </div>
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
