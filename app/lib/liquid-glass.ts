let supported: boolean | undefined;

export function supportsLiquidGlass(): boolean {
  if (typeof window === "undefined") return false;
  supported ??=
    typeof OffscreenCanvas !== "undefined" &&
    "showPopover" in HTMLElement.prototype &&
    CSS.supports("color", "light-dark(black, white)") &&
    new OffscreenCanvas(1, 1).getContext("webgl2") !== null;
  return supported;
}
