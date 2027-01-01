import { createContext, useContext, useRef, useState } from "react";
import { FolderOpen, Usb } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { DropdownMenuItem } from "~/components/ui/dropdown-menu";
import { FieldSet, FieldLegend } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  chooseFolder,
  supportsUsbTransfer,
  transferError,
  type TransferProgress,
} from "~/lib/koreader/transfer";
import type { BookMeta } from "~/lib/stores/book-store";
import { sendToKoreader } from "~/lib/themis/books/books-slice";
import { useAppStore } from "~/lib/themis/provider";

export const KoreaderContext = createContext<((bookId: string) => void) | null>(null);

export function KoreaderBookAction({ bookId }: { bookId: string }) {
  const open = useContext(KoreaderContext);
  if (!open) return null;
  return (
    <DropdownMenuItem onClick={() => open(bookId)}>
      <Usb />
      Sync to device
    </DropdownMenuItem>
  );
}

function BookDetails({ book }: { book: BookMeta }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{book.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{book.author}</span>
      </span>
      <span className="text-xs text-muted-foreground uppercase">{book.format}</span>
    </>
  );
}

export function KoreaderTransfer({
  initialId,
  folder,
  onFolderChange,
  close,
}: {
  initialId: string | null;
  folder: FileSystemDirectoryHandle | null;
  onFolderChange: (folder: FileSystemDirectoryHandle) => void;
  close: () => void;
}) {
  const store = useAppStore();
  const books = store.booksSelectors.selectAllBooks.useValue();
  const [selection, setSelection] = useState(
    () => new Set(initialId !== null ? [initialId] : books.map((book) => book.id)),
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const supported = supportsUsbTransfer();
  const selected = books.filter((book) => selection.has(book.id));
  const visible =
    initialId !== null
      ? selected
      : books.filter((book) =>
          `${book.title} ${book.author}`.toLowerCase().includes(query.trim().toLowerCase()),
        );
  const done = progress ? progress.copied + progress.skipped + progress.failures.length : 0;

  async function connect() {
    setError("");
    try {
      onFolderChange(await chooseFolder());
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError"))
        setError(transferError(cause));
    }
  }

  function send() {
    if (!folder || !selected.length || busy) return;
    stop.current = false;
    setStopping(false);
    setError("");
    setBusy(true);
    setTotal(selected.length);
    setProgress({ copied: 0, skipped: 0, failures: [], current: "Checking the destination…" });
    store.dispatch(
      sendToKoreader(
        {
          folder,
          books: selected,
          stopped: () => stop.current,
          report(next) {
            setProgress(next);
            if (next.current === null) setBusy(false);
          },
        },
        (reason) => {
          setBusy(false);
          setProgress(null);
          setError(reason);
        },
      ),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent showCloseButton={!busy} className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sync to device</DialogTitle>
          {!supported && (
            <DialogDescription>Device sync unavailable in this browser.</DialogDescription>
          )}
        </DialogHeader>
        {supported && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-muted-foreground">
                {folder
                  ? folder.name.toLowerCase() === "readmaxxing"
                    ? folder.name
                    : `${folder.name}/Readmaxxing`
                  : null}
              </span>
              <Button disabled={busy} variant="outline" size="sm" onClick={connect}>
                <FolderOpen data-icon="inline-start" />
                {folder ? "Change folder" : "Choose folder"}
              </Button>
            </div>
            {!progress && initialId !== null && (
              <div className="flex min-w-0 items-center gap-3 rounded-lg border p-3">
                {selected[0] ? (
                  <BookDetails book={selected[0]} />
                ) : (
                  <span role="alert">Book unavailable</span>
                )}
              </div>
            )}
            {!progress && initialId === null && (
              <FieldSet className="min-w-0 gap-2">
                <FieldLegend className="sr-only">Books to sync</FieldLegend>
                <div className="flex items-center justify-between">
                  <span>
                    {selected.length} of {books.length} selected
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSelection(
                        new Set(
                          selected.length === books.length ? [] : books.map((book) => book.id),
                        ),
                      );
                      setQuery("");
                    }}
                  >
                    {selected.length === books.length ? "Clear selection" : "Select entire library"}
                  </Button>
                </div>
                <Input
                  type="search"
                  aria-label="Filter books"
                  placeholder="Search title or author"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className="max-h-[32dvh] overflow-y-auto rounded-lg border">
                  {visible.length === 0 && (
                    <p className="p-3 text-muted-foreground">
                      {books.length ? "No matching books" : "Your library is empty"}
                    </p>
                  )}
                  {visible.map((book) => (
                    <label
                      className="flex cursor-pointer items-center gap-3 p-2 hover:bg-muted"
                      key={book.id}
                    >
                      <input
                        type="checkbox"
                        checked={selection.has(book.id)}
                        onChange={(event) => {
                          const next = new Set(selection);
                          if (event.target.checked) next.add(book.id);
                          else next.delete(book.id);
                          setSelection(next);
                        }}
                      />
                      <BookDetails book={book} />
                    </label>
                  ))}
                </div>
              </FieldSet>
            )}
            {progress && (
              <div className="flex min-w-0 flex-col gap-2" role="status">
                <p className="truncate font-medium">
                  {busy
                    ? stopping
                      ? "Stopping…"
                      : progress.current
                    : done < total
                      ? "Transfer stopped"
                      : progress.failures.length
                        ? "Finished with errors"
                        : "Transfer complete"}
                </p>
                <progress
                  className="w-full"
                  aria-label="Books processed"
                  value={done}
                  max={total}
                />
                <p>
                  {progress.copied} copied · {progress.skipped} skipped · {progress.failures.length}{" "}
                  failed · {total - done} remaining
                </p>
                {progress.failures.length > 0 && (
                  <ul className="max-h-36 overflow-auto text-destructive">
                    {progress.failures.map(({ title, reason }, i) => (
                      <li key={i}>
                        {title} — {reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              {busy ? (
                <Button
                  variant="outline"
                  disabled={stopping}
                  onClick={() => {
                    stop.current = true;
                    setStopping(true);
                  }}
                >
                  Stop transfer
                </Button>
              ) : progress ? (
                <>
                  <Button variant="outline" onClick={() => setProgress(null)}>
                    {initialId !== null ? "Back to book" : "Back to books"}
                  </Button>
                  <Button onClick={close}>Done</Button>
                </>
              ) : (
                <>
                  <Button variant="outline" onClick={close}>
                    Cancel
                  </Button>
                  <Button disabled={!folder || !selected.length} onClick={send}>
                    Sync {selected.length} {selected.length === 1 ? "book" : "books"}
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
