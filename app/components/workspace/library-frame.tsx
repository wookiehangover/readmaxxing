import {
  createContext,
  useContext,
  useState,
  type ChangeEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Bug, Upload, Usb } from "lucide-react";
import { useNavigate } from "react-router";
import { KoreaderContext, KoreaderTransfer } from "./koreader-transfer";
import { AppNavigation } from "~/components/app-navigation";
import { AppTabBar } from "~/components/mobile-nav/app-tab-bar";
import { BugReportDialog } from "~/components/bug-report-dialog";
import {
  ActionMenu,
  ActionMenuContent,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuLabel,
  ActionMenuSeparator,
  ActionMenuTrigger,
} from "~/components/ui/action-menu";
import { useIsMobile } from "~/hooks/use-mobile";
import { getBookReadingPath } from "~/lib/reading-route";
import { useAppStore } from "~/lib/themis/provider";
import { cn } from "~/lib/utils";
import { sortBooks } from "~/lib/workspace-utils";

const LibraryHeaderControlsContext = createContext<HTMLElement | null | undefined>(undefined);

export function LibraryHeaderControls({ children }: { readonly children: ReactNode }) {
  const container = useContext(LibraryHeaderControlsContext);
  if (container === undefined) return children;
  return container ? createPortal(children, container) : null;
}

interface LibraryFrameProps {
  readonly children: ReactNode;
  readonly fileInputRef: MutableRefObject<HTMLInputElement | null>;
  readonly onFileInput: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function LibraryFrame({ children, fileInputRef, onFileInput }: LibraryFrameProps) {
  const store = useAppStore();
  const books = store.booksSelectors.selectAllBooks.useValue();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [transfer, setTransfer] = useState<string | null | undefined>(undefined);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [headerControlsElement, setHeaderControlsElement] = useState<HTMLDivElement | null>(null);
  const lastOpenedMap = store.workspaceRestoreSelectors.selectLastOpenedMap.useValue();
  const recentBooks = sortBooks(
    books.filter((book) => lastOpenedMap.has(book.id)),
    "recent",
    lastOpenedMap,
  ).slice(0, 5);

  const actionsMenu = (
    <ActionMenu glass={isMobile}>
      <ActionMenuTrigger label="More library actions" />
      <ActionMenuContent className="w-auto">
        <ActionMenuGroup>
          <ActionMenuItem icon={<Upload />} onClick={() => fileInputRef.current?.click()}>
            Upload book
          </ActionMenuItem>
          <ActionMenuItem icon={<Usb />} onClick={() => setTransfer(null)}>
            Send to KOReader
          </ActionMenuItem>
          <ActionMenuItem icon={<Bug />} onClick={() => setBugReportOpen(true)}>
            Bug report
          </ActionMenuItem>
        </ActionMenuGroup>
        {recentBooks.length > 0 ? (
          <>
            <ActionMenuSeparator />
            <ActionMenuGroup>
              <ActionMenuLabel>Recent</ActionMenuLabel>
              {recentBooks.map((book) => (
                <ActionMenuItem key={book.id} onClick={() => navigate(getBookReadingPath(book.id))}>
                  <span className="block min-w-0 truncate" title={book.title}>
                    {book.title}
                  </span>
                </ActionMenuItem>
              ))}
            </ActionMenuGroup>
          </>
        ) : null}
      </ActionMenuContent>
    </ActionMenu>
  );

  return (
    <LibraryHeaderControlsContext.Provider value={headerControlsElement}>
      <div
        className={cn("relative flex h-full min-w-0 flex-1 flex-col", {
          "[--mobile-nav-clearance:4.25rem]": isMobile,
        })}
      >
        <header className="flex shrink-0 items-center py-2 md:items-start md:py-5">
          <div
            ref={setHeaderControlsElement}
            data-slot="library-header-controls"
            className="flex min-w-0 flex-1 items-center"
          />
          {isMobile ? (
            <div className="shrink-0 pr-4">{actionsMenu}</div>
          ) : (
            <div
              data-slot="library-header-navigation"
              className="hidden max-w-full shrink-0 md:block"
            >
              <AppNavigation>{actionsMenu}</AppNavigation>
            </div>
          )}
        </header>
        <input
          ref={fileInputRef}
          type="file"
          accept=".epub,.pdf"
          multiple
          className="hidden"
          onChange={onFileInput}
        />
        <div className="min-h-0 flex-1">
          <KoreaderContext.Provider value={setTransfer}>{children}</KoreaderContext.Provider>
        </div>
        {transfer !== undefined && (
          <KoreaderTransfer
            folder={folder}
            onFolderChange={setFolder}
            initialId={transfer}
            close={() => setTransfer(undefined)}
          />
        )}
        {isMobile ? <AppTabBar /> : null}
        <BugReportDialog open={bugReportOpen} onOpenChange={setBugReportOpen} hideTrigger />
      </div>
    </LibraryHeaderControlsContext.Provider>
  );
}
