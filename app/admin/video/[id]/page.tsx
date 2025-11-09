import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { EditVideoForm } from "./EditVideoForm";
import { getVideo } from "@/util/videoActions";

export default async function EditVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session) {
    redirect("/admin/login");
  }

  const { id } = await params;
  const videoId = Number.parseInt(id, 10);

  if (Number.isNaN(videoId)) {
    redirect("/admin");
  }

  try {
    const video = await getVideo(videoId);
    return <EditVideoForm video={video} />;
  } catch (error) {
    console.error("Error fetching video:", error);
    redirect("/admin");
  }
}
