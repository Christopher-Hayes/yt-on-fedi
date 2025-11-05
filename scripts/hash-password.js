#!/usr/bin/env node
const { hash } = require("bcrypt-ts");

const password = process.argv[2];

if (!password) {
  console.error("Usage: node scripts/hash-password.js <password>");
  process.exit(1);
}

hash(password, 10).then((hashed) => {
  const escaped = hashed.replace(/\$/g, '\\$');
  console.log("\nPassword hash generated:");
  console.log(hashed);
  console.log("\nAdd this to your .env.local file (with escaped $ characters):");
  console.log(`ADMIN_PASSWORD_HASH=${escaped}`);
});
