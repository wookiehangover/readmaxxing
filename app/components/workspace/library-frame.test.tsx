import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookMeta } from "~/lib/stores/book-store";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  isMobile: false,
  books: [] as BookMeta[],
  lastOpenedMap: new Map<string, number>(),
  auth: {
    isAuthenticated: false as boolean,
  },
}));

vi.mock("~/lib/themis/provider", () => ({
  useAppStore: () => ({
    dispatch: mocks.dispatch,
    booksSelectors: { selectAllBooks: { useValue: () => mocks.books } },
    workspaceRestoreSelectors: {
      selectLastOpenedMap: { useValue: () => mocks.lastOpenedMap },
    },
  }),
}));

vi.mock("~/hooks/use-mobile", () => ({ useIsMobile: () => mocks.isMobile }));

vi.mock("~/lib/context/auth-context", () => ({
  useAuth: () => mocks.auth,
}));

vi.mock("~/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuGroup: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuItem: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
  DropdownMenuLabel: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuTrigger: ({
    children,
    render,
    ...props
  }: React.ComponentProps<"button"> & {
    render?: React.ReactElement<React.ComponentProps<"button">>;
  }) =>
    render ? (
      React.cloneElement(render, props, children)
    ) : (
      <button type="button" {...props}>
        {children}
      </button>
    ),
}));

vi.mock("~/components/bug-report-dialog", () => ({
  BugReportDialog: ({ open }: { open?: boolean }) => (
    <div data-testid="bug-report-state" data-open={open} />
  ),
}));

import { KoreaderBookAction } from "./koreader-transfer";
import { LibraryFrame, LibraryHeaderControls } from "~/components/workspace/library-frame";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}</div>;
}

function renderFrame(pathname: string, children: React.ReactNode = <div>Browse body</div>) {
  const container = document.body.appendChild(document.createElement("div"));
  const fileInputRef = createRef<HTMLInputElement>();
  root = createRoot(container);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[pathname]}>
        <LibraryFrame fileInputRef={fileInputRef} onFileInput={vi.fn()}>
          {children}
        </LibraryFrame>
      </MemoryRouter>,
    );
  });
  return { container, fileInputRef };
}

beforeEach(() => {
  window.sessionStorage.clear();
  mocks.books = [];
  mocks.lastOpenedMap = new Map();
  mocks.auth.isAuthenticated = false;
  mocks.isMobile = false;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  mocks.dispatch.mockReset();
});

describe("LibraryFrame", () => {
  it.each([
    [null, "384px"],
    ["512", "384px"],
  ])("uses the default rail width with stored width %s", (storedWidth, expectedWidth) => {
    if (storedWidth) window.sessionStorage.setItem("reading-rail-width", storedWidth);
    const { container } = renderFrame("/library");
    const nav = container.querySelector<HTMLElement>('nav[aria-label="Library navigation"]')!;
    const headerNavigation = container.querySelector<HTMLElement>(
      '[data-slot="library-header-navigation"]',
    )!;
    const links = Array.from(
      nav.firstElementChild?.querySelectorAll('a:not([href="/login"])') ?? [],
    );
    const linkGroup = nav.firstElementChild!;

    expect(nav.style.width).toBe(expectedWidth);
    expect(headerNavigation.className).toContain("hidden");
    expect(headerNavigation.className).toContain("md:block");
    expect(nav.className).toContain("px-6");
    expect(headerNavigation.parentElement?.className).toContain("py-5");
    expect(linkGroup.className).toContain("flex-1");
    expect(linkGroup.contains(links[links.length - 1]!)).toBe(true);
    expect(linkGroup.contains(nav.querySelector('button[title="More library actions"]'))).toBe(
      false,
    );
  });

  it("renders page controls to the left of the rail-width navigation", () => {
    const { container } = renderFrame(
      "/library",
      <LibraryHeaderControls>
        <div data-testid="page-controls">Controls</div>
      </LibraryHeaderControls>,
    );
    const header = container.querySelector("header")!;
    const controls = container.querySelector('[data-testid="page-controls"]')!;
    const slot = container.querySelector('[data-slot="library-header-controls"]')!;
    const nav = container.querySelector('nav[aria-label="Library navigation"]')!;
    const headerNavigation = container.querySelector('[data-slot="library-header-navigation"]')!;

    expect(slot.contains(controls)).toBe(true);
    expect(header.children[0]).toBe(slot);
    expect(header.children[1]).toBe(headerNavigation);
    expect(headerNavigation.contains(nav)).toBe(true);
  });

  it.each([
    ["/library", "/library"],
    ["/standard-ebooks", "/standard-ebooks"],
  ])("renders the slim shared navigation on %s", (pathname, activeHref) => {
    const { container } = renderFrame(pathname);
    const nav = container.querySelector('nav[aria-label="Library navigation"]')!;
    const links = Array.from(
      nav.firstElementChild?.querySelectorAll('a:not([href="/login"])') ?? [],
    );
    const loginLink = nav.querySelector<HTMLAnchorElement>('a[href="/login"]');

    expect(links.map((link) => link.textContent)).toEqual(["Library", "Free ebooks", "Settings"]);
    expect(loginLink?.dataset.slot).toBe("button");
    expect(loginLink?.className).toContain("border-border");
    expect(nav.firstElementChild?.lastElementChild).toBe(loginLink);
    const activeLink = nav.querySelector<HTMLAnchorElement>(`a[href="${activeHref}"]`)!;
    expect(activeLink.getAttribute("aria-current")).toBe("page");
    expect(activeLink.className).toContain("after:w-[15px]");
    expect(activeLink.className).toContain("text-foreground");
    expect(activeLink.className).not.toContain("text-muted-foreground");
    expect(
      links
        .filter((link) => link !== activeLink)
        .every((link) => !link.className.includes("after:w-[15px]")),
    ).toBe(true);
    expect(
      links
        .filter((link) => link !== activeLink)
        .every(
          (link) =>
            link.className.includes("text-muted-foreground") &&
            link.className.includes("hover:text-foreground"),
        ),
    ).toBe(true);
    const overflow = container.querySelector<HTMLButtonElement>(
      '[data-slot="library-header-navigation"] button[title="More library actions"]',
    );
    expect(overflow?.dataset.slot).toBe("button");
    expect(overflow?.className).toContain("size-8");
    expect(overflow?.className).toContain("hover:bg-muted");
    expect(overflow?.querySelector("svg")).not.toBeNull();
    expect(nav.textContent).not.toContain("…");
    expect(container.textContent).toContain("Browse body");
    expect(container.querySelector("aside")).toBeNull();
    expect(container.querySelector('[aria-label="Open sidebar"]')).toBeNull();
  });

  it("moves mobile navigation to tabs and keeps actions in the header", () => {
    mocks.isMobile = true;
    const { container } = renderFrame("/standard-ebooks", <LocationProbe />);
    const mobileNav = container.querySelector('[data-slot="library-mobile-navigation"]')!;
    const tabs = Array.from(mobileNav.querySelectorAll<HTMLElement>('[role="tab"]'));

    expect(tabs.map((tab) => tab.textContent)).toEqual(["Library", "Free ebooks", "Settings"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(container.querySelector('[data-slot="library-header-navigation"]')).toBeNull();
    const overflow = container.querySelectorAll('button[title="More library actions"]');
    expect(overflow).toHaveLength(1);
    expect(overflow[0]?.closest("header")).not.toBeNull();

    act(() => tabs[0]?.click());
    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe("/library");
  });

  it("hides Login when authenticated", () => {
    mocks.auth.isAuthenticated = true;
    const { container } = renderFrame("/library");
    const nav = container.querySelector('nav[aria-label="Library navigation"]')!;

    expect(nav.querySelector('a[href="/login"]')).toBeNull();
  });

  it.each([false, true])(
    "offers upload and bug report without an empty Recent section when mobile is %s",
    (isMobile) => {
      mocks.isMobile = isMobile;
      const inputClick = vi.spyOn(HTMLInputElement.prototype, "click");
      const { container } = renderFrame("/library");
      const actions = Array.from(container.querySelectorAll("header button")).filter(
        (button): button is HTMLButtonElement =>
          ["Upload book", "Bug report"].includes(button.textContent ?? ""),
      );

      expect(actions.map((button) => button.textContent)).toEqual(["Upload book", "Bug report"]);
      expect(actions[0]?.querySelector("svg.lucide-upload")).not.toBeNull();
      expect(actions[1]?.querySelector("svg.lucide-bug")).not.toBeNull();
      expect(container.textContent).not.toContain("Recent");
      expect(container.querySelector("hr")).toBeNull();
      act(() => actions[0]?.click());
      expect(inputClick).toHaveBeenCalledOnce();
      act(() => actions[1]?.click());
      expect(
        container.querySelector('[data-testid="bug-report-state"]')?.getAttribute("data-open"),
      ).toBe("true");
    },
  );

  it("lists the five most recently opened books and navigates to the selected book", () => {
    mocks.books = Array.from({ length: 7 }, (_, index) => ({
      id: `book-${index + 1}`,
      title: `Book ${index + 1}`,
      author: `Author ${index + 1}`,
      coverImage: null,
      format: "epub" as const,
    }));
    mocks.lastOpenedMap = new Map([
      ["book-1", 100],
      ["book-2", 600],
      ["book-3", 300],
      ["book-4", 500],
      ["book-5", 200],
      ["book-6", 400],
    ]);
    const { container } = renderFrame("/library", <LocationProbe />);
    const headerNavigation = container.querySelector<HTMLElement>(
      '[data-slot="library-header-navigation"]',
    )!;
    const recentLabel = Array.from(headerNavigation.querySelectorAll("span")).find(
      (span) => span.textContent === "Recent",
    );
    const recentGroup = recentLabel?.parentElement;
    const recentItems = Array.from(recentGroup?.querySelectorAll("button") ?? []);

    expect(headerNavigation.querySelectorAll("hr")).toHaveLength(1);
    expect(recentItems.map((button) => button.textContent)).toEqual([
      "Book 2",
      "Book 4",
      "Book 6",
      "Book 3",
      "Book 5",
    ]);
    expect(recentItems[0]?.querySelector("span")?.className).toContain("truncate");

    act(() => recentItems[2]?.click());
    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe("/books/book-6");
  });
});

describe("Sync to device", () => {
  it.each([true, false])(
    "initializes the selection from the entry point (single book %s)",
    async (single) => {
      const folder = { name: "documents" };
      const picker = vi.fn().mockResolvedValue(folder);
      vi.stubGlobal("showDirectoryPicker", picker);
      mocks.books = ["first", "second"].map((id) => ({
        id,
        title: id,
        author: "Author",
        format: "epub",
        coverImage: null,
      }));
      const { container } = renderFrame("/library", <KoreaderBookAction bookId="second" />);
      const triggers = Array.from(container.querySelectorAll("button")).filter(
        (el) => el.textContent === "Sync to device",
      );
      const button = (text: string) =>
        Array.from(document.querySelectorAll("button")).find((el) => el.textContent === text)!;
      await act(async () => triggers[single ? 1 : 0]!.click());
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("second");
      expect(dialog.textContent?.includes("first")).toBe(!single);
      expect(dialog.querySelectorAll('input[type="checkbox"]')).toHaveLength(single ? 0 : 2);
      expect(Boolean(dialog.querySelector('input[type="search"]'))).toBe(!single);
      if (single) {
        expect(dialog.textContent).not.toContain("Select entire library");
        expect(dialog.textContent).not.toContain("selected");
      } else {
        expect(dialog.textContent).toContain("2 of 2 selected");
      }
      expect(document.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
        "Sync to device",
      );
      expect(document.querySelector('[data-slot="dialog-description"]')).toBeNull();
      const syncLabel = single ? "Sync 1 book" : "Sync 2 books";
      expect(button(syncLabel).disabled).toBe(true);
      await act(async () => button("Choose folder").click());
      expect(picker).toHaveBeenCalledWith({ id: "koreader", mode: "readwrite" });
      expect(mocks.dispatch).not.toHaveBeenCalled();
      await act(async () => button(syncLabel).click());
      const request = mocks.dispatch.mock.calls[0]![0].payload[0];
      expect(request.books).toEqual(single ? [mocks.books[1]] : mocks.books);
      expect(request.folder).toBe(folder);
      await act(async () =>
        request.report({ copied: request.books.length, skipped: 0, failures: [], current: null }),
      );
      expect(document.body.textContent).toContain("Transfer complete");
    },
  );
});
