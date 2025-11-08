import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcrypt-ts";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const password = credentials?.password as string | undefined;

        console.log("=== NextAuth Password Verification ===");
        console.log("Password received:", password);
        console.log("Password length:", password?.length);

        if (!password) {
          console.log("No password provided");
          return null;
        }

        const adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;

        console.log("ADMIN_PASSWORD_HASH exists:", !!adminPasswordHash);
        console.log("ADMIN_PASSWORD_HASH length:", adminPasswordHash?.length);
        console.log("ADMIN_PASSWORD_HASH value:", adminPasswordHash);

        if (!adminPasswordHash) {
          console.error("ADMIN_PASSWORD_HASH not set in environment");
          return null;
        }

        try {
          const isValid = await compare(password, adminPasswordHash);
          console.log("Password comparison result:", isValid);

          if (isValid) {
            console.log("Login successful!");
            return {
              id: "admin",
              name: "Admin",
              email: "admin@localhost",
            };
          } else {
            console.log("Password does not match");
          }
        } catch (error) {
          console.error("Error verifying password:", error);
        }

        return null;
      },
    }),
  ],
  pages: {
    signIn: "/admin/login",
  },
  session: {
    strategy: "jwt",
  },
  trustHost: true,
});
