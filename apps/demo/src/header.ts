/** Header behavior for the vanilla demo: the Editions menu (button + list). Search is a placeholder button. */
export function initHeader(): () => void {
  const btn = document.getElementById("editions-btn") as HTMLButtonElement | null;
  const list = document.getElementById("editions-list") as HTMLElement | null;
  if (!btn || !list) return () => {};

  const set = (open: boolean) => {
    list.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  const onBtn = () => set(!!list.hidden);
  const onDoc = (e: Event) => {
    if (!list.hidden && !(e.target as Element).closest(".site-menu")) set(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !list.hidden) {
      set(false);
      btn.focus();
    }
  };
  const onList = (e: Event) => {
    if ((e.target as Element).closest("a")) set(false);
  };
  btn.addEventListener("click", onBtn);
  list.addEventListener("click", onList);
  document.addEventListener("click", onDoc);
  document.addEventListener("keydown", onKey);
  return () => {
    btn.removeEventListener("click", onBtn);
    list.removeEventListener("click", onList);
    document.removeEventListener("click", onDoc);
    document.removeEventListener("keydown", onKey);
  };
}
