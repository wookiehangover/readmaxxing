import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

interface MigrationClient {
  query(text: string, values?: unknown[]): Promise<{ rows: any[] } | undefined>;
}

const LOCK_ID = 7_323_629;
const TRANSACTION_MARKER = /^[ \t]*(?:BEGIN|COMMIT);/gim;

async function isApplied(client: MigrationClient, name: string) {
  const result = await client.query("SELECT 1 FROM readmax.schema_migration WHERE name = $1", [
    name,
  ]);
  return Boolean(result?.rows.length);
}

async function withLock<T>(client: MigrationClient, work: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    const result = await work();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

function applyInTransaction(client: MigrationClient, name: string, sql: string) {
  return withLock(client, async () => {
    if (await isApplied(client, name)) return false;
    await client.query("SET LOCAL lock_timeout = '15s'");
    await client.query(sql.replace(TRANSACTION_MARKER, ""));
    await client.query("INSERT INTO readmax.schema_migration (name) VALUES ($1)", [name]);
    return true;
  });
}

async function applyConcurrently(client: MigrationClient, name: string, sql: string) {
  const statements = sql.split(/;[ \t]*$/m).filter((statement) => statement.trim());
  for (const statement of statements) await client.query(statement);
  const invalid = await client.query(
    "SELECT indexrelid::regclass::text AS name FROM pg_index WHERE NOT indisvalid",
    [],
  );
  if (invalid?.rows.length) {
    throw new Error(`Unfinished index: ${invalid.rows.map((row) => row.name).join(", ")}`);
  }
  await client.query(
    "INSERT INTO readmax.schema_migration (name) VALUES ($1) ON CONFLICT DO NOTHING",
    [name],
  );
  return true;
}

export async function runMigrations(
  client: MigrationClient,
  { directory = "database/migrations", log = console.log } = {},
) {
  const baseline = await client.query("SELECT to_regclass('readmax.book') AS book", []);
  if (!baseline?.rows[0].book) {
    throw new Error("The readmax schema is missing. Run scripts/init-db.sh first.");
  }
  await withLock(client, () =>
    client.query(`CREATE TABLE IF NOT EXISTS readmax.schema_migration (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`),
  );

  const names = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const name of names) {
    if (await isApplied(client, name)) continue;
    const sql = await readFile(join(directory, name), "utf8");
    const apply = /^\s*(?:CREATE|DROP)\b.*\bCONCURRENTLY\b/im.test(sql)
      ? applyConcurrently
      : applyInTransaction;
    try {
      if (!(await apply(client, name, sql))) continue;
    } catch (error) {
      throw new Error(
        `Migration ${name} failed: ${error instanceof Error ? error.message : error}`,
        { cause: error },
      );
    }
    applied.push(name);
    log(`Applied ${name}`);
  }
  log(applied.length ? `Applied ${applied.length} migrations.` : "Database is up to date.");
  return applied;
}

async function withClient<T>(connectionString: string, work: (client: pg.Client) => Promise<T>) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function checkAppAccess(client: MigrationClient) {
  const result = await client.query(
    `SELECT quote_ident(current_user) AS role,
      string_agg(format('%I.%I', schemaname, tablename), ', ' ORDER BY tablename) AS tables
    FROM pg_tables
    WHERE schemaname = 'readmax' AND tablename <> 'schema_migration'
      AND NOT (
        has_table_privilege(format('%I.%I', schemaname, tablename), 'SELECT')
        AND has_table_privilege(format('%I.%I', schemaname, tablename), 'INSERT')
      )`,
    [],
  );
  const { role, tables } = result?.rows[0] ?? {};
  if (!tables) return;
  throw new Error(
    `The app cannot use some tables. Run this with the migration login, then deploy again:\n` +
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ${tables} TO ${role};`,
  );
}

if (import.meta.main) {
  const { DATABASE_URL, MIGRATION_DATABASE_URL, VERCEL_ENV } = process.env;
  if (VERCEL_ENV === "production" && !MIGRATION_DATABASE_URL) {
    throw new Error("MIGRATION_DATABASE_URL is not set for Production in Vercel");
  }
  const migrationUrl = MIGRATION_DATABASE_URL || DATABASE_URL;
  if (!migrationUrl) throw new Error("DATABASE_URL is not set");
  await withClient(migrationUrl, (client) => runMigrations(client));
  if (DATABASE_URL && DATABASE_URL !== migrationUrl) await withClient(DATABASE_URL, checkAppAccess);
}
