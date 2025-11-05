"use client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { parseFediverseUrl } from "@/util/helpers";
import { Search } from "lucide-react";
import { useState } from "react";

// Nav react component
export default function Nav() {
  const [inputValue, setInputValue] = useState("");

  const handleSubmit = () => {
    let url = inputValue;

    // Input field placeholder - use if user hits "GO" without entering a URL
    if (!url) {
      url = "@chris_hayes@fosstodon.org";
    }

    if (url) {
      const parsed = parseFediverseUrl(url);

      if (parsed) {
        if (parsed.type === "profile") {
          // Navigate to profile page using the parsed handle path
          window.location.href = `/profile/${parsed.path}`;
        } else {
          // Navigate to post page (existing behavior)
          window.location.href = `/post/${parsed.path}`;
        }
      } else {
        // Fallback to existing behavior
        url = url.replace("https://", "").replace("http://", "");
        window.location.href = `/post/${url}`;
      }
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSubmit();
    }
  };

  return (
    <nav className="w-full flex justify-center py-6 px-4 border-b border-border bg-card/50 backdrop-blur-sm">
      <div className="flex w-full max-w-2xl gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="url"
            placeholder="@chris@floss.social or post/profile URL"
            className="pl-10 bg-background border-border focus:border-primary"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyUp={handleKeyUp}
          />
        </div>
        <Button onClick={handleSubmit} variant="default">
          GO
        </Button>
      </div>
    </nav>
  );
}
