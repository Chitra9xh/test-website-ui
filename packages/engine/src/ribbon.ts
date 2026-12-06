import { pathAt, type PathConfig } from "./path";
import { project, type ProjectionConfig } from "./projection";
import type { RibbonBand } from "./sections";

const NS = "http://www.w3.org/2000/svg";

/** Flat belt colors for a scroll progress, near end first (e.g. (p) => ribbonBands(layout, p)). */
export type RibbonBands = (progress: number) => readonly RibbonBand[];

/** One neutral band when no bands are configured. */
const FALLBACK: readonly RibbonBand[] = [{ s0: 0, s1: 1, color: "#d4d4d4" }];

export interface Ribbon {
  svg: SVGSVGElement;
  /** Rebuild the flat band polygons (and debug overlay if on) from the current path/projection. */
  update(path: PathConfig, proj: ProjectionConfig, progress?: number): void;
  setDebug(on: boolean): void;
  destroy(): void;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

interface BandPath {
  node: SVGPathElement;
  d: string;
  color: string;
  shown: boolean;
}

export function createRibbon(samples: number, bands?: RibbonBands): Ribbon {
  const svg = el("svg", { class: "belt-ribbon", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const dbg = el("g", { display: "none" });
  const center = el("path", { fill: "none", stroke: "#ff3b30", "stroke-width": "2" });
  const dots = el("path", { fill: "none", stroke: "#ffd60a", "stroke-width": "7", "stroke-linecap": "round" });
  dbg.append(center, dots);
  svg.append(dbg);

  // One solid polygon per band. The stroke has the fill's color: it overlaps the neighbour by half a
  // pixel so the hard seam shows no anti-aliasing hairline, and it is not a visible outline.
  const bodies: BandPath[] = [];
  const bandPath = (k: number): BandPath => {
    let b = bodies[k];
    if (!b) {
      const node = el("path", { "stroke-width": "1", "stroke-linejoin": "round" });
      svg.insertBefore(node, dbg);
      b = { node, d: "", color: "", shown: true };
      bodies[k] = b;
    }
    return b;
  };

  let debug = false;
  const f = (n: number) => n.toFixed(1);

  /** Left and right edge of the belt at path position s, as path text. False if it cannot be projected. */
  const edge = (s: number, path: PathConfig, proj: ProjectionConfig, left: string[], right: string[]): boolean => {
    const q = pathAt(s, path);
    const hw = q.width / 2;
    const l = project([q.p[0] - q.right[0] * hw, q.p[1] - q.right[1] * hw, q.p[2] - q.right[2] * hw], proj);
    const r = project([q.p[0] + q.right[0] * hw, q.p[1] + q.right[1] * hw, q.p[2] + q.right[2] * hw], proj);
    if (!l || !r) return false;
    left.push(`${f(l.x)} ${f(l.y)}`);
    right.push(`${f(r.x)} ${f(r.y)}`);
    return true;
  };

  return {
    svg,
    update(path, proj, progress = 0) {
      const list = bands ? bands(progress) : FALLBACK;
      const left: string[] = [];
      const right: string[] = [];
      for (let k = 0; k < list.length; k++) {
        const band = list[k]!;
        left.length = 0;
        right.length = 0;
        edge(band.s0, path, proj, left, right);
        for (let i = 0; i <= samples; i++) {
          const s = i / samples;
          if (s > band.s0 && s < band.s1) edge(s, path, proj, left, right);
        }
        edge(band.s1, path, proj, left, right);
        const b = bandPath(k);
        const d = left.length > 1 ? `M${left.join("L")}L${right.reverse().join("L")}Z` : "";
        if (d !== b.d) {
          b.d = d;
          b.node.setAttribute("d", d);
        }
        if (band.color !== b.color) {
          b.color = band.color;
          b.node.setAttribute("fill", band.color);
          b.node.setAttribute("stroke", band.color);
        }
        if (!b.shown) {
          b.shown = true;
          b.node.removeAttribute("display");
        }
      }
      for (let k = list.length; k < bodies.length; k++) {
        const b = bodies[k]!;
        if (b.shown) {
          b.shown = false;
          b.node.setAttribute("display", "none");
        }
      }

      if (debug) {
        let c = "";
        let d = "";
        for (let i = 0; i <= samples; i++) {
          const m = project(pathAt(i / samples, path).p, proj);
          if (!m) continue;
          c += `${c ? "L" : "M"}${f(m.x)} ${f(m.y)}`;
          d += `M${f(m.x)} ${f(m.y)}h0`;
        }
        center.setAttribute("d", c);
        dots.setAttribute("d", d);
      }
    },
    setDebug(on) {
      debug = on;
      dbg.setAttribute("display", on ? "inline" : "none");
    },
    destroy() {
      svg.remove();
    },
  };
}
