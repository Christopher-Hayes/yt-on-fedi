#!/usr/bin/env node

// Script to generate bcrypt password hash for admin authentication

const bcrypt = require("bcrypt");
const readline = require("readline");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

console.log("\n🔐 Admin Password Hash Generator\n");

rl.question("Enter your desired admin password: ", async (password) => {
  if (!password || password.length < 8) {
    console.error("\n❌ Error: Password must be at least 8 characters long\n");
    rl.close();
    process.exit(1);
  }

  console.log("\n⏳ Generating hash...\n");

  try {
    const hash = await bcrypt.hash(password, 10);
    console.log("✅ Password hash generated successfully!\n");
    console.log("Add this to your .env.local file:\n");
    console.log(`ADMIN_PASSWORD_HASH=${hash}\n`);
  } catch (error) {
    console.error("\n❌ Error generating hash:", error.message, "\n");
    process.exit(1);
  }

  rl.close();
});
