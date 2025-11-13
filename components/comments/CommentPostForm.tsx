"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";

interface CommentPostFormProps {
  videoId: number;
  onSuccess: () => void;
  onError: (error: string) => void;
  onLogout: () => void;
}

export default function CommentPostForm({
  videoId,
  onSuccess,
  onError,
  onLogout,
}: CommentPostFormProps) {
  const [commentText, setCommentText] = useState("");
  const [posting, setPosting] = useState(false);
  const [successMessage, setSuccessMessage] = useState(false);

  const handlePostComment = async () => {
    if (!commentText.trim()) {
      onError("Please enter a comment");
      return;
    }

    try {
      onError(""); // Clear any previous errors
      setPosting(true);

      const response = await fetch(`/api/comments/${videoId}/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to post comment");
      }

      // Show success message with animation
      setSuccessMessage(true);
      setCommentText("");

      // Hide success message after 4 seconds
      setTimeout(() => setSuccessMessage(false), 4000);

      // Notify parent to reload comments
      onSuccess();
    } catch (error) {
      onError(
        error instanceof Error ? error.message : "Failed to post comment",
      );
    } finally {
      setPosting(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/oauth/logout", { method: "POST" });
    setCommentText("");
    onLogout();
  };

  return (
    <div className="space-y-4">
      <Textarea
        placeholder="Write your comment..."
        value={commentText}
        onChange={(e) => setCommentText(e.target.value)}
        rows={4}
      />
      <p className="text-xs text-muted-foreground">
        Comments are posted to the fediverse via your Mastodon account.
      </p>
      <div className="flex gap-2">
        <Button
          onClick={handlePostComment}
          disabled={posting}
          className="flex-1"
        >
          {posting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Comment with Mastodon
        </Button>
        <Button variant="outline" onClick={handleLogout}>
          Logout
        </Button>
      </div>

      {/* Success message */}
      {successMessage && (
        <div className="p-3 bg-green-500/20 border border-green-500/50 text-green-700 dark:text-green-300 rounded-md text-sm flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-300">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5 flex-shrink-0"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
              clipRule="evenodd"
            />
          </svg>
          <span>
            <strong>Comment posted successfully!</strong> It will appear shortly
            across the fediverse.
          </span>
        </div>
      )}
    </div>
  );
}
