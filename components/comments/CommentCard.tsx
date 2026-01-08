"use client";

import { useMemo } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { RelativeTime } from "@/components/relativeTime";
import type { CustomEmoji } from "@/util/emojiTypes";
import { replaceCustomEmojis } from "@/util/emojiRender";

export interface Reply {
  id: number;
  ap_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  actor_url: string;
  content: string;
  published_at: string;
  emojis?: CustomEmoji[];
}

// Remove the leading fediverse mention (e.g., @videos) that precedes most replies
// so the comment UI shows only the actual message content.
function stripLeadingMention(html: string): string {
  return html.replace(
    /^([\s\n]*<p>\s*)(?:<span[^>]*class="h-card"[^>]*>\s*)?<a[^>]*class="u-url mention"[^>]*>.*?<\/a>\s*(?:<\/span>)?\s*/i,
    "$1",
  );
}

interface CommentCardProps {
  reply: Reply;
}

export default function CommentCard({ reply }: CommentCardProps) {
  const renderedContent = useMemo(() => {
    const cleaned = stripLeadingMention(reply.content);
    const emojis = reply.emojis ?? [];

    console.log("[CommentCard] Processing emojis:", {
      replyId: reply.id,
      emojiCount: emojis.length,
      emojis: emojis.map((e) => ({ name: e.name, url: e.url })),
      contentPreview: cleaned.substring(0, 100),
    });

    if (emojis.length === 0) {
      return cleaned;
    }

    const result = replaceCustomEmojis(cleaned, emojis);
    console.log(
      "[CommentCard] Replacement result preview:",
      result.substring(0, 200),
    );
    return result;
  }, [reply.content, reply.emojis, reply.id]);

  return (
    <Card className="bg-secondary/40 border-secondary/40">
      <CardHeader>
        <div className="flex items-start gap-3">
          <Avatar>
            <AvatarImage src={reply.actor_avatar_url || undefined} />
            <AvatarFallback>
              {reply.actor_display_name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <a
                href={reply.actor_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold hover:underline"
              >
                {reply.actor_display_name}
              </a>
              <span className="text-sm text-muted-foreground">
                @{reply.actor_username}
              </span>
            </div>
            <RelativeTime
              dateString={reply.published_at}
              className="text-xs text-muted-foreground"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div
          className="prose prose-sm dark:prose-invert max-w-none"
          // Content is already sanitized on the server when received
          dangerouslySetInnerHTML={{ __html: renderedContent }}
        />
      </CardContent>
      <CardFooter>
        <a
          href={reply.ap_id}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-muted-foreground hover:underline"
        >
          Open original page →
        </a>
      </CardFooter>
    </Card>
  );
}
