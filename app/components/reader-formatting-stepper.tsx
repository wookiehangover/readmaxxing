import { Minus, Plus } from "lucide-react";
import { DropdownMenuItem } from "~/components/ui/dropdown-menu";
import { useIsGlassMenu } from "~/components/ui/action-menu";

export function ReaderFormattingStepper({
  label,
  action,
  value,
  onDecrease,
  onIncrease,
}: {
  label: string;
  action: string;
  value: string;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  if (useIsGlassMenu()) {
    const buttonClassName = "size-9 min-h-0 shrink-0 justify-center p-0";
    return (
      <div className="flex min-h-(--row) items-center pr-1 pl-(--lead)">
        <span className="flex-1 ps-(--indent)">{label}</span>
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          data-lg-row=""
          className={buttonClassName}
          onClick={onDecrease}
          aria-label={`Decrease ${action}`}
        >
          <Minus className="size-4" />
        </button>
        <span className="w-12 text-center tabular-nums">{value}</span>
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          data-lg-row=""
          className={buttonClassName}
          onClick={onIncrease}
          aria-label={`Increase ${action}`}
        >
          <Plus className="size-4" />
        </button>
      </div>
    );
  }
  return (
    <DropdownMenuItem closeOnClick={false} className="flex items-center justify-between">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onDecrease}
          className="inline-flex size-6 items-center justify-center rounded hover:bg-accent"
          aria-label={`Decrease ${action}`}
        >
          <Minus className="size-3" />
        </button>
        <span className="w-10 text-center text-sm tabular-nums">{value}</span>
        <button
          type="button"
          onClick={onIncrease}
          className="inline-flex size-6 items-center justify-center rounded hover:bg-accent"
          aria-label={`Increase ${action}`}
        >
          <Plus className="size-3" />
        </button>
      </div>
    </DropdownMenuItem>
  );
}
