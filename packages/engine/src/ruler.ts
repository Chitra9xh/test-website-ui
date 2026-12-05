import type { BeltContext, BeltLayer } from "./index";
import { pathAt } from "./path";
import { project, type Projected } from "./projection";
import type { BeltLayout } from "./sections";

const NS = "http://www.w3.org/2000/svg";

export interface RulerOptions {
  /** Value shown at slot 0. Default 1500. */
  startValue?: number;
  /** Value added per slot. Default 250 (so ticks two slots apart read 1500, 2000, 2500, ...). */
  unitPerSlot?: number;
  /** Slots between numbered ticks. Default 2. */
  tickEvery?: number;
  /** Distance of section names outside the belt edge, world units. Default 80. */
  nameOutset?: number;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

interface Mark {
  g: SVGGElement;
  text: SVGTextElement;
  shown: boolean;
  transform: string;
  opacity: string;
  label: string;
}

const POOL = 9;
const NAME_FILL = "rgba(255,255,255,0.85)";
const TICK_FILL = "rgba(255,255,255,0.7)";

function makeMark(side: -1 | 1, kind: "tick" | "name", label: string): Mark {
  const g = svgEl("g", { class: kind === "tick" ? "belt-ruler-tick" : "belt-ruler-name", visibility: "hidden" });
  let text: SVGTextElement;
  if (kind === "tick") {
    g.append(svgEl("line", { x1: "0", y1: "0", x2: String(side * 10), y2: "0", stroke: TICK_FILL, "stroke-width": "1" }));
    text = svgEl("text", { x: String(side * 14), y: "4", "text-anchor": side < 0 ? "end" : "start", "font-size": "11", fill: TICK_FILL });
  } else {
    text = svgEl("text", {
      x: "0",
      y: "0",
      "text-anchor": "middle",
      "font-size": "13",
      "font-weight": "700",
      "letter-spacing": "3",
      fill: NAME_FILL,
    });
    text.textContent = label;
  }
  g.append(text);
  return { g, text, shown: false, transform: "", opacity: "", label: "" };
}

/**
 * Distance ruler on both belt edges: numbered ticks every `tickEvery` slots and each section's
 * name running along the edge. Everything is placed with the belt's `right` vector and the shared
 * projection, so it stays glued to the belt. Decoration only: one SVG layer, not a belt item.
 */
export function createRuler(layout: BeltLayout, opts: RulerOptions = {}): BeltLayer {
  const startValue = opts.startValue ?? 1500;
  const unit = opts.unitPerSlot ?? 250;
  const every = opts.tickEvery ?? 2;
  const nameOutset = opts.nameOutset ?? 80;
  const kMax = Math.ceil(layout.maxSlot / every) + 1;

  const svg = svgEl("svg", { class: "belt-ruler", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const sides: (-1 | 1)[] = [-1, 1];
  const ticks: Mark[][] = sides.map((side) => Array.from({ length: POOL }, () => makeMark(side, "tick", "")));
  const names: Mark[][] = sides.map((side) => layout.sections.map((s) => makeMark(side, "name", s.title.toUpperCase())));
  for (const m of [...ticks.flat(), ...names.flat()]) svg.append(m.g);

  const set = (m: Mark, visible: boolean, transform: string, opacity: string) => {
    if (visible !== m.shown) {
      m.shown = visible;
      m.g.setAttribute("visibility", visible ? "visible" : "hidden");
    }
    if (!visible) return;
    if (transform !== m.transform) {
      m.transform = transform;
      m.g.setAttribute("transform", transform);
    }
    if (opacity !== m.opacity) {
      m.opacity = opacity;
      m.g.setAttribute("opacity", opacity);
    }
  };

  /** Point at s on a belt edge (side -1 left, +1 right), pushed `extra` world units outward. */
  const edge = (ctx: BeltContext, s: number, side: -1 | 1, extra: number): Projected | null => {
    const q = pathAt(s, ctx.path);
    const o = side * (q.width / 2 + extra * q.scale);
    return project([q.p[0] + q.right[0] * o, q.p[1] + q.right[1] * o, q.p[2] + q.right[2] * o], ctx.proj);
  };
  const sizeAt = (ctx: BeltContext, depth: number) => Math.min(1.25, Math.max(0.45, (ctx.proj.focalLength / depth) * 1.2));

  return {
    el: svg,
    update(ctx) {
      const slotNear = ctx.slotOf(0);
      const slotFar = ctx.slotOf(1);
      const k0 = Math.max(0, Math.ceil(slotFar / every));
      for (let si = 0; si < 2; si++) {
        const side = sides[si]!;
        const pool = ticks[si]!;
        for (let n = 0; n < POOL; n++) {
          const k = k0 + n;
          const slot = k * every;
          const m = pool[k % POOL]!;
          const s = ctx.sOf(slot);
          const p = k <= kMax && slot <= slotNear ? edge(ctx, s, side, 0) : null;
          const op = ctx.fade(s);
          if (!p || op <= 0.01) {
            set(m, false, "", "");
            continue;
          }
          const label = String(Math.round(startValue + slot * unit));
          if (label !== m.label) {
            m.label = label;
            m.text.textContent = label;
          }
          const k1 = sizeAt(ctx, p.depth);
          set(m, true, `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${k1.toFixed(3)})`, op.toFixed(2));
        }

        const row = names[si]!;
        for (let i = 0; i < row.length; i++) {
          const range = layout.ranges[i]!;
          const s = ctx.sOf((range.start + range.end) / 2);
          const a = s > 0.04 && s < 0.9 ? edge(ctx, s - 0.03, side, nameOutset) : null;
          const b = a ? edge(ctx, s + 0.03, side, nameOutset) : null;
          const c = a && b ? edge(ctx, s, side, nameOutset) : null;
          const op = ctx.fade(s);
          if (!a || !b || !c || op <= 0.01) {
            set(row[i]!, false, "", "");
            continue;
          }
          // Run along the edge: toward the far end on the left, back toward the viewer on the right.
          let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          if (side > 0) deg += 180;
          const k1 = sizeAt(ctx, c.depth);
          set(row[i]!, true, `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${k1.toFixed(3)})`, op.toFixed(2));
        }
      }
    },
  };
}
