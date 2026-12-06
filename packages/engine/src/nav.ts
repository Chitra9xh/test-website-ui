import type { BeltContext, BeltHandle, BeltLayer } from "./index";
import type { BeltLayout } from "./sections";

const NS = "http://www.w3.org/2000/svg";

/** Rail geometry in CSS px. Fixed, so the dot position is computed and never measured. */
export const NAV_ITEM_H = 44;
export const NAV_RAIL_X = 16;
/** Item width on desktop: the label is left-aligned and the pip and the active dot share one column at the right end. */
export const NAV_ITEM_W = 168;
/** Item width on narrow screens, where the labels are visually hidden and only the dot column is left. */
export const NAV_ITEM_W_NARROW = 28;
/** Distance of the dot column's center from the item's right edge. */
export const NAV_DOT_INSET = 14;
const DOT_SIZE = 12;
const PIP_SIZE = 6;
/** Room kept on the left of the label, and on the right for the dot column (inset + half the dot + a gap). */
const PAD_LEFT = 12;
const PAD_RIGHT = NAV_DOT_INSET + DOT_SIZE / 2 + 8;

/** X of the dot column's center, from the rail geometry alone. */
export function navDotX(narrow: boolean): number {
  return NAV_RAIL_X + (narrow ? NAV_ITEM_W_NARROW : NAV_ITEM_W) - NAV_DOT_INSET;
}
/** The desktop dot column. */
export const NAV_DOT_X = navDotX(false);

export interface NavOptions {
  /** Accessible name of the <nav>. Default "Sections". */
  label?: string;
  /** Media query for the narrow layout: items shrink to the dot column, so the labels must be hidden visually. Default "(max-width: 600px)". */
  narrowQuery?: string;
}

export interface NavLayer extends BeltLayer {
  /** Wire clicks to the belt. Returns a function that removes every listener it added. */
  attach(belt: BeltHandle, root: HTMLElement): () => void;
}

/** Item id (section title or panel) -> index of its section. */
export function sectionIndexById(layout: BeltLayout): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of layout.entries) map.set(e.id, e.sectionIndex);
  return map;
}

/** Y of section `index`'s row center when the rail of `count` rows is centered in a stage of height H. */
export function navDotY(H: number, count: number, index: number): number {
  return (H - count * NAV_ITEM_H) / 2 + (index + 0.5) * NAV_ITEM_H;
}

export interface Spring {
  x: number;
  v: number;
}

/** One underdamped spring step (semi-implicit Euler). dt is clamped to 50 ms so a slow frame cannot blow it up. */
export function stepSpring(s: Spring, target: number, dtMs: number, stiffness = 180, damping = 14): void {
  const dt = Math.min(Math.max(dtMs, 0), 50) / 1000;
  s.v += (stiffness * (target - s.x) - damping * s.v) * dt;
  s.x += s.v * dt;
  if (Math.abs(target - s.x) < 0.05 && Math.abs(s.v) < 0.05) {
    s.x = target;
    s.v = 0;
  }
}

/** Cubic curve that leaves (x0, y0) horizontally and arrives at (x1, y1) horizontally. */
export function connectorPath(x0: number, y0: number, x1: number, y1: number): string {
  const mx = x0 + (x1 - x0) * 0.6;
  const f = (n: number) => n.toFixed(1);
  return `M${f(x0)} ${f(y0)}C${f(mx)} ${f(y0)} ${f(mx)} ${f(y1)} ${f(x1)} ${f(y1)}`;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

/**
 * Left nav rail: a real <nav> with one button per section, an active dot, and one SVG curve per
 * frame from the dot to the active item's anchor. State comes only from frame.activeId, so the nav
 * and the belt cannot drift apart. The dot and the curve end are springs, so they feel elastic.
 * Nothing is measured: the rows have a fixed height and the anchors come from the projection.
 */
export function createNav(layout: BeltLayout, opts: NavOptions = {}): NavLayer {
  const sections = layout.sections;
  const count = sections.length;
  const sectionOf = sectionIndexById(layout);

  const wrap = document.createElement("div");
  wrap.className = "belt-nav-layer";
  wrap.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none";

  const svg = svgEl("svg", { class: "belt-nav-connector", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";
  const curve = svgEl("g", { visibility: "hidden" });
  const path = svgEl("path", { fill: "none", "stroke-width": "1.5", "stroke-linecap": "round", opacity: "0.8" });
  const tip = svgEl("circle", { r: "3" });
  curve.append(path, tip);
  svg.append(curve);

  const nav = document.createElement("nav");
  nav.className = "belt-nav";
  nav.setAttribute("aria-label", opts.label ?? "Sections");
  nav.style.cssText = `position:absolute;left:${NAV_RAIL_X}px;top:0;height:100%;display:flex;flex-direction:column;justify-content:center;pointer-events:none`;
  const list = document.createElement("ul");
  list.setAttribute("role", "list");
  list.style.cssText = "margin:0;padding:0;list-style:none";
  const buttons = sections.map((s) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "belt-nav-item";
    b.dataset.section = s.id;
    // Width and padding are set by applyNarrow below (desktop or narrow); the rest is fixed.
    b.style.cssText = `position:relative;display:flex;align-items:center;justify-content:flex-start;box-sizing:border-box;height:${NAV_ITEM_H}px;margin:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;pointer-events:auto`;
    const pip = document.createElement("span");
    pip.setAttribute("aria-hidden", "true");
    pip.style.cssText = `position:absolute;right:${NAV_DOT_INSET - PIP_SIZE / 2}px;top:50%;width:${PIP_SIZE}px;height:${PIP_SIZE}px;margin-top:${-PIP_SIZE / 2}px;box-sizing:border-box;border-radius:50%;border:1px solid currentColor;opacity:0.6`;
    const label = document.createElement("span");
    label.className = "belt-nav-label";
    label.textContent = s.title;
    b.append(pip, label);
    li.append(b);
    list.append(li);
    return b;
  });
  nav.append(list);

  const dot = document.createElement("div");
  dot.className = "belt-nav-dot";
  dot.setAttribute("aria-hidden", "true");
  dot.style.cssText = `position:absolute;left:0;top:0;width:${DOT_SIZE}px;height:${DOT_SIZE}px;margin:${-DOT_SIZE / 2}px 0 0 ${-DOT_SIZE / 2}px;border-radius:50%;pointer-events:none;will-change:transform;visibility:hidden`;
  wrap.append(svg, nav, dot);

  const reduceQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  // Desktop: fixed-width items with the label on the left. Narrow: items are just the dot column. Both are
  // set here from the query's change event, so nothing is measured and nothing is read from layout.
  const narrowQuery = typeof matchMedia === "function" ? matchMedia(opts.narrowQuery ?? "(max-width: 600px)") : null;
  const applyNarrow = () => {
    const narrow = !!narrowQuery?.matches;
    for (const b of buttons) {
      b.style.width = `${narrow ? NAV_ITEM_W_NARROW : NAV_ITEM_W}px`;
      b.style.padding = narrow ? "0" : `0 ${PAD_RIGHT}px 0 ${PAD_LEFT}px`;
    }
  };
  applyNarrow();
  narrowQuery?.addEventListener?.("change", applyNarrow);

  const dotY: Spring = { x: 0, v: 0 };
  const endX: Spring = { x: 0, v: 0 };
  const endY: Spring = { x: 0, v: 0 };
  let activeIdx = -1;
  let dotReady = false;
  let curveReady = false;
  let curveShown = false;
  let lastNow = 0;
  let lastD = "";
  let lastDot = "";
  let lastTip = "";

  const setActive = (idx: number) => {
    if (activeIdx >= 0) buttons[activeIdx]?.removeAttribute("aria-current");
    activeIdx = idx;
    buttons[idx]?.setAttribute("aria-current", "true");
    const color = sections[idx]?.color ?? "#fff";
    dot.style.background = color;
    path.setAttribute("stroke", color);
    tip.setAttribute("fill", color);
  };

  const showCurve = (on: boolean) => {
    if (on === curveShown) return;
    curveShown = on;
    curve.setAttribute("visibility", on ? "visible" : "hidden");
  };

  const layer: NavLayer = {
    el: wrap,
    update(ctx: BeltContext) {
      const now = performance.now();
      const dt = lastNow ? now - lastNow : 16;
      lastNow = now;
      const still = ctx.frame.tier === "static" || !!reduceQuery?.matches;

      const id = ctx.frame.activeId;
      const idx = id !== null ? (sectionOf.get(id) ?? -1) : -1;
      if (idx >= 0 && idx !== activeIdx) setActive(idx);
      if (activeIdx < 0) return;

      const ty = navDotY(ctx.H, count, activeIdx);
      if (!dotReady || still) {
        dotY.x = ty;
        dotY.v = 0;
        if (!dotReady) dot.style.visibility = "visible";
        dotReady = true;
      } else {
        stepSpring(dotY, ty, dt);
      }
      const dotX = navDotX(!!narrowQuery?.matches);
      const dt3 = `translate(${dotX}px,${dotY.x.toFixed(1)}px)`;
      if (dt3 !== lastDot) {
        lastDot = dt3;
        dot.style.transform = dt3;
      }

      const a = id !== null ? ctx.frame.anchors[id] : undefined;
      if (!a || !a.visible) {
        showCurve(false);
        curveReady = false;
        return;
      }
      if (!curveReady || still) {
        endX.x = a.x;
        endY.x = a.y;
        endX.v = 0;
        endY.v = 0;
        curveReady = true;
      } else {
        stepSpring(endX, a.x, dt);
        stepSpring(endY, a.y, dt);
      }
      showCurve(true);
      // The curve leaves from the right edge of the dot, so it never crosses the label on its left.
      const d = connectorPath(dotX + DOT_SIZE / 2, dotY.x, endX.x, endY.x);
      if (d !== lastD) {
        lastD = d;
        path.setAttribute("d", d);
        const t = `translate(${endX.x.toFixed(1)} ${endY.x.toFixed(1)})`;
        if (t !== lastTip) {
          lastTip = t;
          tip.setAttribute("transform", t);
        }
      }
    },
    destroy() {
      narrowQuery?.removeEventListener?.("change", applyNarrow);
    },
    attach(belt, root) {
      const ids = new Set(layout.entries.map((e) => e.id));
      let active: string | null = null;
      const unsub = belt.subscribe((f) => {
        active = f.activeId;
      });

      const select = (i: number) => {
        const s = sections[i];
        if (!s) return;
        belt.scrollToItem(s.id);
        try {
          history.replaceState(null, "", `#${s.id}`);
        } catch {
          /* sandboxed or file: pages may refuse; the scroll already happened */
        }
      };
      const indexOf = (e: Event) => buttons.indexOf((e.target as Element).closest("button") as HTMLButtonElement);
      const onClick = (e: Event) => {
        const i = indexOf(e);
        if (i >= 0) select(i);
      };

      // Arrow keys move focus along the rail; Enter and Space are the button's own click.
      const onKey = (e: KeyboardEvent) => {
        const i = indexOf(e);
        if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
        let j = -1;
        if (e.key === "ArrowDown" || e.key === "ArrowRight") j = (i + 1) % count;
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") j = (i - 1 + count) % count;
        else if (e.key === "Home") j = 0;
        else if (e.key === "End") j = count - 1;
        if (j < 0) return;
        e.preventDefault();
        buttons[j]?.focus();
      };

      // Deep links: #section-id or #panel-id, on load and whenever the hash changes.
      const hashId = () => {
        try {
          return decodeURIComponent(location.hash.slice(1));
        } catch {
          return "";
        }
      };
      const goHash = (instant: boolean) => {
        const id = hashId();
        if (ids.has(id)) belt.scrollToItem(id, { instant });
      };
      const onHash = () => goHash(false);
      const onLoad = () => goHash(true);

      // Focusing anything inside a panel (its link) brings that panel to the focus point.
      const onFocusIn = (e: FocusEvent) => {
        const panel = (e.target as Element).closest?.("[data-panel]") as HTMLElement | null;
        if (!panel) return;
        const stage = panel.closest(".belt-stage") as HTMLElement | null;
        if (stage) {
          // The browser may scroll the overflow:hidden stage to reveal a transformed child; undo it.
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        }
        const id = panel.dataset.panel;
        if (id && id !== active) belt.scrollToItem(id);
      };

      nav.addEventListener("click", onClick);
      nav.addEventListener("keydown", onKey);
      window.addEventListener("hashchange", onHash);
      root.addEventListener("focusin", onFocusIn);
      goHash(true);
      if (document.readyState !== "complete") window.addEventListener("load", onLoad, { once: true });
      return () => {
        unsub();
        nav.removeEventListener("click", onClick);
        nav.removeEventListener("keydown", onKey);
        window.removeEventListener("hashchange", onHash);
        window.removeEventListener("load", onLoad);
        root.removeEventListener("focusin", onFocusIn);
      };
    },
  };
  return layer;
}
