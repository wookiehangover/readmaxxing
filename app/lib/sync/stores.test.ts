// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("imports store accessors without opening IndexedDB on the server", async () => {
  vi.stubGlobal("indexedDB", undefined);
  await expect(import("./stores")).resolves.toHaveProperty("getBookStore");
});
