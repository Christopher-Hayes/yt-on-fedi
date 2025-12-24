"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import dynamic from "next/dynamic";
import type { Video, Post } from "@/util/databaseD1";
import {
  updateVideo,
  deleteVideo,
  publishPost,
  unpublishPost,
} from "@/util/videoActions";

const MediaPlayerWrapper = dynamic(
  () => import("@/components/mediaPlayerWrapper"),
  {
    ssr: false,
  },
);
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
import {
  Loader2,
  ArrowLeft,
  Save,
  Trash2,
  Upload,
  CircleOff,
  Eye,
} from "lucide-react";

interface VideoWithPost extends Video {
  post?: Post;
}

interface EditVideoFormProps {
  video: VideoWithPost;
}

export function EditVideoForm({ video }: EditVideoFormProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);

    try {
      await updateVideo(video.id, title, description);
      setSuccess("Video updated successfully!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update video");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!video.post) return;

    startTransition(async () => {
      try {
        await publishPost(video.post!.id);
        router.refresh();
      } catch (err) {
        console.error("Error publishing post:", err);
        setError(err instanceof Error ? err.message : "Failed to publish post");
      }
    });
  }

  async function handleUnpublish() {
    if (!video.post) return;

    startTransition(async () => {
      try {
        await unpublishPost(video.post!.id);
        router.refresh();
      } catch (err) {
        console.error("Error unpublishing post:", err);
        setError(
          err instanceof Error ? err.message : "Failed to unpublish post",
        );
      }
    });
  }

  async function handleDelete() {
    if (
      !confirm(
        "Are you sure you want to delete this video? This action cannot be undone.",
      )
    ) {
      return;
    }

    startTransition(async () => {
      try {
        await deleteVideo(video.id);
        router.push("/admin");
      } catch (err) {
        console.error("Error deleting video:", err);
        setError(err instanceof Error ? err.message : "Failed to delete video");
      }
    });
  }

  function getStatusVariant(
    status: string,
  ): "default" | "secondary" | "destructive" | "outline" {
    const variants = {
      pending: "secondary" as const,
      downloading: "default" as const,
      processing: "outline" as const,
      ready: "default" as const,
      error: "destructive" as const,
    };
    return variants[status as keyof typeof variants] || "secondary";
  }

  return (
    <div className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <Button
            onClick={() => router.push("/admin")}
            variant="ghost"
            className="mb-4"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Button>
          <div className="flex items-center justify-between">
            <h1 className="text-4xl font-bold">Edit Video</h1>
            <Badge variant={getStatusVariant(video.status)}>
              {video.status}
            </Badge>
          </div>
        </div>

        {/* Video Preview */}
        <Card className="mb-6 border-border">
          <CardContent className="p-4">
            {video.status === "ready" &&
            (video.cloudflare_playback_hls ||
              video.cloudflare_playback_dash) ? (
              <div className="w-full mb-4">
                <MediaPlayerWrapper
                  videoId={video.id}
                  cloudflarePlaybackHls={video.cloudflare_playback_hls}
                  cloudflarePlaybackDash={video.cloudflare_playback_dash}
                  cloudflareThumbnail={video.cloudflare_thumbnail}
                  disableOverlay={true}
                />
              </div>
            ) : video.thumbnail_url ? (
              <div className="w-full aspect-video relative rounded overflow-hidden bg-secondary mb-4">
                <Image
                  src={video.thumbnail_url}
                  alt={video.title}
                  className="object-cover"
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                />
              </div>
            ) : null}
            {video.youtube_url && (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  <strong>YouTube URL:</strong>{" "}
                  <a
                    href={video.youtube_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    {video.youtube_url}
                  </a>
                </p>
              </div>
            )}
            <div className="space-y-2">
              {video.channel && (
                <p className="text-sm text-muted-foreground">
                  <strong>Channel:</strong> {video.channel}
                </p>
              )}
              {video.duration && (
                <p className="text-sm text-muted-foreground">
                  <strong>Duration:</strong> {Math.floor(video.duration / 60)}:
                  {String(video.duration % 60).padStart(2, "0")}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Edit Form */}
        <Card className="mb-6 border-border">
          <CardHeader>
            <CardTitle>Video Information</CardTitle>
            <CardDescription>
              Update the title and description of your video
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  type="text"
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="bg-background border-border"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="bg-background border-border"
                  rows={6}
                />
              </div>

              {error && (
                <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg">
                  {error}
                </div>
              )}

              {success && (
                <div className="bg-green-500/10 border border-green-500/20 text-green-600 px-4 py-3 rounded-lg">
                  {success}
                </div>
              )}

              <Button type="submit" disabled={saving} variant="default">
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    Save Changes
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Actions */}
        <Card className="border-border">
          <CardHeader>
            <CardTitle>Actions</CardTitle>
            <CardDescription>
              Manage the publication status and delete the video
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3">
              {video.status === "ready" && video.post && (
                <>
                  {video.post.is_published ? (
                    <Button
                      onClick={handleUnpublish}
                      variant="secondary"
                      className="flex-shrink-0"
                    >
                      <CircleOff className="mr-2 h-4 w-4" />
                      Unpublish Post
                    </Button>
                  ) : (
                    <Button
                      onClick={handlePublish}
                      variant="default"
                      className="flex-shrink-0"
                    >
                      <Upload className="mr-2 h-4 w-4" />
                      Publish Post
                    </Button>
                  )}
                  {video.post.is_published && (
                    <Button asChild variant="outline" className="flex-shrink-0">
                      <a
                        href={`/watch/${video.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        View Public Page
                      </a>
                    </Button>
                  )}
                </>
              )}
              <Button
                onClick={handleDelete}
                variant="destructive"
                className="ml-auto flex-shrink-0"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete Video
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
