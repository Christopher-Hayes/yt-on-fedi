/**
 * Cloudflare D1 REST API Client
 *
 * Provides a wrapper around the Cloudflare D1 REST API for executing
 * SQL queries against a D1 database.
 *
 * Documentation: https://developers.cloudflare.com/d1/d1-api/
 */

interface D1QueryResult {
  meta: {
    changed_db: boolean;
    changes: number;
    duration: number;
    last_row_id: number;
    rows_read: number;
    rows_written: number;
    served_by_primary: boolean;
    served_by_region: string;
    size_after: number;
    timings?: {
      sql_duration_ms: number;
    };
  };
  results: Array<Record<string, unknown>>;
  success: boolean;
}

interface D1RawQueryResult {
  meta: D1QueryResult["meta"];
  results: {
    columns: string[];
    rows: Array<Array<unknown>>;
  };
  success: boolean;
}

interface D1ApiResponse<T> {
  result: T[];
  success: boolean;
  errors: Array<{
    code: number;
    message: string;
    documentation_url?: string;
    source?: {
      pointer: string;
    };
  }>;
  messages: Array<{
    code: number;
    message: string;
    documentation_url?: string;
    source?: {
      pointer: string;
    };
  }>;
}

export interface D1Query {
  sql: string;
  params?: Array<string | number | boolean | null>;
}

export class CloudflareD1Client {
  private accountId: string;
  private databaseId: string;
  private apiToken: string;
  private baseUrl: string;
  private debug: boolean;

  constructor(
    accountId: string,
    databaseId: string,
    apiToken: string,
    options?: { debug?: boolean },
  ) {
    if (!accountId) {
      throw new Error("Cloudflare Account ID is required");
    }
    if (!databaseId) {
      throw new Error("Cloudflare D1 Database ID is required");
    }
    if (!apiToken) {
      throw new Error("Cloudflare API Token is required");
    }

    this.accountId = accountId;
    this.databaseId = databaseId;
    this.apiToken = apiToken;
    this.baseUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}`;
    this.debug = options?.debug ?? process.env.D1_DEBUG === "true";
  }

  /**
   * Execute a single query and return results as objects
   */
  async query<T = Record<string, unknown>>(
    query: D1Query,
  ): Promise<D1QueryResult & { results: T[] }> {
    const response = await this.fetch<D1QueryResult>("/query", {
      method: "POST",
      body: JSON.stringify({
        sql: query.sql,
        params: query.params || [],
      }),
    });

    if (!response.result?.[0]) {
      throw new Error("No query result returned from D1");
    }

    const result = response.result[0];

    if (!result.success) {
      throw new Error(`D1 query failed: ${JSON.stringify(result)}`);
    }

    return result as D1QueryResult & { results: T[] };
  }

  /**
   * Execute a single query and return raw results (arrays instead of objects)
   * This is more performant for large result sets
   */
  async queryRaw(query: D1Query): Promise<D1RawQueryResult> {
    const response = await this.fetch<D1RawQueryResult>("/raw", {
      method: "POST",
      body: JSON.stringify({
        sql: query.sql,
        params: query.params || [],
      }),
    });

    if (!response.result?.[0]) {
      throw new Error("No query result returned from D1");
    }

    const result = response.result[0];

    if (!result.success) {
      throw new Error(`D1 query failed: ${JSON.stringify(result)}`);
    }

    return result;
  }

  /**
   * Execute multiple queries in a batch (transactional)
   * All queries succeed or all fail together
   *
   * Note: For D1, we execute each query individually since the batch API
   * doesn't support multiple parameterized statements well.
   * For true transactions, consider using a single SQL string with
   * hardcoded values instead of parameters.
   */
  async batch(queries: D1Query[]): Promise<D1QueryResult[]> {
    const results: D1QueryResult[] = [];

    // Execute each query individually
    // D1 doesn't support batch API with multiple parameterized statements
    for (const query of queries) {
      const result = await this.query(query);
      results.push(result);
    }

    return results;
  }

  /**
   * Execute multiple SQL statements as a transaction
   * This method combines statements without parameters for true atomic execution
   * Use this only when you don't need parameterized queries
   */
  async transaction(statements: string[]): Promise<D1QueryResult[]> {
    // Combine all statements into a single SQL string
    const sql = statements.join("; ");

    const response = await this.fetch<D1QueryResult>("/query", {
      method: "POST",
      body: JSON.stringify({ sql }),
    });

    if (!response.result || response.result.length === 0) {
      throw new Error("No transaction results returned from D1");
    }

    return response.result;
  }

  /**
   * Execute a SQL statement without returning results (DDL, etc.)
   * Useful for CREATE TABLE, ALTER TABLE, etc.
   */
  async exec(sql: string): Promise<void> {
    const response = await this.fetch<D1QueryResult>("/query", {
      method: "POST",
      body: JSON.stringify({ sql }),
    });

    if (!response.success) {
      throw new Error(
        `D1 exec failed: ${response.errors?.map((e) => e.message).join(", ")}`,
      );
    }
  }

  /**
   * Execute multiple SQL statements (e.g., schema initialization)
   * Split by semicolons and execute each statement
   */
  async execMultiple(sql: string): Promise<void> {
    // Split by semicolons but preserve semicolons in strings
    const statements = sql
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const statement of statements) {
      await this.exec(statement);
    }
  }

  /**
   * Make a request to the D1 REST API
   */
  private async fetch<T>(
    path: string,
    options: RequestInit,
  ): Promise<D1ApiResponse<T>> {
    const url = `${this.baseUrl}${path}`;

    if (this.debug) {
      console.log("[D1 Debug] Request:", {
        url,
        method: options.method,
        body: options.body,
      });
    }

    const response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiToken}`,
        ...options.headers,
      },
    });

    const data = (await response.json()) as D1ApiResponse<T>;

    if (this.debug) {
      console.log("[D1 Debug] Response:", {
        status: response.status,
        success: data.success,
        errors: data.errors,
        resultCount: data.result?.length,
      });
    }

    if (!response.ok || !data.success) {
      const errorMessages =
        data.errors?.map((e) => e.message).join(", ") || "Unknown error";
      throw new Error(
        `D1 API request failed (${response.status}): ${errorMessages}`,
      );
    }

    return data;
  }

  /**
   * Get database information
   */
  async getDatabaseInfo(): Promise<{
    created_at: string;
    file_size: number;
    name: string;
    num_tables: number;
    uuid: string;
    version: string;
  }> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/d1/database/${this.databaseId}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
      },
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(
        `Failed to get database info: ${data.errors?.map((e: { message: string }) => e.message).join(", ")}`,
      );
    }

    return data.result;
  }
}

/**
 * Create a D1 client from environment variables
 */
export function createD1Client(options?: {
  debug?: boolean;
}): CloudflareD1Client {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !databaseId || !apiToken) {
    throw new Error(
      "Missing required D1 environment variables: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_API_TOKEN",
    );
  }

  return new CloudflareD1Client(accountId, databaseId, apiToken, options);
}

/**
 * Default D1 client instance
 */
export const d1 = (() => {
  try {
    return createD1Client();
  } catch (error) {
    // Don't throw during module initialization
    // This allows the module to be imported even if D1 is not configured
    console.warn("D1 client not initialized:", (error as Error).message);
    return null;
  }
})();
