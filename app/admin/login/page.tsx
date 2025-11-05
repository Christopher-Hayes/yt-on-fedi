import { redirect } from "next/navigation";
import { isAuthenticated } from "@/util/auth";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  // Redirect to admin if already authenticated
  const authenticated = await isAuthenticated();
  if (authenticated) {
    redirect("/admin");
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <LoginForm />
    </div>
  );
}
