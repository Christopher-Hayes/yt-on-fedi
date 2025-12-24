"use client";

import { useState, useRef, useEffect } from "react";
import VideoPlayer from "./videoPlayer";
import AudioPlayer from "./audioPlayer";

interface MediaPlayerWrapperProps {
  videoId: number;
  cloudflarePlaybackHls?: string | null;
  cloudflarePlaybackDash?: string | null;
  cloudflareThumbnail?: string | null;
  mp4Url?: string | null;
  disableOverlay?: boolean;
}

export default function MediaPlayerWrapper({
  videoId,
  cloudflarePlaybackHls,
  cloudflarePlaybackDash,
  cloudflareThumbnail,
  mp4Url,
  disableOverlay = false,
}: MediaPlayerWrapperProps) {
  const [mode, setMode] = useState<"video" | "audio">("video");
  const [currentTime, setCurrentTime] = useState(0);
  const playerContainerRef = useRef<HTMLDivElement>(null);

  // Get current time from active player before switching
  const captureCurrentTime = () => {
    const container = playerContainerRef.current;
    if (!container) return;

    const mediaElement = container.querySelector<
      HTMLVideoElement | HTMLAudioElement
    >("video, audio");
    if (mediaElement && !isNaN(mediaElement.currentTime)) {
      setCurrentTime(mediaElement.currentTime);
    }
  };

  const switchToAudio = () => {
    captureCurrentTime();
    setMode("audio");
  };

  const switchToVideo = () => {
    captureCurrentTime();
    setMode("video");
  };

  return (
    <div ref={playerContainerRef} className="w-full aspect-video max-h-[70vh]">
      {mode === "video" ? (
        <VideoPlayer
          videoId={videoId}
          cloudflarePlaybackHls={cloudflarePlaybackHls}
          cloudflarePlaybackDash={cloudflarePlaybackDash}
          cloudflareThumbnail={cloudflareThumbnail}
          mp4Url={mp4Url}
          disableOverlay={disableOverlay}
          onSwitchToAudio={switchToAudio}
          currentTime={currentTime}
        />
      ) : (
        <AudioPlayer
          videoId={videoId}
          cloudflarePlaybackHls={cloudflarePlaybackHls}
          cloudflarePlaybackDash={cloudflarePlaybackDash}
          cloudflareThumbnail={cloudflareThumbnail}
          onSwitchToVideo={switchToVideo}
          currentTime={currentTime}
        />
      )}
    </div>
  );
}
