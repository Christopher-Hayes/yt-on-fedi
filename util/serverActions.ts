"use server";

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { userQueries, type User } from "./databaseD1";
import { uploadBuffer } from "./cloudflareR2";
import path from "node:path";

/**
 * Server action to check authentication and redirect if not authenticated
 */
export async function requireAuth() {
  const session = await auth();
  if (!session) {
    redirect("/admin/login");
  }
}

/**
 * Server action to update user profile (display name, bio, avatar)
 */
export async function updateUserProfile(formData: FormData) {
  await requireAuth();

  try {
    const displayName = formData.get("displayName") as string;
    const bio = formData.get("bio") as string;
    const avatarFile = formData.get("avatar") as File | null;

    if (!displayName || displayName.trim().length === 0) {
      return {
        success: false,
        error: "Display name is required",
      };
    }

    // Get current user to preserve username
    const currentUser = (await userQueries.get.get()) as User | undefined;
    if (!currentUser) {
      return {
        success: false,
        error: "User not found",
      };
    }

    let avatarUrl = currentUser.avatar_url;

    // Handle avatar upload if provided
    if (avatarFile && avatarFile.size > 0) {
      // Validate file type
      const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
      if (!validTypes.includes(avatarFile.type)) {
        return {
          success: false,
          error: "Avatar must be a JPEG, PNG, or WebP image",
        };
      }

      // Validate file size (max 5MB)
      const maxSize = 5 * 1024 * 1024; // 5MB
      if (avatarFile.size > maxSize) {
        return {
          success: false,
          error: "Avatar file size must be less than 5MB",
        };
      }

      // Read file as buffer
      const arrayBuffer = await avatarFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // Generate R2 key with extension
      const ext = path.extname(avatarFile.name) || ".jpg";
      const r2Key = `user-avatars/${currentUser.username}${ext}`;

      // Upload to R2
      avatarUrl = await uploadBuffer(buffer, r2Key, avatarFile.type);
    }

    // Update user in database
    await userQueries.update.run(
      currentUser.username,
      displayName.trim(),
      bio.trim() || null,
      avatarUrl,
      currentUser.id,
    );

    return {
      success: true,
      message: "Profile updated successfully",
    };
  } catch (error) {
    console.error("Error updating user profile:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to update profile. Please try again.",
    };
  }
}
