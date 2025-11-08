"use client";

import { useState, useEffect } from "react";
import DOMPurify from "isomorphic-dompurify";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Loader2, MessageSquare } from "lucide-react";

interface Reply {
  id: number;
  ap_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  actor_url: string;
  content: string;
  published_at: string;
}

interface CommentSectionProps {
  videoId: number;
}

export default function CommentSection({ videoId }: CommentSectionProps) {
  const [replies, setReplies] = useState<Reply[]>([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);
  const [instanceUrl, setInstanceUrl] = useState("");
  const [commentText, setCommentText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [successMessage, setSuccessMessage] = useState(false);

  // Load comments
  useEffect(() => {
    const loadInitialComments = async () => {
      await loadComments();
    };
    loadInitialComments();
    checkAuthentication();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const loadComments = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/comments/${videoId}`);
      if (response.ok) {
        const data = await response.json();
        setReplies(data.replies || []);
      }
    } catch (error) {
      console.error("Failed to load comments:", error);
    } finally {
      setLoading(false);
    }
  };

  const checkAuthentication = async () => {
    console.log("[CommentSection] Checking authentication...");

    // Check if user just completed OAuth
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth_success")) {
      console.log(
        "[CommentSection] Found oauth_success in URL, setting authenticated=true",
      );
      setIsAuthenticated(true);
      // Clean up URL
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }

    // Check if user has existing authentication cookies
    try {
      console.log("[CommentSection] Checking /api/oauth/status...");
      const response = await fetch("/api/oauth/status");
      console.log(
        "[CommentSection] Status response:",
        response.status,
        response.statusText,
      );

      if (response.ok) {
        const data = await response.json();
        console.log("[CommentSection] Auth status data:", data);
        setIsAuthenticated(data.authenticated);
        console.log(
          "[CommentSection] Set isAuthenticated to:",
          data.authenticated,
        );
      } else {
        console.log(
          "[CommentSection] Status check failed with status:",
          response.status,
        );
      }
    } catch (error) {
      console.error("[CommentSection] Failed to check auth status:", error);
    }
  };

  const handleMastodonLogin = async () => {
    if (!instanceUrl.trim()) {
      setError("Please enter your Mastodon instance URL");
      return;
    }

    try {
      setError(null);
      setPosting(true);

      // Register OAuth app with the instance
      const response = await fetch("/api/oauth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instanceUrl: instanceUrl.trim(),
          videoId: videoId.toString(),
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to register with Mastodon instance");
      }

      const data = await response.json();
      console.log("[CommentSection] OAuth register response:", data);

      // Redirect to Mastodon for authorization
      // The authUrl already has the state parameter set to the normalized instance URL
      console.log("[CommentSection] Redirecting to:", data.authUrl);
      window.location.href = data.authUrl;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Failed to connect to Mastodon",
      );
      setPosting(false);
    }
  };

  const handlePostComment = async () => {
    if (!commentText.trim()) {
      setError("Please enter a comment");
      return;
    }

    try {
      setError(null);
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

      // Reload comments after 2 seconds to allow federation
      setTimeout(() => loadComments(), 2000);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to post comment",
      );
    } finally {
      setPosting(false);
    }
  };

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
    <div className="mt-8">
      {/* Header and login card in two-column layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 mb-6 items-start">
        <div>
          <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
            <MessageSquare className="w-6 h-6" />
            Comments from the Fediverse
          </h2>
          <p className="text-sm text-muted-foreground">
            Join the conversation from anywhere in the fediverse
          </p>
        </div>

        {/* Comment form - compact card on the right on desktop */}
        <div className="bg-secondary/40 rounded-xl p-4 lg:min-w-[400px]">
          <h3 className="font-semibold mb-1">Join the conversation</h3>
          <p className="text-sm text-muted-foreground mb-4">
            {isAuthenticated
              ? "Post a comment using your Mastodon account"
              : "Log in with your Mastodon account to comment"}
          </p>

          {!isAuthenticated && !showLoginForm && (
            <Button onClick={() => setShowLoginForm(true)} className="w-full">
              Login with Mastodon
            </Button>
          )}

          {!isAuthenticated && showLoginForm && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="instance"
                  className="block text-sm font-medium mb-2"
                >
                  Your Mastodon instance
                </label>
                <Input
                  id="instance"
                  type="text"
                  placeholder="mastodon.social"
                  value={instanceUrl}
                  onChange={(e) => setInstanceUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleMastodonLogin()}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Enter the domain of your Mastodon instance (e.g.,
                  mastodon.social, fosstodon.org)
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleMastodonLogin}
                  disabled={posting}
                  className="flex-1"
                >
                  {posting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Continue
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowLoginForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {isAuthenticated && (
            <div className="space-y-4">
              <Textarea
                placeholder="Write your comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                rows={4}
              />
              <div className="flex gap-2">
                <Button
                  onClick={handlePostComment}
                  disabled={posting}
                  className="flex-1"
                >
                  {posting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Post Comment
                </Button>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await fetch("/api/oauth/logout", { method: "POST" });
                    setIsAuthenticated(false);
                    setCommentText("");
                  }}
                >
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
                    <strong>Comment posted successfully!</strong> It will appear
                    shortly across the fediverse.
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm">
              {error}
            </div>
          )}
        </div>
      </div>

      {/* Comments list */}
      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : replies.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground border border-secondary/50 rounded-xl">
          <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-50" />
          <p>No comments yet. Be the first to comment!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {replies.map((reply) => (
            <Card key={reply.id}>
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
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(reply.content, {
                      ALLOWED_TAGS: [
                        "p",
                        "br",
                        "a",
                        "strong",
                        "em",
                        "b",
                        "i",
                        "u",
                        "span",
                        "ul",
                        "ol",
                        "li",
                        "blockquote",
                        "code",
                        "pre",
                      ],
                      ALLOWED_ATTR: ["href", "rel", "class", "target"],
                    }),
                  }}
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
          ))}
        </div>
      )}
    </div>
  );
}
