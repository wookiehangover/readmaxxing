import { useState } from "react";
import { Info, LogIn, LogOut } from "lucide-react";
import { Link } from "react-router";
import type { Route } from "./+types/settings";
import { AppNavigation } from "~/components/app-navigation";
import { AppTabBar } from "~/components/mobile-nav/app-tab-bar";
import { AccountSection } from "~/components/settings/account-section";
import { AppearanceSection } from "~/components/settings/appearance-section";
import { BugReportsSection } from "~/components/settings/bug-reports-section";
import { DataSection } from "~/components/settings/data-section";
import { ReadingSection } from "~/components/settings/reading-section";
import { UpdatesSection } from "~/components/settings/updates-section";
import {
  ActionMenu,
  ActionMenuContent,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuTrigger,
} from "~/components/ui/action-menu";
import { useIsMobile } from "~/hooks/use-mobile";
import { useAuth } from "~/lib/context/auth-context";
import { cn } from "~/lib/utils";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Settings — Readmaxxing" }];
}

export async function clientLoader() {
  return {};
}

clientLoader.hydrate = true as const;

export function HydrateFallback() {
  return (
    <div className="flex h-dvh items-center justify-center">
      <p className="text-muted-foreground">Loading settings…</p>
    </div>
  );
}

type SettingsSectionId = "account" | "appearance" | "reading" | "bug-reports" | "updates" | "data";

const sections: { id: SettingsSectionId; label: string }[] = [
  { id: "appearance", label: "Appearance" },
  { id: "account", label: "Account" },
  { id: "reading", label: "Reading" },
  { id: "bug-reports", label: "Bug reports" },
  { id: "updates", label: "Updates" },
  { id: "data", label: "Data" },
];

function renderSection(section: SettingsSectionId) {
  switch (section) {
    case "account":
      return <AccountSection />;
    case "appearance":
      return <AppearanceSection />;
    case "reading":
      return <ReadingSection />;
    case "bug-reports":
      return <BugReportsSection />;
    case "updates":
      return <UpdatesSection />;
    case "data":
      return <DataSection />;
  }
}

export default function SettingsPage() {
  const { isAuthenticated, isLoading: isAuthLoading, logout } = useAuth();
  const isMobile = useIsMobile();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("appearance");
  const activeSectionLabel =
    sections.find((item) => item.id === activeSection)?.label ?? "Settings";

  const actionsMenu = (
    <ActionMenu glass={isMobile}>
      <ActionMenuTrigger label="More settings actions" />
      <ActionMenuContent className="w-36">
        <ActionMenuGroup>
          <ActionMenuItem icon={<Info />} render={<Link to="/about" />}>
            About
          </ActionMenuItem>
          {isMobile && !isAuthLoading && !isAuthenticated ? (
            <ActionMenuItem icon={<LogIn />} render={<Link to="/login" />}>
              Login
            </ActionMenuItem>
          ) : null}
          {!isAuthLoading && isAuthenticated ? (
            <ActionMenuItem icon={<LogOut />} onClick={() => void logout()}>
              Logout
            </ActionMenuItem>
          ) : null}
        </ActionMenuGroup>
      </ActionMenuContent>
    </ActionMenu>
  );

  return (
    <div
      className={cn("app-frame flex h-dvh min-w-0 flex-col bg-background", {
        "[--mobile-nav-clearance:4.25rem]": isMobile,
      })}
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        {isMobile ? (
          <div className="absolute top-2 right-4 z-30">{actionsMenu}</div>
        ) : (
          <header className="flex shrink-0 py-5">
            <div className="min-w-0 flex-1" />
            <AppNavigation>{actionsMenu}</AppNavigation>
          </header>
        )}
        <div data-slot="settings-layout" className="flex min-h-0 flex-1 flex-col md:flex-row">
          <aside
            data-slot="settings-rail"
            className="flex w-full shrink-0 flex-col px-6 pt-5 pb-6 md:w-fit md:pt-0"
          >
            <nav aria-label="Settings sections" className="flex flex-col items-start gap-3">
              {sections.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  aria-pressed={activeSection === item.id}
                  className={cn("text-left text-sm leading-5 transition-colors", {
                    "text-foreground": activeSection === item.id,
                    "text-muted-foreground hover:text-foreground": activeSection !== item.id,
                  })}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </aside>

          <main
            data-slot="settings-main"
            className="min-w-0 flex-1 overflow-y-auto px-4 pb-[calc(2rem+var(--mobile-nav-clearance,0px))] md:px-8"
          >
            <div className="mx-auto flex max-w-3xl flex-col gap-8">
              <h1 className="text-xl font-semibold tracking-tight">{activeSectionLabel}</h1>
              {renderSection(activeSection)}
            </div>
          </main>
        </div>
        {isMobile ? <AppTabBar /> : null}
      </div>
    </div>
  );
}
