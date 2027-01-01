import { computeFileHash } from "~/lib/book-hash";
import type { BookMeta } from "~/lib/stores/book-store";

export interface TransferProgress {
  copied: number;
  skipped: number;
  failures: { title: string; reason: string }[];
  current: string | null;
}

export interface TransferRequest {
  folder: FileSystemDirectoryHandle;
  books: readonly BookMeta[];
  stopped: () => boolean;
  report: (progress: TransferProgress) => void;
}

export function supportsUsbTransfer() {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

export function chooseFolder() {
  const browser: Window & {
    showDirectoryPicker?(options: {
      id: string;
      mode: "readwrite";
    }): Promise<FileSystemDirectoryHandle>;
  } = window;
  if (!browser.showDirectoryPicker) throw new Error("Directory picker unavailable");
  return browser.showDirectoryPicker({ id: "koreader", mode: "readwrite" });
}

export function transferError(error: unknown) {
  if (error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
      case "SecurityError":
        return "Allow write access to the books folder and try again.";
      case "NotFoundError":
      case "NotReadableError":
        return "Reconnect the reader and choose its books folder again.";
      case "QuotaExceededError":
        return "Free up space on the reader and try again.";
    }
  }
  return "Could not write to the reader. Check the connection and available space.";
}

function fileStem(title: string, hash: string) {
  const cleaned = title
    .normalize("NFC")
    .replace(/[<>:"/\\|?*]/g, " ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  const name = Array.from(cleaned).slice(0, 55).join("").trim() || "Book";
  return `${name} - ${hash.slice(0, 12)}`;
}

async function indexFolder(folder: FileSystemDirectoryHandle) {
  const names = new Set<string>();
  const bySize = new Map<number, File[]>();
  const byPrefix = new Map<string, File[]>();
  const checked = new Set<File>();
  const entries = folder as FileSystemDirectoryHandle & {
    values(): AsyncIterable<FileSystemHandle>;
  };
  for await (const entry of entries.values()) {
    names.add(entry.name.toLowerCase());
    if (entry.kind !== "file" || entry.name.startsWith(".") || !/\.(epub|pdf)$/i.test(entry.name))
      continue;
    const file = await (entry as FileSystemFileHandle).getFile();
    const group = bySize.get(file.size) ?? [];
    group.push(file);
    bySize.set(file.size, group);
    const prefix = / - ([0-9a-f]{12})(?: \(\d+\))?\.(?:epub|pdf)$/i.exec(entry.name)?.[1];
    if (prefix) {
      const matches = byPrefix.get(prefix) ?? [];
      matches.push(file);
      byPrefix.set(prefix, matches);
    }
  }
  const known = new Set<string>();
  return {
    async contains(hash: string, size?: number) {
      if (known.has(hash)) return true;
      const candidates = size === undefined ? byPrefix.get(hash.slice(0, 12)) : bySize.get(size);
      while (candidates?.length) {
        const file = candidates.pop()!;
        if (checked.has(file)) continue;
        checked.add(file);
        const digest = await computeFileHash(await file.arrayBuffer());
        known.add(digest);
        if (digest === hash) return true;
      }
      return false;
    },
    async copy(book: BookMeta, hash: string, data: ArrayBuffer) {
      const stem = fileStem(book.title, hash);
      let base = stem;
      for (
        let i = 2;
        names.has(`${base}.${book.format}`.toLowerCase()) || names.has(`${base}.sdr`.toLowerCase());
        i++
      )
        base = `${stem} (${i})`;
      const name = `${base}.${book.format}`;
      names.add(name.toLowerCase());
      const handle = await folder.getFileHandle(name, { create: true });
      if ((await handle.getFile()).size !== 0) throw new Error("File already exists");
      const stream = await handle.createWritable();
      try {
        await stream.write(data);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
      const saved = await handle.getFile();
      if (
        saved.size !== data.byteLength ||
        (await computeFileHash(await saved.arrayBuffer())) !== hash
      )
        throw new Error("Verification failed");
      known.add(hash);
    },
  };
}

export async function transferBooks(
  request: TransferRequest,
  load: (id: string) => Promise<ArrayBuffer>,
) {
  const { books, folder, report, stopped } = request;
  const progress: TransferProgress = { copied: 0, skipped: 0, failures: [], current: null };
  const destination =
    folder.name.toLowerCase() === "readmaxxing"
      ? folder
      : await folder.getDirectoryHandle("Readmaxxing", { create: true });
  const index = await indexFolder(destination);
  for (const book of books) {
    if (stopped()) break;
    report({ ...progress, current: book.title });
    try {
      if (book.fileHash && (await index.contains(book.fileHash))) {
        progress.skipped++;
        continue;
      }
      if (stopped()) break;
      const data = await load(book.id).catch(() => null);
      if (!data?.byteLength) {
        progress.failures = [
          ...progress.failures,
          { title: book.title, reason: "Book unavailable. Try opening it in the library first." },
        ];
        continue;
      }
      const hash = await computeFileHash(data);
      if (book.fileHash && book.fileHash !== hash) {
        progress.failures = [
          ...progress.failures,
          { title: book.title, reason: "The book file changed. Refresh the library and retry." },
        ];
      } else if (await index.contains(hash, data.byteLength)) progress.skipped++;
      else {
        if (stopped()) break;
        await index.copy(book, hash, data);
        progress.copied++;
      }
    } catch (error) {
      progress.failures = [
        ...progress.failures,
        { title: book.title, reason: transferError(error) },
      ];
      break;
    }
  }
  return progress;
}
