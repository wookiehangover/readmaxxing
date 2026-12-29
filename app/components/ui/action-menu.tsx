import { createContext, Fragment, useContext, type ReactElement, type ReactNode } from "react";
import {
  GlassMenu,
  GlassMenuHeading,
  GlassMenuItem,
  GlassMenuPopup,
  GlassMenuSeparator,
  GlassMenuSubmenu,
  GlassMenuSubmenuPopup,
  GlassMenuSubmenuTrigger,
  GlassMenuTrigger,
} from "@glass-hq/liquid-glass/react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { attachGlassMenuScroll } from "~/lib/glass-menu-scroll";
import { supportsLiquidGlass } from "~/lib/liquid-glass";
import { cn } from "~/lib/utils";

const GLASS_POPUP_CLASS_NAME = "max-h-[min(36rem,calc(100dvh-4rem))]";

const GlassContext = createContext(false);
const RadioContext = createContext<{ value: string; onValueChange: (value: string) => void }>({
  value: "",
  onValueChange: () => {},
});

export function useIsGlassMenu() {
  return useContext(GlassContext);
}

export function ActionMenu({
  glass = false,
  children,
}: {
  readonly glass?: boolean;
  readonly children: ReactNode;
}) {
  const rendersGlass = glass && supportsLiquidGlass();
  return (
    <GlassContext.Provider value={rendersGlass}>
      {rendersGlass ? <GlassMenu>{children}</GlassMenu> : <DropdownMenu>{children}</DropdownMenu>}
    </GlassContext.Provider>
  );
}

export function ActionMenuTrigger({ label }: { readonly label: string }) {
  if (useIsGlassMenu()) {
    return (
      <GlassMenuTrigger title={label} className="size-11 p-0">
        <MoreHorizontal className="size-5" />
        <span className="sr-only">{label}</span>
      </GlassMenuTrigger>
    );
  }
  return (
    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" title={label} />}>
      <MoreHorizontal className="size-4" />
      <span className="sr-only">{label}</span>
    </DropdownMenuTrigger>
  );
}

interface ContentProps {
  readonly className?: string;
  readonly children: ReactNode;
}

export function ActionMenuContent({ className, children }: ContentProps) {
  if (useIsGlassMenu()) {
    return (
      <GlassMenuPopup
        ref={attachGlassMenuScroll}
        align="end"
        className={cn(GLASS_POPUP_CLASS_NAME, "[--lg-menu-font:15px] [--lg-menu-width:16rem]")}
      >
        {children}
      </GlassMenuPopup>
    );
  }
  return (
    <DropdownMenuContent align="end" className={cn("text-xs", className)}>
      {children}
    </DropdownMenuContent>
  );
}

export function ActionMenuGroup({ children }: { readonly children: ReactNode }) {
  return useIsGlassMenu() ? (
    <div role="group">{children}</div>
  ) : (
    <DropdownMenuGroup>{children}</DropdownMenuGroup>
  );
}

export function ActionMenuLabel({ children }: { readonly children: ReactNode }) {
  return useIsGlassMenu() ? (
    <GlassMenuHeading>{children}</GlassMenuHeading>
  ) : (
    <DropdownMenuLabel>{children}</DropdownMenuLabel>
  );
}

export function ActionMenuSeparator() {
  return useIsGlassMenu() ? <GlassMenuSeparator /> : <DropdownMenuSeparator />;
}

interface ItemProps {
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly render?: ReactElement;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}

export function ActionMenuItem({ icon, disabled, render, onClick, children }: ItemProps) {
  if (useIsGlassMenu()) {
    return (
      <GlassMenuItem icon={icon} disabled={disabled} render={render} onSelect={onClick}>
        {children}
      </GlassMenuItem>
    );
  }
  return (
    <DropdownMenuItem disabled={disabled} render={render} onClick={onClick}>
      {icon}
      {children}
    </DropdownMenuItem>
  );
}

export function ActionMenuRadioGroup({
  value,
  onValueChange,
  children,
}: {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly children: ReactNode;
}) {
  if (useIsGlassMenu()) {
    return (
      <RadioContext.Provider value={{ value, onValueChange }}>
        <div role="group">{children}</div>
      </RadioContext.Provider>
    );
  }
  return (
    <DropdownMenuRadioGroup value={value} onValueChange={(next) => onValueChange(next as string)}>
      {children}
    </DropdownMenuRadioGroup>
  );
}

export function ActionMenuRadioItem({
  value,
  children,
}: {
  readonly value: string;
  readonly children: ReactNode;
}) {
  const group = useContext(RadioContext);
  if (useIsGlassMenu()) {
    return (
      <GlassMenuItem
        role="menuitemradio"
        checked={group.value === value}
        closeOnSelect={false}
        onSelect={() => group.onValueChange(value)}
      >
        {children}
      </GlassMenuItem>
    );
  }
  return <DropdownMenuRadioItem value={value}>{children}</DropdownMenuRadioItem>;
}

export function ActionMenuSub({ children }: { readonly children: ReactNode }) {
  return useIsGlassMenu() ? (
    <GlassMenuSubmenu>{children}</GlassMenuSubmenu>
  ) : (
    <DropdownMenuSub>{children}</DropdownMenuSub>
  );
}

export function ActionMenuSubTrigger({
  icon,
  disabled,
  children,
}: Pick<ItemProps, "icon" | "disabled" | "children">) {
  if (useIsGlassMenu()) {
    return (
      <GlassMenuSubmenuTrigger icon={icon} disabled={disabled}>
        {children}
      </GlassMenuSubmenuTrigger>
    );
  }
  return (
    <DropdownMenuSubTrigger disabled={disabled}>
      {icon}
      {children}
    </DropdownMenuSubTrigger>
  );
}

export function ActionMenuSubContent({ className, children }: ContentProps) {
  if (useIsGlassMenu()) {
    return (
      <GlassMenuSubmenuPopup ref={attachGlassMenuScroll} className={GLASS_POPUP_CLASS_NAME}>
        {children}
      </GlassMenuSubmenuPopup>
    );
  }
  return (
    <DropdownMenuSubContent className={cn("text-xs", className)}>{children}</DropdownMenuSubContent>
  );
}

interface TreeEntry {
  readonly label: string;
  readonly href: string;
  readonly subitems?: readonly TreeEntry[];
}

export function GlassMenuTree({
  entries,
  onNavigate,
  depth = 0,
}: {
  readonly entries: readonly TreeEntry[];
  readonly onNavigate: (href: string) => void;
  readonly depth?: number;
}) {
  return entries.map((entry) => (
    <Fragment key={entry.href}>
      <GlassMenuItem onSelect={() => onNavigate(entry.href)}>
        <span className="block truncate" style={{ paddingInlineStart: `${depth * 12}px` }}>
          {entry.label}
        </span>
      </GlassMenuItem>
      {entry.subitems ? (
        <GlassMenuTree entries={entry.subitems} onNavigate={onNavigate} depth={depth + 1} />
      ) : null}
    </Fragment>
  ));
}
