import { NextResponse } from "next/server";
import {
  oauthAppQueries,
  oauthTokenQueries,
  type OAuthApp,
} from "@/util/databaseD1";

const SERVER_DOMAIN = process.env.NEXT_PUBLIC_SERVER_DOMAIN;

/**
 * OAuth callback endpoint
 * GET /api/oauth/callback?code=...&state=...
 */
export async function GET(request: Request) {
  try {
    console.log("[OAuth Callback] ==> Callback endpoint hit!");
    const url = new URL(request.url);
    console.log("[OAuth Callback] Full URL:", url.toString());

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state"); // state should contain the instance URL
    const videoId = url.searchParams.get("video_id"); // video ID to redirect back to

    console.log("[OAuth Callback] Received params:", {
      code: code?.substring(0, 10) + "...",
      state,
      videoId,
    });

    if (!code) {
      console.log("[OAuth Callback] ERROR: Missing code parameter");
      return NextResponse.redirect(
        `https://${SERVER_DOMAIN}?error=missing_code`,
      );
    }

    if (!state) {
      console.log("[OAuth Callback] ERROR: Missing state parameter");
      return NextResponse.redirect(
        `https://${SERVER_DOMAIN}?error=missing_instance`,
      );
    }

    // Normalize the state parameter (same as register endpoint)
    let normalizedState = state.trim();
    if (
      !normalizedState.startsWith("http://") &&
      !normalizedState.startsWith("https://")
    ) {
      normalizedState = `https://${normalizedState}`;
    }
    normalizedState = normalizedState.replace(/\/$/, "");

    console.log("[OAuth Callback] Normalized state:", normalizedState);

    // Get the OAuth app for this instance
    console.log(
      "[OAuth Callback] Looking up OAuth app for instance:",
      normalizedState,
    );
    const app = (await oauthAppQueries.getByInstance.get(normalizedState)) as
      | OAuthApp
      | undefined;

    if (!app) {
      console.log(
        "[OAuth Callback] ERROR: OAuth app not found for instance:",
        normalizedState,
      );
      return NextResponse.redirect(
        `https://${SERVER_DOMAIN}?error=app_not_found`,
      );
    }

    console.log("[OAuth Callback] Found OAuth app, client_id:", app.client_id);

    // Exchange the authorization code for an access token
    console.log("[OAuth Callback] Exchanging code for access token...");

    // Build the redirect_uri to match what was used in the authorization request
    const redirectUri = videoId
      ? `https://${SERVER_DOMAIN}/api/oauth/callback?video_id=${videoId}`
      : `https://${SERVER_DOMAIN}/api/oauth/callback`;

    const tokenResponse = await fetch(`${normalizedState}/oauth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: app.client_id,
        client_secret: app.client_secret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code,
        scope: "read:accounts write:statuses",
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error(
        "[OAuth Callback] Failed to exchange code for token:",
        errorText,
      );
      return NextResponse.redirect(
        `https://${SERVER_DOMAIN}?error=token_exchange_failed`,
      );
    }

    const tokenData = await tokenResponse.json();
    const { access_token } = tokenData;
    console.log("[OAuth Callback] Successfully got access token");

    // Get the user's account information
    const accountResponse = await fetch(
      `${normalizedState}/api/v1/accounts/verify_credentials`,
      {
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      },
    );

    if (!accountResponse.ok) {
      console.error("Failed to get account info");
      return NextResponse.redirect(
        `https://${SERVER_DOMAIN}?error=account_fetch_failed`,
      );
    }

    const accountData = await accountResponse.json();
    const username = accountData.username;

    // Store the token with 24-hour expiration for security
    // User will need to re-authenticate after 24 hours
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    await oauthTokenQueries.create.run(
      app.id,
      access_token,
      username,
      normalizedState,
      expiresAt,
    );

    // Store the token in a cookie and redirect to the video page
    const redirectUrl = videoId
      ? `https://${SERVER_DOMAIN}/watch/${videoId}?oauth_success=true`
      : `https://${SERVER_DOMAIN}?oauth_success=true`;

    console.log("[OAuth Callback] Creating redirect response to:", redirectUrl);
    const response = NextResponse.redirect(redirectUrl);

    // Set a secure cookie with the OAuth token info
    console.log(
      "[OAuth Callback] Setting cookies for instance:",
      normalizedState,
      "username:",
      username,
    );

    const isProduction = process.env.NODE_ENV === "production";
    const cookieOptions = {
      httpOnly: true,
      secure: isProduction, // Only require HTTPS in production
      sameSite: "lax" as const,
      maxAge: 60 * 60 * 24, // 24 hours - matches token expiration
      path: "/", // Make sure cookie is available site-wide
    };

    response.cookies.set("mastodon_instance", normalizedState, cookieOptions);
    response.cookies.set("mastodon_username", username, cookieOptions);

    console.log("[OAuth Callback] Cookies set with options:", cookieOptions);
    console.log("[OAuth Callback] Redirecting to:", redirectUrl);
    return response;
  } catch (error) {
    console.error("Error in OAuth callback:", error);
    return NextResponse.redirect(
      `https://${SERVER_DOMAIN}?error=callback_failed`,
    );
  }
}
