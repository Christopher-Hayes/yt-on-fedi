"use client";

import { useMemo, useState, useEffect } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { RelativeTime } from "@/components/relativeTime";
import { fetchEmojiUrl } from "@/util/emojiActions";

export interface Reply {
  id: number;
  ap_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  actor_url: string;
  content: string;
  published_at: string;
}

// Remove the leading fediverse mention (e.g., @videos) that precedes most replies
// so the comment UI shows only the actual message content.
function stripLeadingMention(html: string): string {
  return html.replace(
    /^([\s\n]*<p>\s*)(?:<span[^>]*class="h-card"[^>]*>\s*)?<a[^>]*class="u-url mention"[^>]*>.*?<\/a>\s*(?:<\/span>)?\s*/i,
    "$1",
  );
}

// Extract server from actor URL
function extractServer(actorUrl: string): string {
  try {
    const url = new URL(actorUrl);
    return url.hostname;
  } catch {
    return "";
  }
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface CommentCardProps {
  reply: Reply;
}

export default function CommentCard({ reply }: CommentCardProps) {
  const [processedContent, setProcessedContent] = useState(() =>
    stripLeadingMention(reply.content),
  );

  useEffect(() => {
    async function processEmojis() {
      const cleaned = stripLeadingMention(reply.content);
      const server = extractServer(reply.actor_url);

      if (!server) {
        setProcessedContent(cleaned);
        return;
      }

      // Find all emoji shortcodes in the content
      const emojiRegex = /:[\w]+:/g;
      const matches = cleaned.match(emojiRegex);

      if (!matches || matches.length === 0) {
        setProcessedContent(cleaned);
        return;
      }

      let result = cleaned;

      // Fetch and replace each emoji
      for (const shortcode of matches) {
        const imageUrl = await fetchEmojiUrl(server, shortcode);
        if (imageUrl) {
          const imgTag = `<img src="${imageUrl}" alt="${shortcode}" title="${shortcode}" class="inline-emoji" loading="lazy" />`;
          result = result.replace(
            new RegExp(escapeRegExp(shortcode), "g"),
            imgTag,
          );
        }
      }

      setProcessedContent(result);
    }

    processEmojis();
  }, [reply.content, reply.actor_url]);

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
          dangerouslySetInnerHTML={{ __html: processedContent }}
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
