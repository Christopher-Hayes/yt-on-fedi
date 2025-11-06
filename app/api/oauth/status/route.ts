import { NextResponse } from "next/server";
import { cookies } from "next/headers";

/**
 * Check if user is authenticated via Mastodon OAuth
 * GET /api/oauth/status
 */
export async function GET() {
  console.log("[OAuth Status] Checking authentication cookies...");

  const cookieStore = await cookies();
  const instance = cookieStore.get("mastodon_instance");
  const username = cookieStore.get("mastodon_username");

  console.log("[OAuth Status] Cookies found:", {
    instance: instance?.value || "none",
    username: username?.value || "none",
  });

  if (instance && username) {
    console.log("[OAuth Status] User is authenticated");
    return NextResponse.json({
      authenticated: true,
      instance: instance.value,
      username: username.value,
    });
  }

  console.log("[OAuth Status] User is NOT authenticated");
  return NextResponse.json({
    authenticated: false,
  });
}
