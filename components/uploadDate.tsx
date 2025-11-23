"use client";

import { Temporal } from "@js-temporal/polyfill";
import { useEffect, useState } from "react";

interface UploadDateProps {
  uploadDate: string;
  className?: string;
}

/**
 * Client-side component that displays upload dates using Temporal API.
 * Handles YouTube's YYYYMMDD format and shows relative time for recent uploads.
 * Must be client-side because datetime differs between server and client.
 */
export function UploadDate({ uploadDate, className }: UploadDateProps) {
  const [formattedDate, setFormattedDate] = useState<string>("");

  useEffect(() => {
    try {
      let instant: Temporal.Instant;

      // YouTube upload_date format is YYYYMMDD
      if (uploadDate.length === 8) {
        const year = uploadDate.substring(0, 4);
        const month = uploadDate.substring(4, 6);
        const day = uploadDate.substring(6, 8);
        // Create a PlainDate and convert to Instant at start of day in user's timezone
        const plainDate = Temporal.PlainDate.from(`${year}-${month}-${day}`);
        const zonedDateTime = plainDate.toZonedDateTime({
          timeZone: Temporal.Now.timeZoneId(),
          plainTime: Temporal.PlainTime.from("00:00:00"),
        });
        instant = zonedDateTime.toInstant();
      } else {
        // Fallback to standard date parsing
        instant = Temporal.Instant.from(uploadDate);
      }

      const now = Temporal.Now.instant();
      const duration = now.since(instant);
      const totalSeconds = duration.total("seconds");
      const totalMinutes = Math.floor(totalSeconds / 60);
      const totalHours = Math.floor(totalSeconds / 3600);

      // Show relative time for very recent uploads (< 24h)
      if (totalSeconds < 60) {
        setFormattedDate("just now");
      } else if (totalMinutes < 60) {
        setFormattedDate(`${totalMinutes} minutes ago`);
      } else if (totalHours < 24) {
        setFormattedDate(`${totalHours} hours ago`);
      } else {
        // For older uploads, show absolute date
        const zonedDate = instant.toZonedDateTimeISO(
          Temporal.Now.timeZoneId(),
        );
        const plainDate = zonedDate.toPlainDate();

        setFormattedDate(
          plainDate.toLocaleString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          }),
        );
      }
    } catch (error) {
      console.error("Error formatting upload date:", error);
      setFormattedDate(uploadDate);
    }
  }, [uploadDate]);

  return <span className={className}>{formattedDate}</span>;
}
