"use client";

import { Loader2, MessageSquare } from "lucide-react";
import CommentCard, { type Reply } from "./CommentCard";

interface CommentListProps {
  loading: boolean;
  replies: Reply[];
  className?: string;
}

export default function CommentList({
  className,
  loading,
  replies,
}: CommentListProps) {
  if (loading) {
    return (
      <div className={`flex items-center justify-center py-8 ${className}`}>
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (replies.length === 0) {
    return (
      <div
        className={`text-center py-8 text-muted-foreground border border-secondary/50 rounded-xl ${className}`}
      >
        <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-50" />
        <p className="opacity-70">All quiet on the fediverse.</p>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {replies.map((reply) => (
        <CommentCard key={reply.id} reply={reply} />
      ))}
    </div>
  );
}
