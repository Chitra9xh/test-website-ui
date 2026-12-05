import { pathAt, type PathConfig } from "./path";
import { project, type ProjectionConfig } from "./projection";

const NS = "http://www.w3.org/2000/svg";
let uid = 0;

/** CSS color of the belt at path position s for the given scroll progress. */
export type RibbonTint = (s: number, progress: number) => string;

/** Gradient intervals along the path when a tint is set (stops = intervals + 1). */
const TINT_STEPS = 12;

export interface Ribbon {
  svg: SVGSVGElement;
  /** Rebuild the single ribbon <path> (and debug overlay if on) from the current path/projection. */
  update(path: PathConfig, proj: ProjectionConfig, progress?: number): void;
  setDebug(on: boolean): void;
  destroy(): void;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

export function createRibbon(samples: number, tint?: RibbonTint): Ribbon {
  const gid = `belt-grad-${++uid}`;
  const svg = el("svg", { class: "belt-ribbon", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const defs = el("defs", {});
  const grad = el("linearGradient", { id: gid, x1: "0", y1: "1", x2: "0", y2: "0" });
  grad.append(
    el("stop", { offset: "0", "stop-color": "#3b82f6", "stop-opacity": "0.95" }),
    el("stop", { offset: "1", "stop-color": "#a78bfa", "stop-opacity": "0.55" }),
  );
  defs.append(grad);

  // With a tint the gradient follows the belt: userSpace y from the near end to the far end of
  // the projected centerline, one stop per path step, colors from the section blend.
  const tintStops: SVGStopElement[] = [];
  const tintOffsets: string[] = [];
  const tintColors: string[] = [];
  let tintY = "";
  if (tint) {
    grad.replaceChildren();
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    grad.setAttribute("x1", "0");
    grad.setAttribute("x2", "0");
    for (let j = 0; j <= TINT_STEPS; j++) {
      const stop = el("stop", { offset: "0", "stop-color": "#3b82f6", "stop-opacity": (0.95 - (0.4 * j) / TINT_STEPS).toFixed(3) });
      tintStops.push(stop);
      tintOffsets.push("");
      tintColors.push("");
      grad.append(stop);
    }
  }

  const body = el("path", { fill: `url(#${gid})`, stroke: "rgba(255,255,255,0.35)", "stroke-width": "1" });
  const dbg = el("g", { display: "none" });
  const center = el("path", { fill: "none", stroke: "#ff3b30", "stroke-width": "2" });
  const dots = el("path", { fill: "none", stroke: "#ffd60a", "stroke-width": "7", "stroke-linecap": "round" });
  dbg.append(center, dots);
  svg.append(defs, body, dbg);

  let debug = false;
  let lastD = "";

  const f = (n: number) => n.toFixed(1);

  const ys: number[] = [];
  const updateTint = (path: PathConfig, proj: ProjectionConfig, progress: number, fn: RibbonTint) => {
    ys.length = 0;
    for (let j = 0; j <= TINT_STEPS; j++) {
      const m = project(pathAt(j / TINT_STEPS, path).p, proj);
      if (!m) return;
      ys.push(m.y);
    }
    const y0 = ys[0]!;
    const y1 = ys[TINT_STEPS]!;
    if (Math.abs(y0 - y1) < 1) return;
    const yAttr = `${f(y0)} ${f(y1)}`;
    if (yAttr !== tintY) {
      tintY = yAttr;
      grad.setAttribute("y1", f(y0));
      grad.setAttribute("y2", f(y1));
    }
    let prev = 0;
    for (let j = 0; j <= TINT_STEPS; j++) {
      const stop = tintStops[j]!;
      prev = Math.max(prev, Math.min(1, Math.max(0, (y0 - ys[j]!) / (y0 - y1))));
      const off = prev.toFixed(4);
      if (off !== tintOffsets[j]) {
        tintOffsets[j] = off;
        stop.setAttribute("offset", off);
      }
      const col = fn(j / TINT_STEPS, progress);
      if (col !== tintColors[j]) {
        tintColors[j] = col;
        stop.setAttribute("stop-color", col);
      }
    }
  };

  return {
    svg,
    update(path, proj, progress = 0) {
      const left: string[] = [];
      const right: string[] = [];
      let c = "";
      let d = "";
      for (let i = 0; i <= samples; i++) {
        const q = pathAt(i / samples, path);
        const hw = q.width / 2;
        const l = project([q.p[0] - q.right[0] * hw, q.p[1] - q.right[1] * hw, q.p[2] - q.right[2] * hw], proj);
        const r = project([q.p[0] + q.right[0] * hw, q.p[1] + q.right[1] * hw, q.p[2] + q.right[2] * hw], proj);
        if (!l || !r) continue;
        left.push(`${f(l.x)} ${f(l.y)}`);
        right.push(`${f(r.x)} ${f(r.y)}`);
        if (debug) {
          const m = project(q.p, proj);
          if (m) {
            c += `${c ? "L" : "M"}${f(m.x)} ${f(m.y)}`;
            d += `M${f(m.x)} ${f(m.y)}h0`;
          }
        }
      }
      let out = "";
      if (left.length > 1) out = `M${left.join("L")}L${right.reverse().join("L")}Z`;
      if (out !== lastD) {
        body.setAttribute("d", out);
        lastD = out;
      }
      if (debug) {
        center.setAttribute("d", c);
        dots.setAttribute("d", d);
      }
      if (tint) updateTint(path, proj, progress, tint);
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
