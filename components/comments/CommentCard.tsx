"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";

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

interface CommentCardProps {
  reply: Reply;
}

export default function CommentCard({ reply }: CommentCardProps) {
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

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
            <div className="text-xs text-muted-foreground">
              {formatDate(reply.published_at)}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div
          className="prose prose-sm dark:prose-invert max-w-none"
          // Content is already sanitized on the server when received
          dangerouslySetInnerHTML={{ __html: reply.content }}
        />
      </CardContent>
      <CardFooter>
        <a
          href={reply.ap_id}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-muted-foreground hover:underline"
        >
          View on Fediverse →
        </a>
      </CardFooter>
    </Card>
  );
}
