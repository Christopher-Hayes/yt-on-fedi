import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watch on hayes.software",
  description: "A youtube mirror for videos I share on Mastodon.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
