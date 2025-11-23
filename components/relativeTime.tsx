"use client";

import { Temporal } from "@js-temporal/polyfill";
import { useEffect, useState } from "react";

interface RelativeTimeProps {
  dateString: string;
  className?: string;
}

/**
 * Client-side component that displays relative time for recent dates (<24h)
 * and absolute dates for older content. Uses Temporal API for accurate time handling.
 * Must be client-side because datetime differs between server and client.
 */
export function RelativeTime({ dateString, className }: RelativeTimeProps) {
  const [formattedDate, setFormattedDate] = useState<string>("");

  useEffect(() => {
    try {
      // Parse the date string using Temporal
      const date = Temporal.Instant.from(dateString);
      const now = Temporal.Now.instant();

      // Calculate the difference
      const duration = now.since(date);
      const totalSeconds = duration.total("seconds");
      const totalMinutes = Math.floor(totalSeconds / 60);
      const totalHours = Math.floor(totalSeconds / 3600);

      // Format based on how recent the date is
      if (totalSeconds < 60) {
        setFormattedDate("just now");
      } else if (totalMinutes < 60) {
        setFormattedDate(`${totalMinutes} minutes ago`);
      } else if (totalHours < 24) {
        setFormattedDate(`${totalHours} hours ago`);
      } else {
        // For older dates, show absolute date
        const zonedDate = date.toZonedDateTimeISO(
          Temporal.Now.timeZoneId(),
        );
        const plainDate = zonedDate.toPlainDate();

        // Check if it's within the last week
        const daysAgo = Math.floor(totalSeconds / 86400);
        if (daysAgo < 7) {
          setFormattedDate(`${daysAgo}d ago`);
        } else {
          // Format as readable date
          setFormattedDate(
            plainDate.toLocaleString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            }),
          );
        }
      }
    } catch (error) {
      console.error("Error formatting date:", error);
      setFormattedDate(dateString);
    }
  }, [dateString]);

  return <span className={className}>{formattedDate}</span>;
}
