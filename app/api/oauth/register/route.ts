import { NextResponse } from "next/server";
import { oauthAppQueries, type OAuthApp } from "@/util/databaseD1";

const SERVER_DOMAIN = process.env.NEXT_PUBLIC_SERVER_DOMAIN;

/**
 * Register an OAuth application with a Mastodon instance
 * POST /api/oauth/register
 * Body: { instanceUrl: string }
 */
export async function POST(request: Request) {
  try {
    console.log("[OAuth Register] ==> Endpoint hit!");
    const body = await request.json();
    console.log("[OAuth Register] Request body:", body);
    const { instanceUrl, videoId } = body;

    if (!instanceUrl) {
      console.log("[OAuth Register] ERROR: No instanceUrl provided");
      return NextResponse.json(
        { error: "Instance URL is required" },
        { status: 400 },
      );
    }

    // Normalize instance URL (remove trailing slash, ensure https)
    let normalizedUrl = instanceUrl.trim();
    if (
      !normalizedUrl.startsWith("http://") &&
      !normalizedUrl.startsWith("https://")
    ) {
      normalizedUrl = `https://${normalizedUrl}`;
    }
    normalizedUrl = normalizedUrl.replace(/\/$/, "");

    console.log("[OAuth Register] Normalized URL:", normalizedUrl);

    // Check if we already have an app registered for this instance
    console.log("[OAuth Register] Checking for existing app...");
    const existingApp = (await oauthAppQueries.getByInstance.get(
      normalizedUrl,
    )) as OAuthApp | undefined;

    if (existingApp) {
      console.log(
        "[OAuth Register] Found existing app, client_id:",
        existingApp.client_id,
      );
      const redirectUri = videoId
        ? `https://${SERVER_DOMAIN}/api/oauth/callback?video_id=${videoId}`
        : `https://${SERVER_DOMAIN}/api/oauth/callback`;
      const authUrl = `${normalizedUrl}/oauth/authorize?client_id=${existingApp.client_id}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=read+write:statuses&state=${encodeURIComponent(normalizedUrl)}`;
      console.log(
        "[OAuth Register] Returning existing app with authUrl:",
        authUrl,
      );
      return NextResponse.json({
        clientId: existingApp.client_id,
        instanceUrl: normalizedUrl,
        authUrl,
      });
    }

    console.log("[OAuth Register] No existing app, registering new one...");

    // Register a new app with the Mastodon instance
    // Note: Mastodon requires a single redirect_uri during registration,
    // but we can pass video_id as a query param in the actual OAuth flow
    const appData = {
      client_name: `YouTube on Fediverse - ${SERVER_DOMAIN}`,
      redirect_uris: `https://${SERVER_DOMAIN}/api/oauth/callback`,
      scopes: "read write:statuses",
      website: `https://${SERVER_DOMAIN}`,
    };

    console.log("[OAuth Register] Registering app with Mastodon:", appData);
    const response = await fetch(`${normalizedUrl}/api/v1/apps`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(appData),
    });

    console.log("[OAuth Register] Mastodon response status:", response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[OAuth Register] Failed to register app:", errorText);
      return NextResponse.json(
        { error: "Failed to register with Mastodon instance" },
        { status: 500 },
      );
    }

    const appResponse = await response.json();
    console.log("[OAuth Register] App registered successfully:", appResponse);
    const { client_id, client_secret } = appResponse;

    // Store the app credentials
    console.log("[OAuth Register] Storing credentials in database...");
    await oauthAppQueries.create.run(normalizedUrl, client_id, client_secret);
    console.log("[OAuth Register] Credentials stored!");

    // Return the authorization URL
    const redirectUri = videoId
      ? `https://${SERVER_DOMAIN}/api/oauth/callback?video_id=${videoId}`
      : `https://${SERVER_DOMAIN}/api/oauth/callback`;
    const authUrl = `${normalizedUrl}/oauth/authorize?client_id=${client_id}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=read+write:statuses&state=${encodeURIComponent(normalizedUrl)}`;
    console.log("[OAuth Register] Returning authUrl:", authUrl);

    return NextResponse.json({
      clientId: client_id,
      instanceUrl: normalizedUrl,
      authUrl,
    });
  } catch (error) {
    console.error("[OAuth Register] ERROR:", error);
    return NextResponse.json(
      { error: "Failed to register OAuth app" },
      { status: 500 },
    );
  }
}
