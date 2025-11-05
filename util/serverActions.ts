"use server";

import { isAuthenticated } from "./auth";
import { redirect } from "next/navigation";

/**
 * Server action to check authentication and redirect if not authenticated
 */
export async function requireAuth() {
  const authenticated = await isAuthenticated();
  if (!authenticated) {
    redirect("/admin/login");
  }
}
