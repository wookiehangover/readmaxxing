import { Globe, LibraryBig, Settings } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import {
  FLOATING_BAR_CLASS_NAME,
  FloatingTabBar,
  type GlassTabItem,
} from "~/components/mobile-nav/glass-tab-bar";

const APP_TABS = [
  { value: "/library", label: "Library", icon: LibraryBig },
  { value: "/standard-ebooks", label: "Free ebooks", icon: Globe },
  { value: "/settings", label: "Settings", icon: Settings },
] as const satisfies readonly GlassTabItem[];

export function AppTabBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const active = APP_TABS.find((tab) => tab.value === pathname)?.value ?? null;

  return (
    <nav
      aria-label="Library navigation"
      data-slot="library-mobile-navigation"
      className={FLOATING_BAR_CLASS_NAME}
    >
      <FloatingTabBar
        label="Library sections"
        items={APP_TABS}
        value={active}
        onValueChange={(path) => void navigate(path)}
      />
    </nav>
  );
}
