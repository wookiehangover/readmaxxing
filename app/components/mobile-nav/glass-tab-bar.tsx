import type { LucideIcon } from "lucide-react";
import { GlassTab, GlassTabBar } from "@glass-hq/liquid-glass/react";
import { Tabs } from "@base-ui/react/tabs";
import { supportsLiquidGlass } from "~/lib/liquid-glass";

export interface GlassTabItem<Value extends string = string> {
  readonly value: Value;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly id?: string;
  readonly panelId?: string;
}

export const FLOATING_BAR_CLASS_NAME =
  "pointer-events-none absolute inset-x-0 bottom-2 z-30 flex justify-center px-4";

interface FloatingTabBarProps<Value extends string> {
  readonly label: string;
  readonly items: readonly GlassTabItem<Value>[];
  readonly value: Value | null;
  readonly onValueChange: (value: Value) => void;
}

function FlatTabBar<Value extends string>({
  label,
  items,
  value,
  onValueChange,
}: FloatingTabBarProps<Value>) {
  return (
    <Tabs.Root
      value={value}
      onValueChange={(next) => onValueChange(next as Value)}
      className="pointer-events-auto"
    >
      <Tabs.List
        aria-label={label}
        className="flex h-13 rounded-full border bg-background/80 p-1 shadow-lg backdrop-blur-xl"
      >
        {items.map(({ value: itemValue, label: itemLabel, icon: Icon, id, panelId }) => (
          <Tabs.Tab
            key={itemValue}
            value={itemValue}
            title={itemLabel}
            id={id}
            aria-controls={itemValue === value ? panelId : undefined}
            className="flex w-14 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-foreground/10"
          >
            <Icon className="size-5.5" strokeWidth={1.75} />
            <span className="sr-only">{itemLabel}</span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}

export function FloatingTabBar<Value extends string>(props: FloatingTabBarProps<Value>) {
  const { label, items, value, onValueChange } = props;
  if (!supportsLiquidGlass()) return <FlatTabBar {...props} />;
  return (
    <GlassTabBar
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      className="pointer-events-auto [--lg-tab-bar-height:52px] [--lg-tab-icon-size:22px] [--lg-tab-tint:light-dark(black,white)]"
    >
      {items.map(({ value: itemValue, label: itemLabel, icon: Icon, id, panelId }) => (
        <GlassTab
          key={itemValue}
          value={itemValue}
          icon={<Icon strokeWidth={1.75} />}
          label={<span className="sr-only">{itemLabel}</span>}
          title={itemLabel}
          id={id}
          aria-controls={itemValue === value ? panelId : undefined}
          className="w-18 justify-center gap-0 p-0"
        />
      ))}
    </GlassTabBar>
  );
}
