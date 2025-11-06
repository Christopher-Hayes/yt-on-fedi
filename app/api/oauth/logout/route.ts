import { NextResponse } from "next/server";
import { cookies } from "next/headers";

/**
 * Logout endpoint - clear OAuth cookies
 * POST /api/oauth/logout
 */
export async function POST() {
  const cookieStore = await cookies();

  // Delete the OAuth cookies
  cookieStore.delete("mastodon_instance");
  cookieStore.delete("mastodon_username");

  return NextResponse.json({ success: true });
}
