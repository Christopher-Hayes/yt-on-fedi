#!/usr/bin/env node

/**
 * Apply a database migration to Cloudflare D1
 *
 * Usage:
 *   node scripts/run-migration.js <migration-file>
 *
 * Example:
 *   node scripts/run-migration.js migrations/0003_add_extended_video_metadata.sql
 *
 * Required environment variables:
 *   CLOUDFLARE_ACCOUNT_ID
 *   CLOUDFLARE_D1_DATABASE_ID
 *   CLOUDFLARE_API_TOKEN
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

if (!accountId || !databaseId || !apiToken) {
  console.error("❌ Missing required environment variables:");
  if (!accountId) console.error("   - CLOUDFLARE_ACCOUNT_ID");
  if (!databaseId) console.error("   - CLOUDFLARE_D1_DATABASE_ID");
  if (!apiToken) console.error("   - CLOUDFLARE_API_TOKEN");
  process.exit(1);
}

const migrationFile = process.argv[2];

if (!migrationFile) {
  console.error("❌ Please specify a migration file");
  console.error("\nUsage:");
  console.error(
    "  node scripts/run-migration.js migrations/0003_add_extended_video_metadata.sql",
  );
  process.exit(1);
}

async function runMigration() {
  try {
    // Read migration file
    const filePath = resolve(process.cwd(), migrationFile);
    console.log(`📄 Reading migration file: ${filePath}`);
    const sql = readFileSync(filePath, "utf-8");

    // Split SQL into individual statements (simple approach - split on semicolon)
    const statements = sql
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`📝 Found ${statements.length} SQL statements`);

    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      console.log(`\n⚙️  Executing statement ${i + 1}/${statements.length}...`);
      console.log(`   ${statement.substring(0, 60)}...`);

      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sql: statement,
          }),
        },
      );

      const data = await response.json();

      if (!data.success) {
        const errorMessages =
          data.errors?.map((e) => e.message).join(", ") || "Unknown error";
        console.error(`❌ Statement ${i + 1} failed: ${errorMessages}`);
        throw new Error(`Migration failed: ${errorMessages}`);
      }

      console.log(`✅ Statement ${i + 1} executed successfully`);
    }

    console.log("\n🎉 Migration completed successfully!");
  } catch (error) {
    console.error("\n❌ Migration failed:", error.message);
    process.exit(1);
  }
}

runMigration();
