export interface Scroll {
  /** Re-measure on the next update (resize / load). Never reads layout itself. */
  markDirty(): void;
  /** Call once per frame from the shared loop: reads scrollY once, lerps, returns smoothed progress 0..1. */
  update(dtMs: number): number;
  /** Jump smoothed progress to the current target. */
  snap(): number;
  /** Window scrollY that puts the belt at progress p. */
  scrollYFor(p: number): number;
  destroy(): void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Native scroll only. The spacer inside `root` provides the scroll height;
 * progress = scroll position mapped to 0..1, eased with a frame-rate independent lerp.
 */
export function createScroll(root: HTMLElement, stage: HTMLElement, tauMs = 90): Scroll {
  let top = 0;
  let range = 1;
  let dirty = true;
  let progress = 0;
  let target = 0;

  const measure = () => {
    dirty = false;
    top = root.getBoundingClientRect().top + window.scrollY;
    range = Math.max(1, root.offsetHeight - stage.clientHeight);
  };
  const markDirty = () => {
    dirty = true;
  };

  window.addEventListener("resize", markDirty);
  window.addEventListener("load", markDirty);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(markDirty) : null;
  ro?.observe(root);

  const read = () => {
    if (dirty) measure();
    target = clamp01((window.scrollY - top) / range);
  };

  return {
    markDirty,
    update(dtMs) {
      read();
      const diff = target - progress;
      if (Math.abs(diff) < 1e-4) progress = target;
      else progress += diff * (1 - Math.exp(-dtMs / tauMs));
      return progress;
    },
    snap() {
      read();
      progress = target;
      return progress;
    },
    scrollYFor(p) {
      if (dirty) measure();
      return top + clamp01(p) * range;
    },
    destroy() {
      window.removeEventListener("resize", markDirty);
      window.removeEventListener("load", markDirty);
      ro?.disconnect();
    },
  };
}
