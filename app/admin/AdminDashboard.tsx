"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import { signOut } from "next-auth/react";
import Image from "next/image";
import type { Video, Post } from "@/util/databaseD1";
import {
  getVideos,
  createVideo,
  retryVideo,
  publishPost,
  unpublishPost,
} from "@/util/videoActions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2,
  LogOut,
  RotateCw,
  Eye,
  Upload,
  CircleOff,
  Pencil,
} from "lucide-react";

interface VideoWithPost extends Video {
  post?: Post;
}

export default function AdminDashboard() {
  const [videos, setVideos] = useState<VideoWithPost[]>([]);
  const [, startTransition] = useTransition();
  const [loading, setLoading] = useState(true);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [publishingPostId, setPublishingPostId] = useState<number | null>(null);

  function formatFileSize(bytes: number | null): string {
    if (!bytes) return "Unknown size";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let size = bytes;
    let unitIndex = 0;
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }

  useEffect(() => {
    fetchVideos();
  }, []);

  useEffect(() => {
    // Only poll when there are videos being downloaded, processed, or optimizing on Cloudflare
    const hasActiveUploads = videos.some(
      (video) =>
        video.status === "downloading" ||
        video.status === "processing" ||
        video.status === "cloudflare_processing",
    );

    if (hasActiveUploads) {
      const interval = setInterval(fetchVideos, 5000);
      return () => clearInterval(interval);
    }
  }, [videos]);

  async function fetchVideos() {
    try {
      const data = await getVideos();
      setVideos(data);
    } catch (err) {
      console.error("Error fetching videos:", err);
      if (err instanceof Error && err.message === "Unauthorized") {
        window.location.href = "/admin/login";
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleYouTubeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      await createVideo(youtubeUrl, content);
      setYoutubeUrl("");
      setContent("");
      fetchVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create video");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVideoUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      // Call a new server action for URL-based videos
      const formData = new FormData();
      formData.append("videoUrl", videoUrl);
      formData.append("title", videoTitle);
      formData.append("description", videoDescription);
      formData.append("content", content);

      const response = await fetch("/api/video/upload-url", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to upload video");
      }

      setVideoUrl("");
      setVideoTitle("");
      setVideoDescription("");
      setContent("");
      fetchVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create video");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFileUpload(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      if (!selectedFile) {
        throw new Error("Please select a file");
      }

      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("title", videoTitle);
      formData.append("description", videoDescription);
      formData.append("content", content);

      const response = await fetch("/api/video/upload-file", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to upload video");
      }

      setSelectedFile(null);
      setVideoTitle("");
      setVideoDescription("");
      setContent("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      fetchVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload video");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublish(postId: number) {
    setPublishingPostId(postId);
    startTransition(async () => {
      try {
        await publishPost(postId);
        fetchVideos();
      } catch (err) {
        console.error("Error publishing post:", err);
      } finally {
        setPublishingPostId(null);
      }
    });
  }

  async function handleUnpublish(postId: number) {
    setPublishingPostId(postId);
    startTransition(async () => {
      try {
        await unpublishPost(postId);
        fetchVideos();
      } catch (err) {
        console.error("Error unpublishing post:", err);
      } finally {
        setPublishingPostId(null);
      }
    });
  }

  async function handleRetry(videoId: number) {
    startTransition(async () => {
      try {
        await retryVideo(videoId);
        fetchVideos();
      } catch (err) {
        console.error("Error retrying video:", err);
      }
    });
  }

  async function handleLogout() {
    await signOut({ callbackUrl: "/admin/login" });
  }

  function getStatusVariant(
    status: string,
  ): "default" | "secondary" | "destructive" | "outline" {
    const variants = {
      pending: "secondary" as const,
      downloading: "default" as const,
      processing: "outline" as const,
      cloudflare_processing: "outline" as const,
      ready: "default" as const,
      error: "destructive" as const,
    };
    return variants[status as keyof typeof variants] || "secondary";
  }

  function getStatusLabel(status: string): string {
    if (status === "cloudflare_processing") {
      return "processing";
    }
    return status;
  }

  return (
    <div className="min-h-screen p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold">Admin Dashboard</h1>
          <div className="flex gap-2">
            <Button
              onClick={() => (window.location.href = "/admin/profile")}
              variant="outline"
            >
              Profile Settings
            </Button>
            <Button onClick={handleLogout} variant="outline">
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </Button>
          </div>
        </div>

        {/* Add Video Form */}
        <Card className="mb-8 border-border">
          <CardHeader>
            <CardTitle>Add New Video</CardTitle>
            <CardDescription>
              Upload a video from YouTube, a direct URL, or a local file
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="youtube" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="youtube">YouTube</TabsTrigger>
                <TabsTrigger value="url">Video URL</TabsTrigger>
                <TabsTrigger value="file">Local File</TabsTrigger>
              </TabsList>

              <TabsContent value="youtube">
                <form onSubmit={handleYouTubeSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="youtubeUrl">YouTube URL</Label>
                    <Input
                      type="url"
                      id="youtubeUrl"
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="bg-background border-border"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="content">Post Content (optional)</Label>
                    <Textarea
                      id="content"
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Check out this amazing video..."
                      className="bg-background border-border"
                      rows={3}
                    />
                  </div>

                  {error && (
                    <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg">
                      {error}
                    </div>
                  )}

                  <Button type="submit" disabled={submitting} variant="default">
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Adding...
                      </>
                    ) : (
                      "Add Video"
                    )}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="url">
                <form onSubmit={handleVideoUrlSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="videoUrl">Video URL</Label>
                    <Input
                      type="url"
                      id="videoUrl"
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      placeholder="https://example.com/video.mp4"
                      className="bg-background border-border"
                      required
                    />
                    <p className="text-sm text-muted-foreground">
                      Direct link to a video file (MP4, WebM, etc.)
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="videoTitle">Title</Label>
                    <Input
                      type="text"
                      id="videoTitle"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Video title"
                      className="bg-background border-border"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="videoDesc">Description (optional)</Label>
                    <Textarea
                      id="videoDesc"
                      value={videoDescription}
                      onChange={(e) => setVideoDescription(e.target.value)}
                      placeholder="Video description"
                      className="bg-background border-border"
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="urlContent">Post Content (optional)</Label>
                    <Textarea
                      id="urlContent"
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Check out this video..."
                      className="bg-background border-border"
                      rows={3}
                    />
                  </div>

                  {error && (
                    <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg">
                      {error}
                    </div>
                  )}

                  <Button type="submit" disabled={submitting} variant="default">
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Adding...
                      </>
                    ) : (
                      "Add Video"
                    )}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="file">
                <form onSubmit={handleFileUpload} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="videoFile">Video File</Label>
                    <Input
                      type="file"
                      id="videoFile"
                      ref={fileInputRef}
                      onChange={(e) =>
                        setSelectedFile(e.target.files?.[0] || null)
                      }
                      accept="video/*"
                      className="bg-background border-border"
                      required
                    />
                    <p className="text-sm text-muted-foreground">
                      Upload a local video file
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="fileTitle">Title</Label>
                    <Input
                      type="text"
                      id="fileTitle"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Video title"
                      className="bg-background border-border"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="fileDesc">Description (optional)</Label>
                    <Textarea
                      id="fileDesc"
                      value={videoDescription}
                      onChange={(e) => setVideoDescription(e.target.value)}
                      placeholder="Video description"
                      className="bg-background border-border"
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="fileContent">Post Content (optional)</Label>
                    <Textarea
                      id="fileContent"
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Check out this video..."
                      className="bg-background border-border"
                      rows={3}
                    />
                  </div>

                  {error && (
                    <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg">
                      {error}
                    </div>
                  )}

                  <Button type="submit" disabled={submitting} variant="default">
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      "Upload Video"
                    )}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Videos List */}
        <Card className="border-border">
          <CardHeader>
            <CardTitle>Videos</CardTitle>
            <CardDescription>Manage your video posts</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8 flex items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading...
              </div>
            ) : videos.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No videos yet. Add your first video above!
              </div>
            ) : (
              <div className="space-y-4">
                {videos.map((video) => (
                  <Card
                    key={video.id}
                    className="relative overflow-hidden border-border hover:border-primary/50 transition-colors"
                  >
                    {(video.status === "downloading" ||
                      video.status === "processing") && (
                      <div className="absolute z-10 bottom-0 left-0 right-0 h-1 bg-secondary">
                        <div
                          className="h-full bg-primary transition-all duration-500 ease-out"
                          style={{ width: `${video.download_progress ?? 0}%` }}
                        />
                      </div>
                    )}
                    <CardContent className="p-0">
                      <div className="grid grid-cols-1 sm:grid-cols-[300px_1fr] gap-4">
                        <div className="w-full h-28 sm:h-32 lg:h-full relative overflow-hidden bg-secondary">
                          {video.thumbnail_url && (
                            <Image
                              src={video.thumbnail_url}
                              alt={video.title}
                              className="object-cover"
                              fill
                              sizes="(max-width: 640px) 100vw, 200px"
                            />
                          )}
                        </div>
                        <div className="flex-1 flex flex-col p-4">
                          <div className="grow flex items-start justify-between gap-2 mb-2">
                            <div className="flex-1 min-w-0">
                              <h3 className="font-bold text-lg break-words">
                                {video.title}
                              </h3>
                              {video.source_type === "youtube" &&
                                video.youtube_url && (
                                  <p className="text-sm text-muted-foreground break-all">
                                    <span>{video.youtube_url}</span>
                                  </p>
                                )}
                              {video.source_type === "url" &&
                                video.source_url && (
                                  <p className="text-sm text-muted-foreground break-all">
                                    <span className="opacity-70">
                                      Video URL:{" "}
                                    </span>
                                    <span>{video.source_url}</span>
                                  </p>
                                )}
                              {video.source_type === "local" && (
                                <p className="text-sm text-muted-foreground">
                                  <span className="opacity-70">
                                    Local file upload
                                  </span>
                                  {video.source_url && (
                                    <span> ({video.source_url})</span>
                                  )}
                                </p>
                              )}
                              {video.file_size && (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {formatFileSize(video.file_size)}
                                  {video.file_size > 200_000_000 && (
                                    <span className="ml-2">
                                      Too large to embed on Mastodon, only video
                                      link is shared. (Max: 100 MB)
                                    </span>
                                  )}
                                </p>
                              )}
                              {video.status === "downloading" &&
                                video.download_progress != null && (
                                  <p className="text-xs text-primary font-medium mt-1">
                                    {video.source_type === "youtube"
                                      ? `Downloading from YouTube: ${video.download_progress}%`
                                      : `Downloading: ${video.download_progress}%`}
                                  </p>
                                )}
                              {video.status === "cloudflare_processing" && (
                                <p className="text-xs text-primary font-medium mt-1 flex items-center gap-1">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Cloudflare is optimizing the video...
                                </p>
                              )}
                              {video.status === "processing" &&
                                video.download_progress != null && (
                                  <div className="text-xs font-medium mt-1 space-y-0.5">
                                    {video.source_type === "youtube" ? (
                                      // YouTube-specific progress steps
                                      <>
                                        {video.download_progress < 20 ? (
                                          <p className="text-primary">
                                            Downloading from YouTube:{" "}
                                            {Math.round(
                                              (video.download_progress / 20) *
                                                100,
                                            )}
                                            %
                                          </p>
                                        ) : video.download_progress < 50 ? (
                                          <>
                                            <p className="text-green-600">
                                              ✓ Download complete
                                            </p>
                                            <p className="text-primary">
                                              Uploading HD video to Cloudflare:{" "}
                                              {Math.round(
                                                ((video.download_progress -
                                                  20) /
                                                  30) *
                                                  100,
                                              )}
                                              %
                                            </p>
                                          </>
                                        ) : video.download_progress < 70 ? (
                                          <>
                                            <p className="text-green-600">
                                              ✓ Download complete
                                            </p>
                                            <p className="text-green-600">
                                              ✓ HD video uploaded
                                            </p>
                                            <p className="text-primary">
                                              Compressing & uploading embed
                                              video:{" "}
                                              {Math.round(
                                                ((video.download_progress -
                                                  50) /
                                                  20) *
                                                  100,
                                              )}
                                              %
                                            </p>
                                          </>
                                        ) : video.download_progress < 85 ? (
                                          <>
                                            <p className="text-green-600">
                                              ✓ Download complete
                                            </p>
                                            <p className="text-green-600">
                                              ✓ HD video uploaded
                                            </p>
                                            <p className="text-green-600">
                                              ✓ Embed video uploaded
                                            </p>
                                            <p className="text-primary">
                                              Processing subtitles:{" "}
                                              {Math.round(
                                                ((video.download_progress -
                                                  70) /
                                                  15) *
                                                  100,
                                              )}
                                              %
                                            </p>
                                          </>
                                        ) : (
                                          <>
                                            <p className="text-green-600">
                                              ✓ Download complete
                                            </p>
                                            <p className="text-green-600">
                                              ✓ HD video uploaded
                                            </p>
                                            <p className="text-green-600">
                                              ✓ Embed video uploaded
                                            </p>
                                            <p className="text-green-600">
                                              ✓ Subtitles processed
                                            </p>
                                            <p className="text-primary">
                                              Finalizing:{" "}
                                              {Math.round(
                                                ((video.download_progress -
                                                  85) /
                                                  15) *
                                                  100,
                                              )}
                                              %
                                            </p>
                                          </>
                                        )}
                                      </>
                                    ) : (
                                      // Simplified progress for local/URL videos
                                      <>
                                        {video.download_progress < 30 ? (
                                          <p className="text-primary">
                                            {video.source_type === "url"
                                              ? "Downloading video"
                                              : "Processing video"}
                                            : {video.download_progress}%
                                          </p>
                                        ) : video.download_progress < 80 ? (
                                          <>
                                            {video.source_type === "url" && (
                                              <p className="text-green-600">
                                                ✓ Download complete
                                              </p>
                                            )}
                                            <p className="text-primary">
                                              Uploading to Cloudflare:{" "}
                                              {Math.round(
                                                ((video.download_progress -
                                                  30) /
                                                  50) *
                                                  100,
                                              )}
                                              %
                                            </p>
                                          </>
                                        ) : (
                                          <>
                                            {video.source_type === "url" && (
                                              <p className="text-green-600">
                                                ✓ Download complete
                                              </p>
                                            )}
                                            <p className="text-green-600">
                                              ✓ Upload complete
                                            </p>
                                            <p className="text-primary">
                                              Finalizing:{" "}
                                              {video.download_progress}%
                                            </p>
                                          </>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )}
                            </div>
                            <Badge variant={getStatusVariant(video.status)}>
                              {getStatusLabel(video.status)}
                            </Badge>
                          </div>

                          {video.tags &&
                            (() => {
                              try {
                                const tags = JSON.parse(video.tags);
                                if (Array.isArray(tags) && tags.length > 0) {
                                  return (
                                    <div className="flex flex-wrap gap-1 mb-2">
                                      {tags.slice(0, 5).map((tag, idx) => (
                                        <Badge
                                          key={idx}
                                          variant="secondary"
                                          className="text-xs"
                                        >
                                          #{tag}
                                        </Badge>
                                      ))}
                                      {tags.length > 5 && (
                                        <Badge
                                          variant="outline"
                                          className="text-xs"
                                        >
                                          +{tags.length - 5} more
                                        </Badge>
                                      )}
                                    </div>
                                  );
                                }
                              } catch {
                                // Invalid JSON, ignore
                              }
                              return null;
                            })()}

                          {video.error_message && (
                            <div className="text-sm text-destructive mb-2">
                              Error: {video.error_message}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 mt-3">
                            {video.status === "error" && (
                              <Button
                                onClick={() => handleRetry(video.id)}
                                variant="default"
                                size="sm"
                                className="flex-shrink-0"
                              >
                                <RotateCw className="mr-2 h-4 w-4" />
                                Retry
                              </Button>
                            )}
                            {(video.status === "ready" ||
                              video.status === "cloudflare_processing") &&
                              video.post && (
                                <>
                                  {video.post.is_published ? (
                                    <>
                                      <Button
                                        onClick={() =>
                                          handleUnpublish(video.post!.id)
                                        }
                                        variant="secondary"
                                        size="sm"
                                        className="flex-shrink-0"
                                        disabled={
                                          publishingPostId === video.post!.id
                                        }
                                      >
                                        {publishingPostId === video.post!.id ? (
                                          <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            Unpublishing...
                                          </>
                                        ) : (
                                          <>
                                            <CircleOff className="mr-2 h-4 w-4" />
                                            Unpublish
                                          </>
                                        )}
                                      </Button>
                                      {process.env.NODE_ENV ===
                                        "development" && (
                                        <Button
                                          asChild
                                          variant="outline"
                                          size="sm"
                                          className="flex-shrink-0"
                                        >
                                          <a
                                            href={`/watch/${video.id}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            <Eye className="mr-2 h-4 w-4" />
                                            View Post (Local)
                                          </a>
                                        </Button>
                                      )}
                                      {process.env.NEXT_PUBLIC_SERVER_DOMAIN ? (
                                        <Button
                                          asChild
                                          variant="outline"
                                          size="sm"
                                          className="flex-shrink-0"
                                        >
                                          <a
                                            href={`https://${process.env.NEXT_PUBLIC_SERVER_DOMAIN}/watch/${video.id}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            <Eye className="mr-2 h-4 w-4" />
                                            View Post (Server)
                                          </a>
                                        </Button>
                                      ) : (
                                        <span>Server domain not set</span>
                                      )}
                                    </>
                                  ) : (
                                    <Button
                                      onClick={() =>
                                        handlePublish(video.post!.id)
                                      }
                                      variant="default"
                                      size="sm"
                                      className="flex-shrink-0"
                                      disabled={
                                        publishingPostId === video.post!.id
                                      }
                                    >
                                      {publishingPostId === video.post!.id ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          Publishing...
                                        </>
                                      ) : (
                                        <>
                                          <Upload className="mr-2 h-4 w-4" />
                                          Publish
                                        </>
                                      )}
                                    </Button>
                                  )}
                                </>
                              )}
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="ml-auto flex-shrink-0"
                              title="Edit this video"
                            >
                              <a href={`/admin/video/${video.id}`}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit
                              </a>
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
