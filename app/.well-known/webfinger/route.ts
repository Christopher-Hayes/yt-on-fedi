import { NextRequest, NextResponse } from "next/server";
import { userQueries, type User } from "@/util/databaseD1";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const resource = searchParams.get("resource");

  if (!resource) {
    return NextResponse.json(
      { error: "Missing resource parameter" },
      { status: 400 },
    );
  }

  // Parse resource (e.g., "acct:videos@example.com")
  const match = resource.match(/^acct:([^@]+)@(.+)$/);
  if (!match) {
    return NextResponse.json(
      { error: "Invalid resource format" },
      { status: 400 },
    );
  }

  const [, username, domain] = match;
  const user = (await userQueries.get.get()) as User | undefined;

  if (
    !user ||
    user.username !== username ||
    domain !== process.env.NEXT_PUBLIC_SERVER_DOMAIN
  ) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    subject: resource,
    aliases: [`https://${domain}/@${username}`],
    links: [
      {
        rel: "self",
        type: "application/activity+json",
        href: `https://${domain}/users/${username}`,
      },
    ],
  });
}
