"use client";

import { useState, useEffect } from "react";
import { MessageSquare } from "lucide-react";
import { getComments, getPostUrl } from "@/util/commentActions";
import CommentLoginOptions from "@/components/comments/CommentLoginOptions";
import CommentLoginForm from "@/components/comments/CommentLoginForm";
import CommentPostForm from "@/components/comments/CommentPostForm";
import CommentList from "@/components/comments/CommentList";
import type { Reply } from "@/components/comments/CommentCard";

interface CommentSectionProps {
  videoId: number;
}

export default function CommentSection({ videoId }: CommentSectionProps) {
  const [replies, setReplies] = useState<Reply[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLoginForm, setShowLoginForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [postUrl, setPostUrl] = useState<string | null>(null);

  // Load comments and post URL
  useEffect(() => {
    const loadInitialData = async () => {
      await loadComments();
      const url = await getPostUrl(videoId);
      setPostUrl(url);
    };
    loadInitialData();
    checkAuthentication();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const loadComments = async () => {
    try {
      setLoading(true);
      const replies = await getComments(videoId);
      setReplies(replies);
    } catch (error) {
      console.error("Failed to load comments:", error);
      setReplies([]);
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

  const handleCommentSuccess = () => {
    // Reload comments after 2 seconds to allow federation
    setTimeout(() => loadComments(), 2000);
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
  };

  return (
    <div className="mt-8">
      {/* Header and login card in two-column layout on desktop */}
      <div className="flex flex-col gap-8 mb-6 items-start">
        {/* Comment form - compact card on the right on desktop */}
        <div className="w-full flex flex-wrap lg:flex-nowrap gap-8 md:gap-12 items-start">
          <div className="bg-secondary/40 rounded-xl p-4 lg:w-full max-w-[440px]">
            <h3 className="font-semibold mb-3">Join the conversation</h3>

            {!isAuthenticated && !showLoginForm && (
              <CommentLoginOptions
                postUrl={postUrl}
                onShowLoginForm={() => setShowLoginForm(true)}
              />
            )}

            {!isAuthenticated && showLoginForm && (
              <CommentLoginForm
                videoId={videoId}
                onCancel={() => setShowLoginForm(false)}
                onError={setError}
              />
            )}

            {isAuthenticated && (
              <CommentPostForm
                videoId={videoId}
                onSuccess={handleCommentSuccess}
                onError={setError}
                onLogout={handleLogout}
              />
            )}

            {error && (
              <div className="mt-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm">
                {error}
              </div>
            )}
          </div>

          <div className="grow flex flex-col gap-8">
            <header className="grow">
              <h2 className="text-2xl font-bold mb-2 flex items-center gap-4">
                <MessageSquare className="size-8 md:size-6" />
                Comments from the Fediverse
              </h2>
              <p className="text-sm text-muted-foreground">
                Join the conversation from anywhere on the fediverse.
              </p>
            </header>

            {/* Comments list */}
            <CommentList loading={loading} replies={replies} />
          </div>
        </div>
      </div>
    </div>
  );
}
