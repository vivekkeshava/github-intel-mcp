import Database from "better-sqlite3";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "../../cache.db");

const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS repo_cache (
    repo_full_name TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pr_cache (
    repo_full_name TEXT NOT NULL,
    pr_number INTEGER NOT NULL,
    data TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    PRIMARY KEY (repo_full_name, pr_number)
  );

  CREATE TABLE IF NOT EXISTS commits_cache (
    repo_full_name TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );
`);

const TTL: Record<string, number> = {
  repo_cache: 10 * 60 * 1000,
  pr_cache: 5 * 60 * 1000,
  commits_cache: 15 * 60 * 1000,
};

export function getCached<T>(
  table: "repo_cache" | "pr_cache" | "commits_cache",
  key: string
): T | null {
  const ttl = TTL[table];
  const now = Date.now();

  let row: { data: string; fetched_at: number } | undefined;

  if (table === "pr_cache") {
    const parts = key.split(":");
    const repoFullName = parts[0];
    const prNumber = parseInt(parts[1], 10);
    row = db
      .prepare(
        `SELECT data, fetched_at FROM pr_cache WHERE repo_full_name = ? AND pr_number = ?`
      )
      .get(repoFullName, prNumber) as { data: string; fetched_at: number } | undefined;
  } else {
    row = db
      .prepare(`SELECT data, fetched_at FROM ${table} WHERE repo_full_name = ?`)
      .get(key) as { data: string; fetched_at: number } | undefined;
  }

  if (!row) return null;
  if (now - row.fetched_at > ttl) return null;

  return JSON.parse(row.data) as T;
}

export function setCache<T>(
  table: "repo_cache" | "pr_cache" | "commits_cache",
  key: string,
  data: T
): void {
  const now = Date.now();
  const serialized = JSON.stringify(data);

  if (table === "pr_cache") {
    const parts = key.split(":");
    const repoFullName = parts[0];
    const prNumber = parseInt(parts[1], 10);
    db.prepare(
      `INSERT OR REPLACE INTO pr_cache (repo_full_name, pr_number, data, fetched_at) VALUES (?, ?, ?, ?)`
    ).run(repoFullName, prNumber, serialized, now);
  } else {
    db.prepare(
      `INSERT OR REPLACE INTO ${table} (repo_full_name, data, fetched_at) VALUES (?, ?, ?)`
    ).run(key, serialized, now);
  }
}
