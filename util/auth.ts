import bcrypt from "bcrypt";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "your-secret-key-change-this-in-production",
);
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";

/**
 * Verify admin password
 */
export async function verifyPassword(password: string): Promise<boolean> {
  console.log("=== PASSWORD VERIFICATION DEBUG ===");
  console.log("Password received:", password);
  console.log("Password length:", password.length);
  console.log("ADMIN_PASSWORD_HASH exists:", !!ADMIN_PASSWORD_HASH);
  console.log("ADMIN_PASSWORD_HASH value:", ADMIN_PASSWORD_HASH);

  if (!ADMIN_PASSWORD_HASH) {
    console.error("ADMIN_PASSWORD_HASH not set in environment");
    return false;
  }

  try {
    const result = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
    console.log("Bcrypt compare result:", result);
    return result;
  } catch (error) {
    console.error("Error verifying password:", error);
    return false;
  }
}

/**
 * Hash a password (utility for generating ADMIN_PASSWORD_HASH)
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

/**
 * Create a JWT token for admin session
 */
export async function createAdminToken(): Promise<string> {
  const token = await new SignJWT({ admin: true })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(JWT_SECRET);

  return token;
}

/**
 * Verify a JWT token
 */
export async function verifyToken(token: string): Promise<boolean> {
  try {
    await jwtVerify(token, JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if the current request is authenticated
 */
export async function isAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get("admin_token");

  if (!token) {
    return false;
  }

  return verifyToken(token.value);
}

/**
 * Set admin session cookie
 */
export async function setAdminSession(token: string) {
  const cookieStore = await cookies();
  cookieStore.set("admin_token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: "/",
  });
}

/**
 * Clear admin session cookie
 */
export async function clearAdminSession() {
  const cookieStore = await cookies();
  cookieStore.delete("admin_token");
}
