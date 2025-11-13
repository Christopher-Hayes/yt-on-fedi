import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { userQueries, type User } from "@/util/databaseD1";
import ProfileForm from "./ProfileForm";

export default async function ProfilePage() {
  const session = await auth();
  if (!session) {
    redirect("/admin/login");
  }

  const user = (await userQueries.get.get()) as User | undefined;

  if (!user) {
    return (
      <div className="container mx-auto p-8">
        <h1 className="mb-4 text-2xl font-bold">Profile Settings</h1>
        <p className="text-red-500">User not found</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-2xl p-8">
      <h1 className="mb-2 text-3xl font-bold">Profile Settings</h1>
      <p className="mb-8 text-muted-foreground">
        Update your display name, bio, and avatar. These will be shown on the
        fediverse.
      </p>

      <ProfileForm user={user} />
    </div>
  );
}
