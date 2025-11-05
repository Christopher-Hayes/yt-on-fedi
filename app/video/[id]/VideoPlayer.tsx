"use client";

interface VideoPlayerProps {
  videoId: number;
}

export default function VideoPlayer({ videoId }: VideoPlayerProps) {
  return (
    <div className="relative bg-black aspect-video">
      <video
        controls
        className="w-full h-full"
        preload="metadata"
        poster={`/api/video/${videoId}/thumbnail`}
      >
        <source src={`/api/video/${videoId}`} type="video/mp4" />
        Your browser does not support the video tag.
      </video>
    </div>
  );
}
