export function attachGlassMenuScroll(popup: HTMLElement | null) {
  const list = popup?.querySelector<HTMLElement>(":scope > [data-lg-menu-list]");
  if (!popup || !list) return;

  const overflow = () => list.scrollHeight - list.clientHeight;

  const leaveTouchToBrowser = (event: PointerEvent) => {
    const popups = document.querySelectorAll("[data-lg-menu-popup]:not([data-lg-closing])");
    const isFront = popups[popups.length - 1] === popup;
    if (isFront && event.pointerType !== "mouse" && overflow() > 0) event.stopPropagation();
  };

  const markEdges = () => {
    const above = list.scrollTop > 1;
    const below = overflow() - list.scrollTop > 1;
    list.dataset.more = above && below ? "both" : above ? "above" : below ? "below" : "none";
  };

  const resize = new ResizeObserver(markEdges);
  resize.observe(list);
  popup.addEventListener("pointerdown", leaveTouchToBrowser);
  list.addEventListener("scroll", markEdges, { passive: true });
  markEdges();

  return () => {
    resize.disconnect();
    popup.removeEventListener("pointerdown", leaveTouchToBrowser);
    list.removeEventListener("scroll", markEdges);
  };
}
