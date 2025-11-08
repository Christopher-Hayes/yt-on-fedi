import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { oauthTokenQueries, type OAuthToken } from "@/util/databaseD1";

/**
 * Logout endpoint - clear OAuth cookies and revoke token
 * POST /api/oauth/logout
 */
export async function POST() {
  const cookieStore = await cookies();

  // Get current authentication
  const instanceUrl = cookieStore.get("mastodon_instance")?.value;
  const username = cookieStore.get("mastodon_username")?.value;

  // Delete token from database if exists
  if (instanceUrl && username) {
    try {
      const tokenRecord = (await oauthTokenQueries.getByInstanceAndUsername.get(
        instanceUrl,
        username,
      )) as OAuthToken | undefined;

      if (tokenRecord) {
        await oauthTokenQueries.delete.run(tokenRecord.id);
        console.log(
          `[OAuth Logout] Deleted token for ${username}@${instanceUrl}`,
        );
      }
    } catch (error) {
      console.error("[OAuth Logout] Failed to delete token:", error);
      // Continue with logout even if token deletion fails
    }
  }

  // Delete the OAuth cookies
  cookieStore.delete("mastodon_instance");
  cookieStore.delete("mastodon_username");

  return NextResponse.json({ success: true });
}
