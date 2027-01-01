import { KoreaderBookAction } from "~/components/workspace/koreader-transfer";
import { useCallback, useMemo, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  CloudDownload,
  Ellipsis,
  Loader2,
  MessageSquare,
  NotebookPen,
  RefreshCw,
  Share2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { BookCover } from "~/components/book-list";
import { ShareDialog } from "~/components/share-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { type BookMeta, bookNeedsDownload } from "~/lib/stores/book-store";
import { sortBooksForTable, type SortDirection, type TableSortColumn } from "~/lib/workspace-utils";
import { useAuth } from "~/lib/context/auth-context";
import { useAppStore } from "~/lib/themis/provider";
import { cn } from "~/lib/utils";

interface LibraryTableProps {
  books: BookMeta[];
  onOpenBook: (book: BookMeta) => void;
  onOpenNotebook: (book: BookMeta) => void;
  onOpenChat: (book: BookMeta) => void;
  onDeleteBook: (bookId: string) => void;
  onReloadBook: (bookId: string) => void;
  syncActive: boolean;
  downloadingBookIds: ReadonlySet<string>;
}

type SortState = { column: TableSortColumn; direction: SortDirection };

function formatDate(ts: number | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function SortHeader({
  label,
  column,
  sort,
  onSort,
  className,
}: {
  label: string;
  column: TableSortColumn;
  sort: SortState;
  onSort: (column: TableSortColumn) => void;
  className?: string;
}) {
  const active = sort.column === column;
  const Icon = active ? (sort.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex items-center gap-1 text-left font-medium hover:text-foreground"
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      >
        {label}
        <Icon className={cn("size-3", { "opacity-40": !active })} />
      </button>
    </TableHead>
  );
}

export function LibraryTable({
  books,
  onOpenBook,
  onOpenNotebook,
  onOpenChat,
  onDeleteBook,
  onReloadBook,
  syncActive,
  downloadingBookIds,
}: LibraryTableProps) {
  const store = useAppStore();
  const { isAuthenticated } = useAuth();
  const lastOpenedMap = store.workspaceRestoreSelectors.selectLastOpenedMap.useValue();

  const [sort, setSort] = useState<SortState>({ column: "lastOpened", direction: "desc" });
  const [shareBook, setShareBook] = useState<BookMeta | null>(null);

  const handleSort = useCallback((column: TableSortColumn) => {
    setSort((prev) => {
      if (prev.column === column) {
        return { column, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { column, direction: column === "lastOpened" ? "desc" : "asc" };
    });
  }, []);

  const sortedBooks = useMemo(
    () => sortBooksForTable(books, sort.column, sort.direction, lastOpenedMap),
    [books, sort, lastOpenedMap],
  );

  const handleShareBook = useCallback((book: BookMeta) => {
    if (!book.remoteFileUrl) {
      toast.warning("Sign in and sync this book before sharing it.");
      return;
    }
    setShareBook(book);
  }, []);

  return (
    <div className="h-full overflow-y-auto pb-(--mobile-nav-clearance)">
      <Table className="table-fixed md:table-auto">
        <TableHeader className="sticky top-0 bg-background">
          <TableRow>
            <TableHead className="w-12" />
            <SortHeader label="Title" column="title" sort={sort} onSort={handleSort} />
            <SortHeader
              label="Author"
              column="author"
              sort={sort}
              onSort={handleSort}
              className="hidden md:table-cell"
            />
            <SortHeader
              label="Format"
              column="format"
              sort={sort}
              onSort={handleSort}
              className="hidden w-20 md:table-cell"
            />
            <SortHeader
              label="Last opened"
              column="lastOpened"
              sort={sort}
              onSort={handleSort}
              className="hidden w-32 md:table-cell"
            />
            <SortHeader
              label="Updated"
              column="updated"
              sort={sort}
              onSort={handleSort}
              className="hidden w-32 md:table-cell"
            />
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedBooks.map((book) => {
            const needsDownload = bookNeedsDownload(book);
            const isDownloading = downloadingBookIds.has(book.id);
            const lastOpened = lastOpenedMap?.get(book.id);
            return (
              <TableRow
                key={book.id}
                className={cn("cursor-pointer", {
                  "opacity-70": needsDownload,
                  "cursor-wait": isDownloading,
                })}
                aria-disabled={isDownloading}
                onClick={() => {
                  if (!isDownloading) onOpenBook(book);
                }}
              >
                <TableCell>
                  <div className="relative">
                    {book.coverImage || book.remoteCoverUrl ? (
                      <BookCover
                        coverImage={book.coverImage}
                        remoteCoverUrl={book.remoteCoverUrl}
                        bookId={book.id}
                        updatedAt={book.updatedAt}
                      />
                    ) : (
                      <div className="flex h-12 w-8 items-center justify-center rounded bg-muted">
                        <span className="text-xs text-muted-foreground">📖</span>
                      </div>
                    )}
                    {(needsDownload || isDownloading) && (
                      <div className="absolute inset-0 flex items-center justify-center rounded bg-black/30">
                        {isDownloading ? (
                          <Loader2 className="size-3 animate-spin text-white" aria-hidden="true" />
                        ) : (
                          <CloudDownload className="size-3 text-white" />
                        )}
                        {isDownloading && <span className="sr-only">Downloading…</span>}
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell className="max-w-0 font-medium">
                  <span className="block truncate">{book.title}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground md:hidden">
                    {book.author}
                  </span>
                </TableCell>
                <TableCell className="hidden max-w-0 text-muted-foreground md:table-cell">
                  <span className="block truncate">{book.author}</span>
                </TableCell>
                <TableCell className="hidden uppercase text-muted-foreground md:table-cell">
                  {book.format ?? "epub"}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {formatDate(lastOpened)}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {formatDate(book.updatedAt)}
                </TableCell>
                <TableCell
                  className="text-right"
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent md:size-7"
                      render={<button type="button" />}
                      aria-label="Book actions"
                    >
                      <Ellipsis className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-auto">
                      <DropdownMenuItem onClick={() => onOpenNotebook(book)}>
                        <NotebookPen className="size-4" />
                        Open notebook
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onOpenChat(book)}>
                        <MessageSquare className="size-4" />
                        Open chat
                      </DropdownMenuItem>
                      {isAuthenticated && (
                        <DropdownMenuItem onClick={() => handleShareBook(book)}>
                          <Share2 className="size-4" />
                          Share
                        </DropdownMenuItem>
                      )}
                      {syncActive && (
                        <DropdownMenuItem onClick={() => onReloadBook(book.id)}>
                          <RefreshCw className="size-4" />
                          Sync
                        </DropdownMenuItem>
                      )}
                      <KoreaderBookAction bookId={book.id} />
                      <DropdownMenuItem variant="destructive" onClick={() => onDeleteBook(book.id)}>
                        <Trash2 className="size-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <ShareDialog
        book={shareBook}
        open={shareBook !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setShareBook(null);
        }}
      />
    </div>
  );
}
