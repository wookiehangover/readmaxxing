import { Fragment, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Camera,
  Download,
  FastForward,
  Info,
  LayoutGrid,
  Library,
  Plus,
  SettingsIcon,
  Share2,
  TableOfContents,
  Type,
  Usb,
  Zap,
  ClipboardCopyIcon,
  History,
  RefreshCw,
  MessageSquareText,
} from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { AddPhotos, type AddPhotosHandle } from "~/components/page-photos/add-photos";
import { PrintedPagesDialog } from "~/components/page-photos/printed-pages-dialog";
import { ShareDialog } from "~/components/share-dialog";
import { TocList } from "~/components/book-list";
import {
  ActionMenu,
  ActionMenuContent,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuLabel,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuSub,
  ActionMenuSubContent,
  ActionMenuSubTrigger,
  ActionMenuTrigger,
  GlassMenuTree,
} from "~/components/ui/action-menu";
import { useDeviceTransfer } from "~/hooks/use-device-transfer";
import { useAuth } from "~/lib/context/auth-context";
import type { TocEntry } from "~/lib/context/reader-context";
import { useOptionalWorkspace } from "~/lib/context/workspace-context";
import type { BookMeta } from "~/lib/stores/book-store";
import type { ReaderLayout, PdfLayout, Settings, TextAlign } from "~/lib/settings";
import { exportNotebookMarkdown } from "~/lib/editor/export-notebook-markdown";
import { useReadingChatMenuActions } from "~/lib/context/reading-chat-menu-context";
import { ChatBookSelectorMenu } from "~/components/chat/chat-book-selector";
import { ChatRecentSessionsMenu } from "~/components/chat/chat-session-menu";
import { ReaderFormattingStepper } from "~/components/reader-formatting-stepper";
import { usePageTurnExperiment } from "~/components/page-turn-experiment";
import { useReadingRail } from "~/components/reading-shell/reading-rail-context";

interface ReaderFormattingMenuProps {
  settings: Settings;
  onUpdateSettings: (update: Partial<Settings>) => void;
  isPdf?: boolean;
}

interface ReaderActionsMenuProps {
  book?: BookMeta;
  onSyncToFurthestPage?: () => void | Promise<void>;
  onDownload?: () => void | Promise<void>;
  onBookmarkPage?: () => void | Promise<void>;
  onCopyPageAsMarkdown?: () => void;
  onOpenSpeedread?: () => void;
  isBookmarked?: boolean;
  bookmarksLoaded?: boolean;
}

interface ReaderSettingsMenuProps extends ReaderFormattingMenuProps, ReaderActionsMenuProps {
  toc?: TocEntry[];
  onNavigateToToc?: (href: string) => void;
  onOpenContactSheet?: () => void;
}

const layoutOptions: { value: ReaderLayout; label: string }[] = [
  { value: "single", label: "Single Page" },
  { value: "spread", label: "Two Page Spread" },
  { value: "scroll", label: "Continuous Scroll" },
];

const pdfLayoutOptions: { value: PdfLayout; label: string }[] = [
  { value: "original", label: "Original Size" },
  { value: "fit-height", label: "Fit to Height" },
  { value: "fit-width", label: "Fit to Width" },
  { value: "two-page", label: "Two Page" },
  { value: "continuous", label: "Continuous" },
];

const fontSections = [
  {
    label: "Serif",
    options: [
      { value: "Literata", label: "Literata" },
      { value: "Merriweather", label: "Merriweather" },
      { value: "Lora", label: "Lora" },
      { value: "Source Serif 4", label: "Source Serif 4" },
    ],
  },
  {
    label: "Sans-serif",
    options: [
      { value: "Geist", label: "Geist" },
      { value: "Inter", label: "Inter" },
    ],
  },
  {
    label: "Monospace",
    options: [
      { value: "Geist Mono", label: "Geist Mono" },
      { value: "Berkeley Mono", label: "Berkeley Mono" },
    ],
  },
] as const;

const textAlignOptions: { value: string; label: string; actualValue: TextAlign }[] = [
  { value: "default", label: "Default", actualValue: undefined },
  { value: "left", label: "Left", actualValue: "left" },
  { value: "center", label: "Center", actualValue: "center" },
  { value: "right", label: "Right", actualValue: "right" },
  { value: "justify", label: "Justify", actualValue: "justify" },
];

function ReaderFormattingMenuItems({
  settings,
  onUpdateSettings,
  isPdf,
}: ReaderFormattingMenuProps) {
  const pageTurn = usePageTurnExperiment();
  return (
    <>
      <ActionMenuGroup>
        <ActionMenuLabel>Layout</ActionMenuLabel>
        {isPdf ? (
          <ActionMenuRadioGroup
            value={settings.pdfLayout}
            onValueChange={(value) => onUpdateSettings({ pdfLayout: value as PdfLayout })}
          >
            {pdfLayoutOptions.map((option) => (
              <ActionMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
        ) : (
          <ActionMenuRadioGroup
            value={settings.readerLayout}
            onValueChange={(value) => onUpdateSettings({ readerLayout: value as ReaderLayout })}
          >
            {layoutOptions.map((option) => (
              <ActionMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
        )}
      </ActionMenuGroup>

      {!isPdf && <ActionMenuSeparator />}

      {!isPdf && pageTurn && (
        <ActionMenuSub>
          <ActionMenuSubTrigger disabled={settings.readerLayout === "scroll"}>
            Page turn: {pageTurn.animation === "hand" ? "Hand" : "Slide"}
          </ActionMenuSubTrigger>
          <ActionMenuSubContent>
            <ActionMenuRadioGroup
              value={pageTurn.animation}
              onValueChange={(value) => pageTurn.setAnimation(value as "slide" | "hand")}
            >
              <ActionMenuRadioItem value="slide">Slide</ActionMenuRadioItem>
              <ActionMenuRadioItem value="hand">Hand (experimental)</ActionMenuRadioItem>
            </ActionMenuRadioGroup>
          </ActionMenuSubContent>
        </ActionMenuSub>
      )}

      {!isPdf && (
        <ActionMenuSub>
          <ActionMenuSubTrigger>Font: {settings.fontFamily}</ActionMenuSubTrigger>
          <ActionMenuSubContent>
            {fontSections.map((section, index) => (
              <Fragment key={section.label}>
                {index > 0 && <ActionMenuSeparator />}
                <ActionMenuGroup>
                  <ActionMenuLabel>{section.label}</ActionMenuLabel>
                  <ActionMenuRadioGroup
                    value={settings.fontFamily}
                    onValueChange={(value) => onUpdateSettings({ fontFamily: value })}
                  >
                    {section.options.map((option) => (
                      <ActionMenuRadioItem key={option.value} value={option.value}>
                        {option.label}
                      </ActionMenuRadioItem>
                    ))}
                  </ActionMenuRadioGroup>
                </ActionMenuGroup>
              </Fragment>
            ))}
          </ActionMenuSubContent>
        </ActionMenuSub>
      )}

      {!isPdf && <ActionMenuSeparator />}

      {!isPdf && (
        <ActionMenuGroup>
          <ActionMenuLabel>Size &amp; Spacing</ActionMenuLabel>
          <ReaderFormattingStepper
            label="Size"
            action="font size"
            value={`${settings.fontSize}%`}
            onDecrease={() => onUpdateSettings({ fontSize: Math.max(75, settings.fontSize - 5) })}
            onIncrease={() => onUpdateSettings({ fontSize: Math.min(200, settings.fontSize + 5) })}
          />
          <ReaderFormattingStepper
            label="Weight"
            action="font weight"
            value={String(settings.fontWeight)}
            onDecrease={() =>
              onUpdateSettings({
                fontWeight: Math.max(300, settings.fontWeight - 100) as Settings["fontWeight"],
              })
            }
            onIncrease={() =>
              onUpdateSettings({
                fontWeight: Math.min(700, settings.fontWeight + 100) as Settings["fontWeight"],
              })
            }
          />
          <ReaderFormattingStepper
            label="Spacing"
            action="line height"
            value={settings.lineHeight.toFixed(1)}
            onDecrease={() =>
              onUpdateSettings({
                lineHeight: Math.max(1.0, Math.round((settings.lineHeight - 0.1) * 10) / 10),
              })
            }
            onIncrease={() =>
              onUpdateSettings({
                lineHeight: Math.min(2.5, Math.round((settings.lineHeight + 0.1) * 10) / 10),
              })
            }
          />
        </ActionMenuGroup>
      )}

      {!isPdf && (
        <ActionMenuSub>
          <ActionMenuSubTrigger>
            Align:{" "}
            {textAlignOptions.find((opt) => opt.actualValue === settings.textAlign)?.label ||
              "Default"}
          </ActionMenuSubTrigger>
          <ActionMenuSubContent>
            <ActionMenuRadioGroup
              value={settings.textAlign ?? "default"}
              onValueChange={(value) =>
                onUpdateSettings({
                  textAlign: value === "default" ? undefined : (value as TextAlign),
                })
              }
            >
              {textAlignOptions.map((option) => (
                <ActionMenuRadioItem key={option.value} value={option.value}>
                  {option.label}
                </ActionMenuRadioItem>
              ))}
            </ActionMenuRadioGroup>
          </ActionMenuSubContent>
        </ActionMenuSub>
      )}
    </>
  );
}

function ReaderActionItems({
  book,
  onSyncToFurthestPage,
  onDownload,
  onBookmarkPage,
  onCopyPageAsMarkdown,
  onOpenSpeedread,
  isBookmarked,
  bookmarksLoaded = true,
  isAuthenticated,
  onShare,
  onAddPhotos,
  onSyncDevice,
}: ReaderActionsMenuProps & {
  onAddPhotos: () => void;
  onSyncDevice: (id: string) => void;
  isAuthenticated: boolean;
  onShare: () => void;
}) {
  const BookmarkIcon = isBookmarked ? BookmarkCheck : Bookmark;

  return (
    <ActionMenuGroup>
      {onOpenSpeedread && (
        <ActionMenuItem icon={<FastForward className="size-4" />} onClick={onOpenSpeedread}>
          Speedread
        </ActionMenuItem>
      )}
      {onCopyPageAsMarkdown && (
        <ActionMenuItem
          icon={<ClipboardCopyIcon className="size-4" />}
          onClick={onCopyPageAsMarkdown}
        >
          Copy chapter
        </ActionMenuItem>
      )}
      {book && (
        <ActionMenuItem icon={<Camera className="size-4" />} onClick={onAddPhotos}>
          Add photos
        </ActionMenuItem>
      )}
      {isAuthenticated && book && (
        <ActionMenuItem icon={<Share2 className="size-4" />} onClick={onShare}>
          Share
        </ActionMenuItem>
      )}
      {isAuthenticated && book && onSyncToFurthestPage ? (
        <ActionMenuItem
          icon={<RefreshCw className="size-4" />}
          onClick={() => {
            void Promise.resolve(onSyncToFurthestPage()).catch(console.error);
          }}
        >
          Sync to furthest page
        </ActionMenuItem>
      ) : null}
      {book && (
        <ActionMenuItem icon={<Usb className="size-4" />} onClick={() => onSyncDevice(book.id)}>
          Sync to device
        </ActionMenuItem>
      )}
      {onDownload ? (
        <ActionMenuItem
          icon={<Download className="size-4" />}
          onClick={() => {
            void Promise.resolve(onDownload()).catch(console.error);
          }}
        >
          Download
        </ActionMenuItem>
      ) : null}
      {onBookmarkPage ? (
        <ActionMenuItem
          icon={<BookmarkIcon className="size-4" />}
          disabled={!bookmarksLoaded}
          onClick={() => {
            void Promise.resolve(onBookmarkPage()).catch(console.error);
          }}
        >
          {!bookmarksLoaded
            ? "Loading bookmarks…"
            : isBookmarked
              ? "Remove bookmark"
              : "Bookmark page"}
        </ActionMenuItem>
      ) : null}
    </ActionMenuGroup>
  );
}

function useReaderActionState(book?: BookMeta) {
  const { isAuthenticated } = useAuth();
  const [shareOpen, setShareOpen] = useState(false);

  function handleShare() {
    if (!book?.remoteFileUrl) {
      toast.warning("Sign in and sync this book before sharing it.");
      return;
    }
    setShareOpen(true);
  }

  return { isAuthenticated, shareOpen, setShareOpen, handleShare };
}

export function ReaderSettingsMenu(props: ReaderSettingsMenuProps) {
  const navigate = useNavigate();
  const book = props.book;
  const bookId = book?.id;
  const workspace = useOptionalWorkspace();
  const { isAuthenticated, shareOpen, setShareOpen, handleShare } = useReaderActionState(book);
  const registeredChatActions = useReadingChatMenuActions();
  const chatActions = registeredChatActions?.bookId === book?.id ? registeredChatActions : null;
  const { activeTab, mobile, setActiveTab } = useReadingRail();
  const { openTransfer, transferDialog } = useDeviceTransfer();
  const addPhotosRef = useRef<AddPhotosHandle>(null);
  const [printedPagesOpen, setPrintedPagesOpen] = useState(false);
  const hasActions = Boolean(
    props.onDownload ||
    props.onBookmarkPage ||
    props.onCopyPageAsMarkdown ||
    props.onOpenSpeedread ||
    book,
  );

  useEffect(() => {
    if (!workspace || !bookId || !props.onNavigateToToc) return;
    const onNavigateToToc = props.onNavigateToToc;
    workspace.tocNavigationMap.current.set(bookId, onNavigateToToc);
    return () => {
      if (workspace.tocNavigationMap.current.get(bookId) === onNavigateToToc)
        workspace.tocNavigationMap.current.delete(bookId);
    };
  }, [bookId, props.onNavigateToToc, workspace]);

  return (
    <>
      <ActionMenu glass={mobile}>
        <ActionMenuTrigger label="Reader menu" />
        <ActionMenuContent className="w-52">
          <ActionMenuGroup>
            <ActionMenuSub>
              <ActionMenuSubTrigger icon={<Type className="size-4" />}>
                Formatting
              </ActionMenuSubTrigger>
              <ActionMenuSubContent className="w-52">
                <ReaderFormattingMenuItems {...props} />
              </ActionMenuSubContent>
            </ActionMenuSub>
            {hasActions ? (
              <ActionMenuSub>
                <ActionMenuSubTrigger icon={<Zap className="size-4" />}>
                  Actions
                </ActionMenuSubTrigger>
                <ActionMenuSubContent className="w-52">
                  <ReaderActionItems
                    {...props}
                    isAuthenticated={isAuthenticated}
                    onShare={handleShare}
                    onAddPhotos={() => addPhotosRef.current?.choosePhotos()}
                    onSyncDevice={openTransfer}
                  />
                </ActionMenuSubContent>
              </ActionMenuSub>
            ) : null}
            {props.toc && props.toc.length > 0 && props.onNavigateToToc ? (
              <ActionMenuSub>
                <ActionMenuSubTrigger icon={<TableOfContents className="size-4" />}>
                  Table of Contents
                </ActionMenuSubTrigger>
                <ActionMenuSubContent className="max-h-80 w-64 overflow-y-auto p-1.5">
                  {mobile ? (
                    <GlassMenuTree entries={props.toc} onNavigate={props.onNavigateToToc} />
                  ) : (
                    <ul>
                      <TocList entries={props.toc} onNavigate={props.onNavigateToToc} />
                    </ul>
                  )}
                </ActionMenuSubContent>
              </ActionMenuSub>
            ) : null}
            {props.onOpenContactSheet ? (
              <ActionMenuItem
                icon={<LayoutGrid className="size-4" />}
                onClick={() => {
                  if (mobile) setActiveTab("Read");
                  props.onOpenContactSheet?.();
                }}
              >
                Contact sheet
              </ActionMenuItem>
            ) : null}
            {book ? (
              <ActionMenuItem
                icon={<BookOpen className="size-4" />}
                onClick={() => setPrintedPagesOpen(true)}
              >
                Printed pages
              </ActionMenuItem>
            ) : null}
          </ActionMenuGroup>
          <ActionMenuSeparator />
          <ActionMenuGroup>
            {book && book.format !== "pdf" && !props.isPdf ? (
              <ActionMenuItem
                icon={<MessageSquareText data-icon="inline-start" />}
                onClick={() => setActiveTab("Review")}
              >
                Review
              </ActionMenuItem>
            ) : null}
            {book ? (
              <ActionMenuItem
                icon={<Info className="size-4" />}
                onClick={() => setActiveTab("Details")}
              >
                Details
              </ActionMenuItem>
            ) : null}
            {isAuthenticated && book ? (
              <ActionMenuItem icon={<Share2 className="size-4" />} onClick={handleShare}>
                Share
              </ActionMenuItem>
            ) : null}
            <ActionMenuItem
              icon={<Library className="size-4" />}
              onClick={() => navigate("/library")}
            >
              Library
            </ActionMenuItem>
            <ActionMenuItem
              icon={<SettingsIcon className="size-4" />}
              onClick={() => navigate("/settings")}
            >
              Settings
            </ActionMenuItem>
          </ActionMenuGroup>
          {book && activeTab === "Notes" ? (
            <>
              <ActionMenuSeparator />
              <ActionMenuGroup>
                <ActionMenuItem
                  icon={<Download className="size-4" />}
                  onClick={() => {
                    void exportNotebookMarkdown(book.id, book.title).catch(console.error);
                  }}
                >
                  Export as Markdown
                </ActionMenuItem>
              </ActionMenuGroup>
            </>
          ) : null}
          {chatActions ? (
            <>
              <ActionMenuSeparator />
              <ActionMenuGroup>
                <ActionMenuSub>
                  <ActionMenuSubTrigger icon={<History />}>Recent</ActionMenuSubTrigger>
                  <ActionMenuSubContent className="w-64">
                    <ChatRecentSessionsMenu
                      bookId={chatActions.bookId}
                      activeSessionId={chatActions.activeSessionId}
                      onSwitchSession={chatActions.onSwitchSession}
                      onNewSession={chatActions.onNewSession}
                    />
                  </ActionMenuSubContent>
                </ActionMenuSub>
                <ChatBookSelectorMenu {...chatActions.bookSelection} />
                <ActionMenuItem icon={<Plus />} onClick={chatActions.onNewSession}>
                  New chat
                </ActionMenuItem>
              </ActionMenuGroup>
            </>
          ) : null}
        </ActionMenuContent>
      </ActionMenu>
      {transferDialog}
      {book ? <AddPhotos ref={addPhotosRef} bookId={book.id} /> : null}
      {book && printedPagesOpen ? (
        <PrintedPagesDialog bookId={book.id} onClose={() => setPrintedPagesOpen(false)} />
      ) : null}
      <ShareDialog book={book ?? null} open={shareOpen} onOpenChange={setShareOpen} />
    </>
  );
}
