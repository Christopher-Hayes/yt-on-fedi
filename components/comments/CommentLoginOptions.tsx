"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, Check, ExternalLink } from "lucide-react";

interface CommentLoginOptionsProps {
  postUrl: string | null;
  onShowLoginForm: () => void;
}

export default function CommentLoginOptions({
  postUrl,
  onShowLoginForm,
}: CommentLoginOptionsProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyUrl = async () => {
    if (!postUrl) return;
    await navigator.clipboard.writeText(postUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Option 1: Copy URL */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold">
            A
          </span>
          <span>
            Open in Mastodon{" "}
            <span className="text-muted-foreground font-light">
              (or any fediverse client)
            </span>
          </span>
        </div>
        <p className="text-xs text-muted-foreground ml-8">
          Copy this URL and paste it into Mastodon search to interact.
        </p>
        {postUrl ? (
          <div className="ml-8 flex gap-2">
            <div className="max-w-96 flex-1 relative group">
              <Input
                value={postUrl}
                readOnly
                className="pr-10 font-mono text-xs cursor-pointer"
                onClick={handleCopyUrl}
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-secondary rounded"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-green-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="ml-8 text-xs text-muted-foreground">
            Loading URL...
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-secondary px-1.5 pt-1 pb-0.5 rounded tracking-wider text-muted-foreground">
            or
          </span>
        </div>
      </div>

      {/* Option 2: Login */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold">
            B
          </span>
          <span>Comment from here</span>
        </div>
        <p className="text-xs text-muted-foreground ml-8">
          When you connect your Mastodon account, you allow this website to post
          a reply on your behalf.
        </p>
        <div className="ml-8">
          <Button onClick={onShowLoginForm} variant="outline">
            <ExternalLink className="mr-2 h-4 w-4" />
            Connect your Mastodon account
          </Button>
        </div>
      </div>
    </div>
  );
}
