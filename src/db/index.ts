import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const dataDir = path.resolve(/*turbopackIgnore: true*/ process.env.TIMS_DATA_DIR ?? "./data");
fs.mkdirSync(path.join(/*turbopackIgnore: true*/ dataDir, "photos"), { recursive: true, mode: 0o700 });

const globalForDb = globalThis as unknown as { timsSqlite?: Database.Database };

function open() {
  const sqlite = new Database(path.join(/*turbopackIgnore: true*/ dataDir, "tims.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");
  return sqlite;
}

// Reuse one connection across hot reloads in development.
export const sqlite = globalForDb.timsSqlite ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.timsSqlite = sqlite;

export const db = drizzle(sqlite, { schema });
export type DB = typeof db;
export { dataDir };
