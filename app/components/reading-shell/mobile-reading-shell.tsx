import type { ReactNode } from "react";
import { Tabs } from "@base-ui/react/tabs";
import {
  BookOpen,
  Info,
  ListTree,
  MessageCircle,
  MessageSquareText,
  NotebookPen,
  type LucideIcon,
} from "lucide-react";
import { FLOATING_BAR_CLASS_NAME, FloatingTabBar } from "~/components/mobile-nav/glass-tab-bar";
import { READING_RAIL_MENU_ID } from "~/components/reading-shell/reading-rail-menu-portal";
import type { ReadingRailTab } from "~/lib/themis/reading-rail/reading-rail-types";

const TAB_ICONS: Record<ReadingRailTab, LucideIcon> = {
  Read: BookOpen,
  Notes: NotebookPen,
  Discuss: MessageCircle,
  Outline: ListTree,
  Review: MessageSquareText,
  Details: Info,
};

export function getMobilePanelProps(mobile: boolean, tab: ReadingRailTab) {
  return mobile
    ? { id: `mobile-reading-panel-${tab}`, "aria-labelledby": `mobile-reading-tab-${tab}` }
    : {};
}

export function MobileReadingShell({
  title,
  activeTab,
  tabs,
  onTabChange,
  bookSurface,
  children,
}: {
  readonly title?: string;
  readonly activeTab: ReadingRailTab;
  readonly tabs: readonly ReadingRailTab[];
  readonly onTabChange: (tab: ReadingRailTab) => void;
  readonly bookSurface?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Tabs.Root
      className="relative flex h-full min-h-0 flex-col bg-background [--mobile-nav-clearance:4.25rem]"
      value={activeTab}
      onValueChange={(value) => onTabChange(value as ReadingRailTab)}
      data-testid="mobile-reading-tabs"
    >
      <div className="flex h-15 shrink-0 items-center gap-4 pr-4 pl-6">
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{title}</p>
        <div id={READING_RAIL_MENU_ID} className="flex shrink-0 items-center" />
      </div>
      <Tabs.Panel
        value="Read"
        keepMounted
        aria-label="Book surface"
        {...getMobilePanelProps(true, "Read")}
        className="min-h-0 flex-1 overflow-hidden pb-(--mobile-nav-clearance) outline-none"
      >
        {bookSurface}
      </Tabs.Panel>
      {children}
      <div className={FLOATING_BAR_CLASS_NAME}>
        <FloatingTabBar
          label="Reading sections"
          items={tabs.map((tab) => ({
            value: tab,
            label: tab,
            icon: TAB_ICONS[tab],
            id: `mobile-reading-tab-${tab}`,
            panelId: `mobile-reading-panel-${tab}`,
          }))}
          value={tabs.includes(activeTab) ? activeTab : null}
          onValueChange={onTabChange}
        />
      </div>
    </Tabs.Root>
  );
}
