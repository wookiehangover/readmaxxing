import { describe, expect, it } from "vitest";

import { coverCacheKey, isPublicBlobUrl } from "~/lib/blob-url";

describe("isPublicBlobUrl", () => {
  it("detects public Vercel Blob URLs", () => {
    expect(isPublicBlobUrl("https://store.public.blob.vercel-storage.com/covers/book.jpg")).toBe(
      true,
    );
    expect(isPublicBlobUrl("https://store.blob.vercel-storage.com/covers/book.jpg")).toBe(false);
  });

  it("returns false for a non-blob URL", () => {
    expect(isPublicBlobUrl("https://example.com/foo.jpg")).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(isPublicBlobUrl("")).toBe(false);
  });

  it("returns false for a malformed URL without throwing", () => {
    expect(() => isPublicBlobUrl("not a url")).not.toThrow();
    expect(isPublicBlobUrl("not a url")).toBe(false);
  });
});

describe("coverCacheKey", () => {
  const version = "abcdef01".repeat(4);
  const remoteCoverUrl = "https://reader.test/" + version + ".jpg";
  const plain = "https://reader.test/book.jpg";
  it.each([
    ["normalize uppercase", { coverBlobUrl: remoteCoverUrl.toUpperCase() }, version],
    [
      "prefer blob version",
      { coverBlobUrl: "/covers/" + "1".repeat(32), remoteCoverUrl },
      "1".repeat(32),
    ],
    [
      "ignore obsolete remote version",
      { coverBlobUrl: plain, remoteCoverUrl, updatedAt: 42 },
      "42",
    ],
    ["use remote after blob removal", { coverBlobUrl: null, remoteCoverUrl }, version],
    ["ignore invalid timestamp with hash", { remoteCoverUrl, updatedAt: NaN }, version],
    ["accept zero timestamp", { coverBlobUrl: plain, updatedAt: 0 }, "0"],
    ["ignore short digest", { coverBlobUrl: version.slice(1) }, null],
    ["ignore nonhex digest", { coverBlobUrl: version.slice(1) + "g" }, null],
    ["empty remote", { remoteCoverUrl: "", updatedAt: 1 }, null],
    ["deleted covers", { coverBlobUrl: null, remoteCoverUrl: null, updatedAt: 1 }, null],
  ] as const)("%s", (_, book, key) => {
    expect(coverCacheKey(book)).toBe(key);
  });
  it.each([undefined, null, NaN, Infinity, -Infinity])(
    "ignores unusable timestamp %s",
    (updatedAt) => {
      expect(coverCacheKey({ coverBlobUrl: plain, updatedAt })).toBeNull();
    },
  );

  it("uses the last 32 hex characters from the cover blob URL", () => {
    const key = coverCacheKey({
      remoteCoverUrl:
        "https://store.blob.vercel-storage.com/covers/book-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg",
      updatedAt: 1234,
    });

    expect(key).toBe("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  });

  it("falls back to updatedAt when the cover URL has no blob hash", () => {
    expect(
      coverCacheKey({
        remoteCoverUrl: "https://store.blob.vercel-storage.com/covers/book.jpg",
        updatedAt: 1234.9,
      }),
    ).toBe("1234");
  });

  it("returns null when there is no cover URL", () => {
    expect(coverCacheKey({ updatedAt: 1234 })).toBeNull();
  });

  it("returns the same key for the same input", () => {
    const book = {
      coverBlobUrl:
        "https://store.blob.vercel-storage.com/covers/abcdefabcdefabcdefabcdefabcdefab.jpg",
      updatedAt: 5678,
    };

    expect(coverCacheKey(book)).toBe(coverCacheKey(book));
  });
});
