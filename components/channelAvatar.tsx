"use client";
import Image from "next/image";

interface ChannelAvatarProps {
  channelAvatarUrl?: string | null;
  uploaderName?: string | null;
  channelName?: string | null;
}

export default function ChannelAvatar({
  channelAvatarUrl,
  uploaderName,
  channelName,
}: ChannelAvatarProps) {
  const displayName = uploaderName || channelName || "YouTube Channel";
  const firstLetter = displayName[0] || "Y";

  if (!channelAvatarUrl) {
    // Fallback to letter avatar
    return (
      <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-2xl text-primary-foreground font-bold shrink-0">
        {firstLetter}
      </div>
    );
  }

  return (
    <>
      <Image
        src={channelAvatarUrl}
        alt={`${displayName} avatar`}
        className="rounded-full shrink-0 object-cover"
        width={48}
        height={48}
        onError={(e) => {
          // Fallback to letter avatar on error
          const target = e.currentTarget;
          target.style.display = "none";
          const fallback = target.nextElementSibling as HTMLElement;
          if (fallback) fallback.style.display = "flex";
        }}
      />
      <div
        className="w-12 h-12 bg-primary rounded-full items-center justify-center text-2xl text-primary-foreground font-bold shrink-0"
        style={{ display: "none" }}
      >
        {firstLetter}
      </div>
    </>
  );
}
