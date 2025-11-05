import type { CustomEmoji } from "@/util/emoji";
import EmojiText from "@/components/emojiText";
import EmojiHtml from "@/components/emojiHtml";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ExternalLink } from "lucide-react";

export type SimpleActorProfile = {
  id?: string;
  name?: unknown;
  preferredUsername?: unknown;
  url?: string;
  avatarUrl?: string;
  summary?: string;
  emojis?: CustomEmoji[];
  followersCount?: number;
  followingCount?: number;
  outboxCount?: number;
  published?: string;
};

export default function ProfileHeader({
  actor,
}: {
  actor: SimpleActorProfile;
}) {
  const username = `@${actor.preferredUsername?.toString()}`;
  const server = actor.url ? new URL(actor.url).host : undefined;
  const fullIdentifier = `${username}@${server || ""}`;

  const displayNameText =
    actor.name?.toString() ||
    actor.preferredUsername?.toString() ||
    "Unknown User";

  const bioText = actor.summary || "";

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          {/* Avatar section */}
          <Avatar className="w-24 h-24 flex-shrink-0">
            <AvatarImage src={actor.avatarUrl} alt={displayNameText} />
            <AvatarFallback className="text-2xl">
              {displayNameText.charAt(0)}
            </AvatarFallback>
          </Avatar>

          {/* Profile info section */}
          <div className="flex-1 min-w-0">
            {/* Name and handle */}
            <div className="mb-4">
              <h1 className="text-3xl font-bold mb-2">
                <EmojiText text={displayNameText} emojis={actor.emojis} />
              </h1>
              <p className="text-lg text-muted-foreground font-mono">
                {fullIdentifier}
              </p>
            </div>

            {/* Bio/Description */}
            {bioText && (
              <div className="mb-4">
                <EmojiHtml
                  html={bioText}
                  emojis={actor.emojis}
                  server={server}
                  className="prose prose-sm max-w-none"
                />
              </div>
            )}

            {/* Profile link */}
            {actor.url && (
              <div className="mb-4">
                <a
                  href={actor.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-primary hover:text-primary/80 hover:underline underline-offset-4 outline-none transition-colors"
                >
                  <ExternalLink className="h-4 w-4" />
                  View on {server || "original server"}
                </a>
              </div>
            )}
          </div>
        </div>
      </CardHeader>

      {/* Profile metadata */}
      {(actor.followersCount !== undefined ||
        actor.followingCount !== undefined ||
        actor.outboxCount !== undefined ||
        actor.published) && (
          <>
            <Separator />
            <CardContent className="pt-6">
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {actor.followersCount !== undefined && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-foreground">
                      {actor.followersCount.toLocaleString()}
                    </span>
                    <span className="text-muted-foreground">Followers</span>
                  </div>
                )}
                {actor.followingCount !== undefined && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-foreground">
                      {actor.followingCount.toLocaleString()}
                    </span>
                    <span className="text-muted-foreground">Following</span>
                  </div>
                )}
                {actor.outboxCount !== undefined && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-foreground">
                      {actor.outboxCount.toLocaleString()}
                    </span>
                    <span className="text-muted-foreground">Posts</span>
                  </div>
                )}
                {actor.published && (
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground">Joined</span>
                    <span className="font-bold text-foreground">
                      {new Date(actor.published).toLocaleDateString("en-US", {
                        year: "numeric",
                        month: "short",
                      })}
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
          </>
        )}
    </Card>
  );
}
