const IDLE_MS = 10 * 60_000;
const SIGNS_OF_LIFE = ["pointerdown", "pointermove", "keydown", "wheel"];

/**
 * Tells when nobody is looking: the tab is hidden, or 10 minutes went by
 * without a touch or a key. A forgotten tab should not cost anything.
 */
export function watchAttention(
  page: Document,
  onChange: (isHere: boolean) => void,
): () => void {
  const events = ["visibilitychange", ...SIGNS_OF_LIFE];
  let wasHere = true;
  let idle: ReturnType<typeof setTimeout> | undefined;

  const report = (isHere: boolean) => {
    if (isHere === wasHere) return;
    wasHere = isHere;
    onChange(isHere);
  };
  const look = () => {
    clearTimeout(idle);
    const isVisible = page.visibilityState === "visible";
    if (isVisible) idle = setTimeout(() => report(false), IDLE_MS);
    report(isVisible);
  };

  for (const event of events) {
    page.addEventListener(event, look, { passive: true });
  }
  look();
  return () => {
    clearTimeout(idle);
    for (const event of events) page.removeEventListener(event, look);
  };
}
