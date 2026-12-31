// @vitest-environment node
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { SQLQuery } from "pg-sql";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";

const query = vi.hoisted(() => vi.fn());
vi.mock("../../pool", () => ({ getPool: () => ({ query }) }));
import { getPageAnchorsByUserSince, isLivePageAnchor, upsertPageAnchor } from "../page-anchor";

let db: PGlite;
const reader = "00000000-0000-4000-8000-000000000001";
const stranger = "00000000-0000-4000-8000-000000000002";
const EPOCH = "1970-01-01T00:00:00Z";

function anchor(id: number, overrides: Partial<PageAnchor> = {}): PageAnchor {
  return {
    id: `00000000-0000-4000-8000-00000000010${id}`,
    bookId: "00000000-0000-4000-8000-000000000009",
    kind: "matched_photo",
    target: "epubcfi(/6/4!/4/2)",
    position: 12.5,
    printedPage: 40,
    createdAt: 1_000,
    updatedAt: 2_000,
    ...overrides,
  };
}

async function stored(userId: string, id: string) {
  const rows = await getPageAnchorsByUserSince(userId, EPOCH, 50, null);
  return rows.find((row) => row.id === id);
}

beforeAll(async () => {
  db = new PGlite();
  query.mockImplementation((value: SQLQuery) => db.query(value.text, value.values));
  await db.exec("CREATE SCHEMA readmax; CREATE TABLE readmax.user (id UUID PRIMARY KEY)");
  const migration = await readFile("database/migrations/022-page-anchors.sql", "utf8");
  await db.exec(migration);
  await db.exec(migration);
  await db.query("INSERT INTO readmax.user (id) VALUES ($1), ($2)", [reader, stranger]);
}, 30_000);

afterAll(async () => {
  await db?.close();
});

it("keeps the newer edit when an older one arrives late", async () => {
  await upsertPageAnchor(reader, anchor(1, { printedPage: 41, updatedAt: 3_000 }));
  expect(await upsertPageAnchor(reader, anchor(1))).toBe(false);
  expect(await stored(reader, anchor(1).id)).toMatchObject({ printedPage: 41, position: 12.5 });
});

it("does not revive a deleted page when an old edit arrives after the delete", async () => {
  await upsertPageAnchor(reader, anchor(2, { deletedAt: 4_000, updatedAt: 4_000 }));
  expect(await upsertPageAnchor(reader, anchor(2, { updatedAt: 3_000 }))).toBe(false);
  expect((await stored(reader, anchor(2).id))?.deletedAt).not.toBeNull();
});

it("does not let another account overwrite or read a page", async () => {
  await upsertPageAnchor(reader, anchor(3));
  expect(await upsertPageAnchor(stranger, anchor(3, { updatedAt: 9_000 }))).toBe(false);
  expect(await stored(reader, anchor(3).id)).toMatchObject({ printedPage: 40 });
  expect(await stored(stranger, anchor(3).id)).toBeUndefined();
});

it("clears a printed page number without losing the photo place", async () => {
  await upsertPageAnchor(reader, anchor(4));
  await upsertPageAnchor(reader, anchor(4, { printedPage: undefined, updatedAt: 5_000 }));
  expect(await stored(reader, anchor(4).id)).toMatchObject({
    printedPage: null,
    kind: "matched_photo",
    target: "epubcfi(/6/4!/4/2)",
  });
});

it("accepts photos only for the owner's pages that are not deleted", async () => {
  const live = anchor(8);
  const deleted = anchor(9, { deletedAt: 4_000, updatedAt: 4_000 });
  await upsertPageAnchor(reader, live);
  await upsertPageAnchor(reader, deleted);
  expect(await isLivePageAnchor(reader, live.id)).toBe(true);
  expect(await isLivePageAnchor(stranger, live.id)).toBe(false);
  expect(await isLivePageAnchor(reader, deleted.id)).toBe(false);
});
