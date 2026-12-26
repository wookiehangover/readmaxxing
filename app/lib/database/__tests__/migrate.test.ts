// @vitest-environment node
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../../../../scripts/migrate";

const MIGRATIONS = "database/migrations";
const USER = "00000000-0000-4000-8000-000000000001";

let db: PGlite;
let directory: string;

const client = {
  query: async (text: string, values?: unknown[]) =>
    values ? db.query(text, values) : (await db.exec(text)).at(-1),
};

const migrate = (from: string) => runMigrations(client, { directory: from, log: () => {} });

async function recorded() {
  const { rows } = await db.query<{ name: string }>(
    "SELECT name FROM readmax.schema_migration ORDER BY name",
  );
  return rows.map((row) => row.name);
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "migrations-"));
  db = new PGlite();
  for (const file of ["core", "annotations", "chat", "settings", "share"]) {
    await db.exec(await readFile(`database/readmax/${file}.sql`, "utf8"));
  }
});

afterEach(async () => {
  await db.close();
  await rm(directory, { recursive: true, force: true });
});

describe("runMigrations", () => {
  it("applies every migration once", async () => {
    const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith(".sql")).sort();

    expect(await migrate(MIGRATIONS)).toEqual(files);
    expect(await recorded()).toEqual(files);
    expect(await migrate(MIGRATIONS)).toEqual([]);
  });

  it("adopts a database that was migrated by hand and keeps its data", async () => {
    await migrate(MIGRATIONS);
    await db.exec(`
      DROP TABLE readmax.schema_migration;
      INSERT INTO readmax.user (id) VALUES ('${USER}');
      INSERT INTO readmax.bookmark (id, user_id, book_id) VALUES ('mark', '${USER}', 'not-uploaded');
      INSERT INTO readmax.reading_position (user_id, book_id) VALUES ('${USER}', 'not-uploaded');
    `);

    await migrate(MIGRATIONS);

    expect((await db.query("SELECT id FROM readmax.bookmark")).rows).toEqual([{ id: "mark" }]);
    expect((await db.query("SELECT book_id FROM readmax.reading_position")).rows).toHaveLength(1);
    expect(await migrate(MIGRATIONS)).toEqual([]);
  });

  it("undoes a failed migration, stops, and retries it next time", async () => {
    await writeFile(
      join(directory, "001-good.sql"),
      "BEGIN; CREATE TABLE readmax.good (id INT); COMMIT;",
    );
    await writeFile(
      join(directory, "002-bad.sql"),
      "BEGIN;\nCREATE TABLE readmax.partial (id INT);\nSELECT * FROM readmax.missing;\nCOMMIT;",
    );
    await writeFile(join(directory, "003-later.sql"), "CREATE TABLE readmax.later (id INT);");

    await expect(migrate(directory)).rejects.toThrow("002-bad.sql");
    expect(await recorded()).toEqual(["001-good.sql"]);
    const { rows } = await db.query(
      "SELECT to_regclass('readmax.partial') AS partial, to_regclass('readmax.later') AS later",
    );
    expect(rows).toEqual([{ partial: null, later: null }]);

    await writeFile(join(directory, "002-bad.sql"), "CREATE TABLE readmax.partial (id INT);");
    expect(await migrate(directory)).toEqual(["002-bad.sql", "003-later.sql"]);
  });

  it("refuses a database without the baseline schema", async () => {
    await db.exec("DROP SCHEMA readmax CASCADE");
    await expect(migrate(MIGRATIONS)).rejects.toThrow("scripts/init-db.sh");
  });
});
