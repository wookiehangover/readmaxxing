import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ChangeEntry } from "~/lib/sync/types";

vi.mock("~/lib/database/book/book", () => ({
  upsertBook: vi.fn(async () => null),
  softDeleteBook: vi.fn(async () => true),
  findBookByUserAndHash: vi.fn(async () => null),
  insertTombstonedBook: vi.fn(async () => null),
  getBookByIdForUser: vi.fn(async () => null),
  updateBookBlobUrls: vi.fn(async () => null),
}));

vi.mock("~/lib/database/auth-middleware", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("~/lib/database/annotation/highlight", () => ({
  upsertHighlight: vi.fn(),
  softDeleteHighlight: vi.fn(),
}));
vi.mock("~/lib/database/annotation/notebook", () => ({ upsertNotebook: vi.fn() }));
vi.mock("~/lib/database/bookmark/bookmark", () => ({
  upsertBookmark: vi.fn(),
  softDeleteBookmark: vi.fn(),
}));
vi.mock("~/lib/database/book/reading-position", () => ({ upsertPosition: vi.fn() }));
vi.mock("~/lib/database/chat/chat-session", () => ({
  upsertSession: vi.fn(),
  softDeleteSession: vi.fn(),
  upsertMessage: vi.fn(),
}));
vi.mock("~/lib/database/settings/user-settings", () => ({ upsertSettings: vi.fn() }));
vi.mock("~/lib/database/user/user", () => ({ upsertUser: vi.fn() }));

import { processEntry } from "~/lib/sync/push-entry.server";
import {
  upsertBook,
  findBookByUserAndHash,
  insertTombstonedBook,
  getBookByIdForUser,
  updateBookBlobUrls,
} from "~/lib/database/book/book";
import { upsertMessage } from "~/lib/database/chat/chat-session";
import { upsertBookmark, softDeleteBookmark } from "~/lib/database/bookmark/bookmark";
import { upsertPosition } from "~/lib/database/book/reading-position";
import { upsertSettings } from "~/lib/database/settings/user-settings";

const upsertBookMock = upsertBook as ReturnType<typeof vi.fn>;
const findMock = findBookByUserAndHash as ReturnType<typeof vi.fn>;
const insertTombstoneMock = insertTombstonedBook as ReturnType<typeof vi.fn>;
const getByIdMock = getBookByIdForUser as ReturnType<typeof vi.fn>;
const updateUrlsMock = updateBookBlobUrls as ReturnType<typeof vi.fn>;
const upsertBookmarkMock = upsertBookmark as ReturnType<typeof vi.fn>;
const softDeleteBookmarkMock = softDeleteBookmark as ReturnType<typeof vi.fn>;
const upsertPositionMock = upsertPosition as ReturnType<typeof vi.fn>;

function makeBookEntry(overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id: "change-1",
    entity: "book",
    entityId: "book-new",
    operation: "put",
    data: {
      id: "book-new",
      title: "Dup",
      author: "Anon",
      format: "epub",
      fileHash: "hash-abc",
      updatedAt: 2000,
    },
    timestamp: 2000,
    synced: false,
    ...overrides,
  };
}

beforeEach(() => {
  upsertBookMock.mockClear();
  findMock.mockReset();
  insertTombstoneMock.mockReset();
  getByIdMock.mockReset();
  updateUrlsMock.mockClear();
  upsertBookmarkMock.mockClear();
  softDeleteBookmarkMock.mockClear();
  upsertPositionMock.mockClear();
});

it("acknowledges a legacy theme change without saving it to the account", async () => {
  const result = await processEntry("u1", {
    id: "change-1",
    entity: "settings",
    entityId: "user-settings",
    operation: "put",
    data: { theme: "dark", colorTheme: "nord", updatedAt: 2000 },
    timestamp: 2000,
    synced: false,
  });

  expect(result).toEqual({ accepted: true });
  expect(upsertSettings).not.toHaveBeenCalled();
});

describe("processEntry book dedup branch", () => {
  it("returns canonicalId and tombstones incoming when fileHash matches a different book", async () => {
    findMock.mockResolvedValue({
      id: "book-canonical",
      userId: "u1",
      fileHash: "hash-abc",
      deletedAt: null,
    });
    getByIdMock.mockResolvedValue(null);

    const result = await processEntry("u1", makeBookEntry());

    expect(result).toEqual({ accepted: true, canonicalId: "book-canonical" });
    expect(insertTombstoneMock).toHaveBeenCalledWith("u1", {
      id: "book-new",
      fileHash: "hash-abc",
      createdAt: new Date(2000),
    });
    expect(upsertBookMock).not.toHaveBeenCalled();
  });

  it("does not tombstone when the incoming id is already soft-deleted", async () => {
    findMock.mockResolvedValue({
      id: "book-canonical",
      userId: "u1",
      fileHash: "hash-abc",
      deletedAt: null,
    });
    getByIdMock.mockResolvedValue({
      id: "book-new",
      userId: "u1",
      deletedAt: new Date(),
    });

    const result = await processEntry("u1", makeBookEntry());

    expect(result.canonicalId).toBe("book-canonical");
    expect(insertTombstoneMock).not.toHaveBeenCalled();
  });

  it("upserts normally when fileHash is missing", async () => {
    const entry = makeBookEntry({
      data: { id: "book-new", title: "No hash", updatedAt: 1000 },
    });

    const result = await processEntry("u1", entry);

    expect(result).toEqual({ accepted: true });
    expect(findMock).not.toHaveBeenCalled();
    expect(upsertBookMock).toHaveBeenCalled();
  });

  it("upserts normally when no existing book matches the fileHash", async () => {
    findMock.mockResolvedValue(null);

    const result = await processEntry("u1", makeBookEntry());

    expect(result).toEqual({ accepted: true });
    expect(upsertBookMock).toHaveBeenCalled();
    expect(insertTombstoneMock).not.toHaveBeenCalled();
  });

  it("passes null deletedAt for restored book put entries", async () => {
    findMock.mockResolvedValue(null);

    await processEntry("u1", makeBookEntry({ data: { id: "book-new", deletedAt: null } }));

    expect(upsertBookMock).toHaveBeenCalledWith("u1", expect.objectContaining({ deletedAt: null }));
  });

  it("passes deletedAt for soft-deleted book put entries", async () => {
    findMock.mockResolvedValue(null);

    await processEntry("u1", makeBookEntry({ data: { id: "book-new", deletedAt: 0 } }));

    expect(upsertBookMock).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ deletedAt: new Date(0) }),
    );
  });

  it("passes null deletedAt for live book put entries with no deletedAt field", async () => {
    findMock.mockResolvedValue(null);

    await processEntry("u1", makeBookEntry({ data: { id: "book-new", updatedAt: 2000 } }));

    expect(upsertBookMock).toHaveBeenCalledWith("u1", expect.objectContaining({ deletedAt: null }));
  });

  it("upserts a live new id when only same-hash rows are soft-deleted", async () => {
    findMock.mockResolvedValue(null);
    const entry = makeBookEntry({
      entityId: "book-reupload",
      data: {
        id: "book-reupload",
        title: "Re-upload",
        fileHash: "hash-abc",
        remoteFileUrl: "https://blob.vercel-storage.com/file.epub",
        remoteCoverUrl: "https://blob.vercel-storage.com/cover.jpg",
        updatedAt: 3000,
      },
      timestamp: 3000,
    });

    const result = await processEntry("u1", entry);

    expect(result).toEqual({ accepted: true });
    expect(upsertBookMock).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ id: "book-reupload", fileHash: "hash-abc", deletedAt: null }),
    );
    expect(insertTombstoneMock).not.toHaveBeenCalled();
    expect(updateUrlsMock).toHaveBeenCalledWith("book-reupload", {
      fileBlobUrl: "https://blob.vercel-storage.com/file.epub",
      coverBlobUrl: "https://blob.vercel-storage.com/cover.jpg",
    });
  });

  it("upserts normally when the matching canonical is the same id (idempotent re-push)", async () => {
    findMock.mockResolvedValue({
      id: "book-new",
      userId: "u1",
      fileHash: "hash-abc",
      deletedAt: null,
    });

    const result = await processEntry("u1", makeBookEntry());

    expect(result).toEqual({ accepted: true });
    expect(upsertBookMock).toHaveBeenCalled();
    expect(insertTombstoneMock).not.toHaveBeenCalled();
  });
});

describe("processEntry position branch", () => {
  it("passes position content and the change timestamp to the furthest-wins upsert", async () => {
    const result = await processEntry("u1", {
      id: "change-position-1",
      entity: "position",
      entityId: "book-1",
      operation: "put",
      data: { bookId: "book-1", cfi: "page:12" },
      timestamp: 2000,
      synced: false,
    });

    expect(result).toEqual({ accepted: true });
    expect(upsertPositionMock).toHaveBeenCalledWith("u1", "book-1", "page:12", new Date(2000));
  });
});

describe("processEntry book blob URLs", () => {
  it("calls updateBookBlobUrls with both URLs when the client sends them", async () => {
    findMock.mockResolvedValue(null);
    const entry = makeBookEntry({
      data: {
        id: "book-new",
        title: "Test",
        fileHash: "hash-abc",
        remoteFileUrl: "https://blob.vercel-storage.com/file.epub",
        remoteCoverUrl: "https://blob.vercel-storage.com/cover.jpg",
        updatedAt: 2000,
      },
    });

    const result = await processEntry("u1", entry);

    expect(result).toEqual({ accepted: true });
    expect(upsertBookMock).toHaveBeenCalled();
    expect(updateUrlsMock).toHaveBeenCalledWith("book-new", {
      fileBlobUrl: "https://blob.vercel-storage.com/file.epub",
      coverBlobUrl: "https://blob.vercel-storage.com/cover.jpg",
    });
  });

  it("does not call updateBookBlobUrls when neither URL is provided", async () => {
    findMock.mockResolvedValue(null);
    const entry = makeBookEntry({
      data: { id: "book-new", title: "Test", updatedAt: 2000 },
    });

    await processEntry("u1", entry);

    expect(upsertBookMock).toHaveBeenCalled();
    expect(updateUrlsMock).not.toHaveBeenCalled();
  });

  it("passes undefined for the missing URL so COALESCE preserves existing DB values", async () => {
    findMock.mockResolvedValue(null);
    const entry = makeBookEntry({
      data: {
        id: "book-new",
        remoteFileUrl: "https://blob.vercel-storage.com/file.epub",
        updatedAt: 2000,
      },
    });

    await processEntry("u1", entry);

    expect(updateUrlsMock).toHaveBeenCalledWith("book-new", {
      fileBlobUrl: "https://blob.vercel-storage.com/file.epub",
      coverBlobUrl: undefined,
    });
  });

  it("does not persist URLs on the dedup tombstone branch", async () => {
    findMock.mockResolvedValue({
      id: "book-canonical",
      userId: "u1",
      fileHash: "hash-abc",
      deletedAt: null,
    });
    getByIdMock.mockResolvedValue(null);

    const result = await processEntry(
      "u1",
      makeBookEntry({
        data: {
          id: "book-new",
          fileHash: "hash-abc",
          remoteFileUrl: "https://blob.vercel-storage.com/file.epub",
          updatedAt: 2000,
        },
      }),
    );

    expect(result.canonicalId).toBe("book-canonical");
    expect(updateUrlsMock).not.toHaveBeenCalled();
  });
});

describe("processEntry bookmark branch", () => {
  it("upserts bookmark put entries", async () => {
    const result = await processEntry("u1", {
      id: "change-bookmark-1",
      entity: "bookmark",
      entityId: "bookmark-1",
      operation: "put",
      data: {
        id: "bookmark-1",
        bookId: "book-1",
        cfi: "epubcfi(/6/2)",
        label: "Chapter 1",
        pageNumber: null,
        displayPage: 12,
        createdAt: 1000,
        updatedAt: 2000,
      },
      timestamp: 2000,
      synced: false,
    });

    expect(result).toEqual({ accepted: true });
    expect(upsertBookmarkMock).toHaveBeenCalledWith("u1", {
      id: "bookmark-1",
      bookId: "book-1",
      cfi: "epubcfi(/6/2)",
      label: "Chapter 1",
      pageNumber: null,
      displayPage: 12,
      createdAt: new Date(1000),
      updatedAt: new Date(2000),
      deletedAt: null,
    });
  });

  it("soft-deletes bookmark delete entries", async () => {
    const result = await processEntry("u1", {
      id: "change-bookmark-2",
      entity: "bookmark",
      entityId: "bookmark-1",
      operation: "delete",
      data: null,
      timestamp: 2000,
      synced: false,
    });

    expect(result).toEqual({ accepted: true });
    expect(softDeleteBookmarkMock).toHaveBeenCalledWith("u1", "bookmark-1");
  });
});

describe("processEntry chat_message branch", () => {
  const upsertMessageMock = upsertMessage as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    upsertMessageMock.mockClear();
  });

  it("rejects put entries without hitting the DB", async () => {
    const entry: ChangeEntry = {
      id: "change-msg-1",
      entity: "chat_message",
      entityId: "msg-1",
      operation: "put",
      data: {
        id: "msg-1",
        sessionId: "sess-1",
        role: "user",
        content: "hi",
        createdAt: 9999999999999,
      },
      timestamp: 2000,
      synced: false,
    };

    const result = await processEntry("u1", entry);

    expect(result.accepted).toBe(false);
    expect(result.reason).toMatch(/not accepted/i);
    expect(upsertMessageMock).not.toHaveBeenCalled();
  });

  it("rejects delete entries without hitting the DB", async () => {
    const entry: ChangeEntry = {
      id: "change-msg-2",
      entity: "chat_message",
      entityId: "msg-2",
      operation: "delete",
      data: null,
      timestamp: 2000,
      synced: false,
    };

    const result = await processEntry("u1", entry);

    expect(result.accepted).toBe(false);
    expect(upsertMessageMock).not.toHaveBeenCalled();
  });
});
