import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { env } from "../config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const SQL_DIR = path.join(REPO_ROOT, "infra/postgres");

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface QueryExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DbClient extends QueryExecutor {
  mode: "postgres" | "pglite";
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

let dbInstance: DbClient | null = null;

async function createDbClient(): Promise<DbClient> {
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    return {
      mode: "postgres",
      async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
      async withTransaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const tx: QueryExecutor = {
            async query<R = Record<string, unknown>>(sql: string, params?: unknown[]) {
              const res = await client.query(sql, params);
              return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
            },
          };
          const result = await fn(tx);
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };
  }

  // Zero-Docker local mode: real embedded PostgreSQL 16 engine via PGlite
  const dataDir =
    env.NODE_ENV === "test"
      ? undefined
      : path.resolve(__dirname, "../../data/zekalab-pg");
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const pglite = dataDir ? new PGlite(dataDir) : new PGlite();
  await pglite.waitReady;

  return {
    mode: "pglite",
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const res = await pglite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string) {
      await pglite.exec(sql);
    },
    async withTransaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
      return pglite.transaction(async (pgTx) => {
        const tx: QueryExecutor = {
          async query<R = Record<string, unknown>>(sql: string, params?: unknown[]) {
            const res = await pgTx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(tx);
      });
    },
    async close() {
      await pglite.close();
    },
  };
}

export function listMigrationFiles(): string[] {
  return fs
    .readdirSync(SQL_DIR)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();
}

export async function initDatabase(): Promise<DbClient> {
  if (dbInstance) return dbInstance;
  dbInstance = await createDbClient();

  await dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationFiles = listMigrationFiles();
  for (const filename of migrationFiles) {
    const check = await dbInstance.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [filename]
    );
    if (check.rows.length === 0) {
      const sql = fs.readFileSync(path.join(SQL_DIR, filename), "utf8");
      await dbInstance.exec(sql);
      await dbInstance.query("INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING", [
        filename,
      ]);
    }
  }

  return dbInstance;
}

export function getDb(): DbClient {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return dbInstance;
}
