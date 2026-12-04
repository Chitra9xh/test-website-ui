export type FrameFn = (now: number, dt: number) => void;

export interface Loop {
  add(cb: FrameFn): () => void;
  /** Pause the loop while this element is offscreen (needs IntersectionObserver; otherwise ignored). */
  observe(el: Element): void;
  start(): void;
  destroy(): void;
}

const MAX_DT = 100;

/** One shared requestAnimationFrame loop. Pauses when the document is hidden or the observed element is offscreen. */
export function createLoop(): Loop {
  const cbs = new Set<FrameFn>();
  let raf = 0;
  let last = 0;
  let wanted = false;
  let onscreen = true;
  let io: IntersectionObserver | null = null;

  const shouldRun = () => wanted && onscreen && !document.hidden;

  const tick = (now: number) => {
    raf = 0;
    if (!shouldRun()) return;
    const dt = last ? Math.min(now - last, MAX_DT) : 16;
    last = now;
    cbs.forEach((cb) => cb(now, dt));
    if (shouldRun() && !raf) raf = requestAnimationFrame(tick);
  };

  const sync = () => {
    if (shouldRun()) {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const onVisibility = () => sync();
  document.addEventListener("visibilitychange", onVisibility);

  return {
    add(cb) {
      cbs.add(cb);
      return () => cbs.delete(cb);
    },
    observe(el) {
      if (typeof IntersectionObserver === "undefined") return;
      io?.disconnect();
      io = new IntersectionObserver((entries) => {
        const e = entries[entries.length - 1];
        if (!e) return;
        onscreen = e.isIntersecting;
        sync();
      });
      io.observe(el);
    },
    start() {
      wanted = true;
      sync();
    },
    destroy() {
      wanted = false;
      sync();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      cbs.clear();
    },
  };
}
