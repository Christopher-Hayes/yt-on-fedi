import { NextResponse } from "next/server";
import { auth } from "@/auth";

export default auth((request) => {
  const pathname = request.nextUrl.pathname;

  // Handle /@username URLs by redirecting to /users/username
  if (pathname.startsWith("/@")) {
    const username = pathname.slice(2); // Remove /@
    const newUrl = new URL(`/users/${username}`, request.url);
    return NextResponse.redirect(newUrl, 308); // Permanent redirect
  }

  // Check authentication for admin routes
  const isLoggedIn = !!request.auth;
  const isOnAdminPage = pathname.startsWith("/admin");
  const isOnAdminAPI = pathname.startsWith("/api/admin");
  const isOnLoginPage = pathname === "/admin/login";

  // Protect admin pages
  if (isOnAdminPage && !isOnLoginPage && !isLoggedIn) {
    const loginUrl = new URL("/admin/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Protect admin API routes
  if (isOnAdminAPI && !isLoggedIn) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Redirect to admin if already logged in and trying to access login page
  if (isOnLoginPage && isLoggedIn) {
    const adminUrl = new URL("/admin", request.url);
    return NextResponse.redirect(adminUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
