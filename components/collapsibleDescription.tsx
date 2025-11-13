"use client";

import { useState } from "react";

interface CollapsibleDescriptionProps {
  description: string;
  maxLines?: number;
  className?: string;
}

export default function CollapsibleDescription({
  description,
  maxLines = 3,
  className,
}: CollapsibleDescriptionProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className={`bg-secondary/40 rounded-xl p-4 ${className}`}>
      <div
        className={`text-sm text-muted-foreground whitespace-pre-wrap ${
          !isExpanded ? "line-clamp-3" : ""
        }`}
      >
        {description}
      </div>
      {description.split("\n").length > maxLines || description.length > 200 ? (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="mt-2 text-sm font-semibold hover:underline"
        >
          {isExpanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}
