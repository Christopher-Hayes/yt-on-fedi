"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";

interface CommentLoginFormProps {
  videoId: number;
  onCancel: () => void;
  onError: (error: string) => void;
}

export default function CommentLoginForm({
  videoId,
  onCancel,
  onError,
}: CommentLoginFormProps) {
  const [instanceUrl, setInstanceUrl] = useState("");
  const [posting, setPosting] = useState(false);

  const handleMastodonLogin = async () => {
    if (!instanceUrl.trim()) {
      onError("Please enter your Mastodon instance URL");
      return;
    }

    try {
      onError(""); // Clear any previous errors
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
      console.log("[CommentLoginForm] OAuth register response:", data);

      // Redirect to Mastodon for authorization
      console.log("[CommentLoginForm] Redirecting to:", data.authUrl);
      window.location.href = data.authUrl;
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "Failed to connect to Mastodon",
      );
      setPosting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="instance" className="block text-sm font-medium mb-2">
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
          Enter the domain of your Mastodon instance (e.g., mastodon.social,
          fosstodon.org)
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
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
