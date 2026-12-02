// Route announcements must not interrupt someone who has already begun typing
// while a slow device was waiting to run the animation frame.
export function scheduleHeadingFocus(heading: () => HTMLElement | null) {
  const previous = document.activeElement;
  const frame = requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && (active.matches('input, textarea, select') || active.isContentEditable)) return;
    if (active !== previous && active !== document.body) return;
    heading()?.focus();
  });
  return () => cancelAnimationFrame(frame);
}
