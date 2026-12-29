// @vitest-environment node
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const isLivePageAnchor = vi.hoisted(() => vi.fn());
const userId = "00000000-0000-4000-8000-000000000001";
const photoId = "00000000-0000-4000-8000-000000000002";
vi.mock("~/lib/database/auth-middleware", () => ({ requireAuth: async () => ({ userId }) }));
vi.mock("~/lib/database/annotation/page-anchor", () => ({ isLivePageAnchor }));
import { action } from "../api.page-photos.$id";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
let directory: string;

function upload(body: BodyInit) {
  const request = new Request(`http://localhost/api/page-photos/${photoId}`, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body,
    duplex: "half",
  } as RequestInit);
  return action({ request, params: { id: photoId } });
}

async function storedFiles() {
  const files = await readdir(directory, { recursive: true });
  return files.filter((name) => name.endsWith(".jpg"));
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "page-photos-"));
  vi.stubEnv("BLOB_STORAGE_BACKEND", "local");
  vi.spyOn(process, "cwd").mockReturnValue(directory);
  isLivePageAnchor.mockReset().mockResolvedValue(true);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

it("stores a photo whose record exists", async () => {
  expect((await upload(JPEG)).status).toBe(200);
  expect(await storedFiles()).toHaveLength(1);
});

it("does not store a photo whose record is missing or deleted", async () => {
  isLivePageAnchor.mockResolvedValue(false);
  expect((await upload(JPEG)).status).toBe(409);
  expect(await storedFiles()).toEqual([]);
});

it("removes a photo that was deleted while it uploaded", async () => {
  isLivePageAnchor.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect((await upload(JPEG)).status).toBe(409);
  expect(await storedFiles()).toEqual([]);
});

it("stops reading an oversized body that does not state its length", async () => {
  const chunk = new Uint8Array(1024 * 1024);
  chunk.set(JPEG);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1;
      if (sent > 50) controller.close();
      else controller.enqueue(chunk);
    },
  });
  expect((await upload(body)).status).toBe(400);
  expect(sent).toBeLessThan(10);
  expect(await storedFiles()).toEqual([]);
});
