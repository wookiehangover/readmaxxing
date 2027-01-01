import { describe, it, expect, vi } from "vitest";
import { computeFileHash } from "~/lib/book-hash";
import type { BookMeta } from "~/lib/stores/book-store";
import { transferBooks, type TransferRequest } from "./transfer";

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const book: BookMeta = {
  id: "a",
  title: "../A: book?",
  author: "Author",
  format: "epub",
  coverImage: null,
};
const pdf: BookMeta = { ...book, id: "b", format: "pdf" };
const load = async (id: string) => bytes(id);
function device(books: BookMeta[] = [book, pdf]) {
  const files = new Map<string, ArrayBuffer>();
  const write = vi.fn((name: string, data: ArrayBuffer) => {
    files.set(name, data);
  });
  const handle = (name: string) => ({
    name,
    kind: "file",
    async getFile() {
      const data = files.get(name) ?? bytes("");
      return { size: data.byteLength, arrayBuffer: async () => data };
    },
    async createWritable() {
      return {
        write: async (data: ArrayBuffer) => write(name, data),
        close: async () => {},
        abort: async () => {},
      };
    },
  });
  const getDirectoryHandle = vi.fn(async () => ({
    values: () => Array.from(files.keys(), handle),
    getFileHandle: async (name: string) => handle(name),
  }));
  const report = vi.fn();
  const request: TransferRequest = {
    books,
    folder: { name: "documents", getDirectoryHandle } as unknown as FileSystemDirectoryHandle,
    stopped: () => false,
    report,
  };
  return { files, write, request, getDirectoryHandle, report };
}
describe("KOReader USB transfers", () => {
  it("copies originals, verifies them and skips identical books even if renamed", async () => {
    const { files, request, getDirectoryHandle, write } = device();
    expect(await transferBooks(request, load)).toMatchObject({
      copied: 2,
      skipped: 0,
      failures: [],
    });
    expect(getDirectoryHandle).toHaveBeenCalledWith("Readmaxxing", { create: true });
    expect([...files.keys()]).toEqual([
      expect.stringMatching(/^A book - [a-f0-9]{12}\.epub$/),
      expect.stringMatching(/\.pdf$/),
    ]);
    expect([...files.values()]).toEqual([bytes("a"), bytes("b")]);
    files.delete([...files.keys()][0]!);
    files.set("renamed.epub", bytes("a"));
    expect(await transferBooks(request, load)).toMatchObject({ copied: 0, skipped: 2 });
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("verifies previously sent cloud books before requesting their content", async () => {
    const { request, files } = device([{ ...book, fileHash: await computeFileHash(bytes("a")) }]);
    await transferBooks(request, load);
    const offline = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await transferBooks(request, offline)).toMatchObject({ skipped: 1, failures: [] });
    expect(offline).not.toHaveBeenCalled();
    files.set([...files.keys()][0]!, bytes("z"));
    expect(await transferBooks(request, load)).toMatchObject({ copied: 1, skipped: 0 });
    expect(files.size).toBe(2);
  });
  it("leaves conflicting files and KOReader sidecars intact", async () => {
    const { files, request } = device([book]);
    const stem = "A book - " + (await computeFileHash(bytes("a"))).slice(0, 12);
    files.set(stem + ".epub", bytes("z"));
    files.set(stem + " (2).sdr", bytes("metadata"));
    await transferBooks(request, load);
    expect([...files.values()]).toEqual([bytes("z"), bytes("metadata"), bytes("a")]);
    expect(files.has(stem + " (3).epub")).toBe(true);
  });
  it("keeps going after a missing source and skips duplicates within a batch", async () => {
    const { request } = device([book, pdf, pdf]);
    const result = await transferBooks(request, async (id) => {
      if (id === "a") throw new Error();
      return load(id);
    });
    expect(result).toMatchObject({ copied: 1, skipped: 1, failures: [{ title: book.title }] });
  });
  it("stops before writing when cancelled during a download", async () => {
    const { request, write } = device();
    let cancelled = false;
    request.stopped = () => cancelled;
    await transferBooks(request, async (id) => {
      cancelled = true;
      return load(id);
    });
    expect(write).not.toHaveBeenCalled();
  });
  it("stops on disconnect and reports incomplete writes", async () => {
    const { request, write } = device();
    write.mockImplementationOnce(() => {
      throw new DOMException("gone", "NotFoundError");
    });
    const result = await transferBooks(request, load);
    expect(result.failures[0]?.reason).toContain("Reconnect");
    expect(result.copied).toBe(0);
    expect(write).toHaveBeenCalledOnce();
  });
  it("does not count a corrupted file as copied", async () => {
    const { request, write, files } = device();
    write.mockImplementationOnce((name) => {
      files.set(name, bytes("x"));
    });
    expect(await transferBooks(request, load)).toMatchObject({
      copied: 0,
      failures: [{ title: book.title }],
    });
  });
});
