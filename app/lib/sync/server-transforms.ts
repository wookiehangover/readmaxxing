import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";

export interface LocalChatSession {
  id: string;
  bookId: string;
  title: string;
  messages: LocalChatMessage[];
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface LocalChatMessage {
  id: string;
  role: string;
  content: string;
  createdAt: number;
  parts?: unknown[];
}

export function toTimestamp(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" || value instanceof Date) {
    const ms = new Date(value as string).getTime();
    if (!isNaN(ms)) return ms;
  }
  return Date.now();
}

export function toOptionalTimestamp(value: unknown): number | undefined {
  if (value == null) return undefined;
  return toTimestamp(value);
}

export function serverBookToLocal(record: Record<string, unknown>): Record<string, unknown> {
  return {
    id: record.id,
    title: (record.title as string) ?? "",
    author: (record.author as string) ?? "",
    coverImage: null,
    format: (record.format as string) ?? "epub",
    remoteCoverUrl: (record.coverBlobUrl as string) ?? undefined,
    remoteFileUrl: (record.fileBlobUrl as string) ?? undefined,
    fileHash: (record.fileHash as string) ?? undefined,
    updatedAt: toTimestamp(record.updatedAt),
    deletedAt: toOptionalTimestamp(record.deletedAt),
  };
}

export function serverPositionToLocal(record: Record<string, unknown>): {
  id: string;
  cfi: string;
  updatedAt: number;
} {
  const bookId = (record.bookId as string) ?? (record.id as string);
  return {
    id: bookId,
    cfi: (record.cfi as string) ?? "",
    updatedAt: toTimestamp(record.updatedAt),
  };
}

export function serverHighlightToLocal(record: Record<string, unknown>): Record<string, unknown> {
  return {
    id: record.id,
    bookId: record.bookId,
    cfiRange: (record.cfiRange as string) ?? "",
    text: (record.text as string) ?? "",
    color: (record.color as string) ?? "yellow",
    createdAt: toTimestamp(record.createdAt),
    updatedAt: toTimestamp(record.updatedAt ?? record.createdAt),
    pageNumber: (record.pageNumber as number) ?? undefined,
    textOffset: (record.textOffset as number) ?? undefined,
    textLength: (record.textLength as number) ?? undefined,
    textAnchor: (record.textAnchor as Record<string, unknown>) ?? undefined,
    note: (record.note as string) ?? undefined,
    deletedAt: toOptionalTimestamp(record.deletedAt),
  };
}

export function serverBookmarkToLocal(record: Record<string, unknown>): Record<string, unknown> {
  return {
    id: record.id,
    bookId: record.bookId,
    cfi: (record.cfi as string) ?? undefined,
    label: (record.label as string) ?? undefined,
    pageNumber: (record.pageNumber as number) ?? undefined,
    displayPage: (record.displayPage as number) ?? undefined,
    createdAt: toTimestamp(record.createdAt),
    updatedAt: toTimestamp(record.updatedAt ?? record.createdAt),
    deletedAt: toOptionalTimestamp(record.deletedAt),
  };
}

export function serverPageAnchorToLocal(record: Record<string, unknown>): PageAnchor {
  return {
    id: record.id as string,
    bookId: record.bookId as string,
    kind: record.kind as PageAnchor["kind"],
    target: record.target as string,
    position: record.position as number,
    printedPage: (record.printedPage as number) ?? undefined,
    text: (record.text as string) ?? undefined,
    createdAt: toTimestamp(record.createdAt),
    updatedAt: toTimestamp(record.updatedAt),
    deletedAt: toOptionalTimestamp(record.deletedAt),
  };
}

export function serverNotebookToLocal(record: Record<string, unknown>): Record<string, unknown> {
  return {
    bookId: (record.bookId as string) ?? "",
    content: record.content ?? {},
    updatedAt: toTimestamp(record.updatedAt),
  };
}

export function serverChatSessionToLocal(record: Record<string, unknown>): LocalChatSession {
  return {
    id: (record.id as string) ?? "",
    bookId: (record.bookId as string) ?? "",
    title: (record.title as string) ?? "",
    messages: [],
    createdAt: toTimestamp(record.createdAt),
    updatedAt: toTimestamp(record.updatedAt),
    deletedAt: toOptionalTimestamp(record.deletedAt),
  };
}

export function serverChatMessageToLocal(record: Record<string, unknown>): LocalChatMessage {
  return {
    id: (record.id as string) ?? "",
    role: (record.role as string) ?? "user",
    content: (record.content as string) ?? "",
    createdAt: toTimestamp(record.createdAt),
    parts: record.parts != null ? (record.parts as unknown[]) : undefined,
  };
}
