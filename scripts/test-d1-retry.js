/**
 * Test D1 connection and retry logic
 * 
 * Run with: node --loader ts-node/esm scripts/test-d1-retry.js
 * Or simpler: just try to access the admin dashboard
 */

import { createD1Client } from "../util/cloudflareD1.ts";

async function testD1Connection() {
  console.log('Testing D1 connection...\n');

  try {
    // Enable debug mode to see retry attempts
    const d1 = createD1Client({ debug: true });

    console.log('D1 client created successfully');
    console.log('Retry configuration:', {
      maxRetries: d1.retryOptions?.maxRetries || 3,
      initialDelayMs: d1.retryOptions?.initialDelayMs || 1000,
    });

    // Test a simple query
    console.log('\nExecuting test query...');
    const result = await d1.query({
      sql: 'SELECT COUNT(*) as count FROM videos',
      params: [],
    });

    console.log('✅ Query successful!');
    console.log('Result:', result.results[0]);

    // Test getting database info
    console.log('\nGetting database info...');
    const dbInfo = await d1.getDatabaseInfo();
    console.log('✅ Database info retrieved!');
    console.log('Database:', {
      name: dbInfo.name,
      numTables: dbInfo.num_tables,
      size: `${(dbInfo.file_size / 1024).toFixed(2)} KB`,
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

testD1Connection();
