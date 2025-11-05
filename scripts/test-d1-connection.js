#!/usr/bin/env node

/**
 * Test D1 Connection
 * 
 * This script verifies that the application is using Cloudflare D1
 * and can connect successfully.
 */

console.log("🧪 Testing D1 connection...\n");

// Import the D1 database module
const { videoQueries, userQueries } = await import("../util/databaseD1.ts");

try {
  console.log("📊 Fetching user from database...");
  const user = await userQueries.get.get();
  console.log("✅ User found:", user);
  console.log();

  console.log("📊 Fetching videos from database...");
  const videos = await videoQueries.getAll.all();
  console.log(`✅ Found ${videos.length} videos`);
  console.log();

  if (videos.length > 0) {
    console.log("First video:");
    console.log(`  ID: ${videos[0].id}`);
    console.log(`  Title: ${videos[0].title}`);
    console.log(`  Status: ${videos[0].status}`);
  }

  console.log("\n✅ D1 connection test successful!");
  console.log("Your application is using Cloudflare D1! 🎉\n");
} catch (error) {
  console.error("❌ D1 connection test failed:", error.message);
  console.error("\nMake sure:");
  console.error("1. DATABASE_BACKEND=d1 in your .env");
  console.error("2. CLOUDFLARE_ACCOUNT_ID is set");
  console.error("3. CLOUDFLARE_D1_DATABASE_ID is set");
  console.error("4. CLOUDFLARE_API_TOKEN is set");
  process.exit(1);
}
