import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Handle /@username URLs by redirecting to /users/username
  if (pathname.startsWith("/@")) {
    const username = pathname.slice(2); // Remove /@
    const newUrl = new URL(`/users/${username}`, request.url);
    return NextResponse.redirect(newUrl, 308); // Permanent redirect
  }

  // Protect admin routes
  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    const session = await auth();
    if (!session) {
      const loginUrl = new URL("/admin/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
  ],
};
