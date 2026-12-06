import type { BeltContext, BeltLayer } from "./index";
import { sectionIndexById } from "./nav";
import { parseColor, rgbCss, shadeRgb, type BeltLayout } from "./sections";
import type { Tier } from "./tier";

const NS = "http://www.w3.org/2000/svg";
const C30 = Math.cos(Math.PI / 6);
const RAD = Math.PI / 180;

export interface DecorOptions {
  /** Dimension labels per illustration recipe, as [left, right]. Placeholder values by default. */
  labels?: [string, string][];
}

const f1 = (n: number) => n.toFixed(1);

/** Isometric projection of a point (x right-down, y left-down, z up) scaled by u. */
export function iso(x: number, y: number, z: number, u = 1): [number, number] {
  return [(x - y) * C30 * u, ((x + y) * 0.5 - z) * u];
}

/** Path of a quarter-circle contour arc of radius r around the origin, from straight down to straight left. */
export function arcPath(r: number): string {
  return `M0 ${f1(r)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(-r)} 0`;
}

/** Wireframe torus as one path: `nu` tube circles and `nv` rings, tilted by `tilt` degrees and spun by `spin`. */
export function torusPath(R: number, r: number, nu = 16, nv = 6, tilt = 62, spin = -20): string {
  const a = tilt * RAD;
  const b = spin * RAD;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const pt = (u: number, v: number): string => {
    const x = (R + r * Math.cos(v)) * Math.cos(u);
    const y = (R + r * Math.cos(v)) * Math.sin(u);
    const z = r * Math.sin(v);
    const y1 = y * ca - z * sa;
    return `${f1(x * cb - y1 * sb)} ${f1(x * sb + y1 * cb)}`;
  };
  let d = "";
  for (let i = 0; i < nu; i++) {
    const u = (i / nu) * Math.PI * 2;
    for (let k = 0; k <= 24; k++) d += `${k === 0 ? "M" : "L"}${pt(u, (k / 24) * Math.PI * 2)}`;
  }
  for (let j = 0; j < nv; j++) {
    const v = (j / nv) * Math.PI * 2;
    for (let k = 0; k <= 48; k++) d += `${k === 0 ? "M" : "L"}${pt((k / 48) * Math.PI * 2, v)}`;
  }
  return d;
}

/** The 12 edges of a box in isometric view, split into the 9 visible (solid) and the 3 hidden ones. */
export function isoBox(x: number, y: number, z: number, w: number, d: number, h: number, u = 1): { solid: string; hidden: string } {
  const p = (dx: number, dy: number, dz: number) => iso(x + dx * w, y + dy * d, z + dz * h, u);
  const edge = (a: [number, number], b: [number, number]) => `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`;
  const o = p(0, 0, 0); // the far bottom corner is the only hidden vertex
  const hidden = [edge(o, p(1, 0, 0)), edge(o, p(0, 1, 0)), edge(o, p(0, 0, 1))].join("");
  const solid = [
    edge(p(1, 0, 0), p(1, 1, 0)),
    edge(p(0, 1, 0), p(1, 1, 0)),
    edge(p(0, 0, 1), p(1, 0, 1)),
    edge(p(0, 0, 1), p(0, 1, 1)),
    edge(p(1, 0, 1), p(1, 1, 1)),
    edge(p(0, 1, 1), p(1, 1, 1)),
    edge(p(1, 0, 0), p(1, 0, 1)),
    edge(p(0, 1, 0), p(0, 1, 1)),
    edge(p(1, 1, 0), p(1, 1, 1)),
  ].join("");
  return { solid, hidden };
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

const U = 26;

/** Builds one line-art figure: wireframe boxes plus dimension lines with labels. */
function figure(stroke: string, build: (f: FigBuilder) => void): SVGGElement {
  const f = new FigBuilder();
  build(f);
  return f.finish(stroke);
}

class FigBuilder {
  private solid = "";
  private hidden = "";
  private dims: { a: [number, number]; b: [number, number]; o: [number, number]; label: string }[] = [];
  private min: [number, number] = [Infinity, Infinity];
  private max: [number, number] = [-Infinity, -Infinity];

  box(x: number, y: number, z: number, w: number, d: number, h: number): void {
    const e = isoBox(x, y, z, w, d, h, U);
    this.solid += e.solid;
    this.hidden += e.hidden;
    for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
      const [sx, sy] = iso(x + dx * w, y + dy * d, z + dz * h, U);
      this.min = [Math.min(this.min[0], sx), Math.min(this.min[1], sy)];
      this.max = [Math.max(this.max[0], sx), Math.max(this.max[1], sy)];
    }
  }

  /** Dimension line between two grid points, pushed out by the screen-space offset (ox, oy). */
  dim(ax: number, ay: number, az: number, bx: number, by: number, bz: number, ox: number, oy: number, label: string): void {
    this.dims.push({ a: iso(ax, ay, az, U), b: iso(bx, by, bz, U), o: [ox, oy], label });
  }

  finish(stroke: string): SVGGElement {
    const cx = (this.min[0] + this.max[0]) / 2;
    const cy = (this.min[1] + this.max[1]) / 2;
    const g = svgEl("g", { transform: `translate(${f1(-cx)} ${f1(-cy)})` });
    g.append(svgEl("path", { d: this.hidden, fill: "none", stroke, "stroke-opacity": "0.3", "stroke-width": "1", "stroke-dasharray": "3 4" }));
    g.append(svgEl("path", { d: this.solid, fill: "none", stroke, "stroke-opacity": "0.6", "stroke-width": "1.3", "stroke-linejoin": "round" }));
    let dd = "";
    const texts: SVGTextElement[] = [];
    for (const { a, b, o, label } of this.dims) {
      const p = [a[0] + o[0], a[1] + o[1]];
      const q = [b[0] + o[0], b[1] + o[1]];
      const len = Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!) || 1;
      const nx = -(q[1]! - p[1]!) / len;
      const ny = (q[0]! - p[0]!) / len;
      dd += `M${f1(a[0])} ${f1(a[1])}L${f1(p[0]!)} ${f1(p[1]!)}M${f1(b[0])} ${f1(b[1])}L${f1(q[0]!)} ${f1(q[1]!)}M${f1(p[0]!)} ${f1(p[1]!)}L${f1(q[0]!)} ${f1(q[1]!)}`;
      dd += `M${f1(p[0]! - nx * 4)} ${f1(p[1]! - ny * 4)}L${f1(p[0]! + nx * 4)} ${f1(p[1]! + ny * 4)}M${f1(q[0]! - nx * 4)} ${f1(q[1]! - ny * 4)}L${f1(q[0]! + nx * 4)} ${f1(q[1]! + ny * 4)}`;
      const ol = Math.hypot(o[0], o[1]) || 1;
      const t = svgEl("text", {
        x: f1((p[0]! + q[0]!) / 2 + (o[0] / ol) * 14),
        y: f1((p[1]! + q[1]!) / 2 + (o[1] / ol) * 14 + 4),
        "text-anchor": "middle",
        "font-size": "11",
        fill: "rgba(255,255,255,0.6)",
      });
      t.textContent = label;
      texts.push(t);
    }
    g.append(svgEl("path", { d: dd, fill: "none", stroke: "rgba(255,255,255,0.45)", "stroke-width": "1" }));
    for (const t of texts) g.append(t);
    return g;
  }
}

const DEFAULT_LABELS: [string, string][] = [
  ["1.2 m", "0.8 m"],
  ["2.4 m", "1.8 m"],
  ["3.0 m", "1.8 m"],
];

/** Left and right figure of illustration `i` (recipes repeat if there are more sections than recipes). */
function illustration(i: number, stroke: string, labels: [string, string]): [SVGGElement, SVGGElement] {
  const [l, r] = labels;
  switch (i % 3) {
    case 0:
      return [
        figure(stroke, (f) => {
          f.box(0, 0, 0, 3, 3, 3);
          f.dim(3, 0, 0, 3, 3, 0, 14, 10, l);
          f.dim(0, 3, 0, 0, 3, 3, -16, 0, l);
        }),
        figure(stroke, (f) => {
          f.box(0, 0, 0, 4, 4, 0.4);
          f.dim(0, 4, 0, 4, 4, 0, -8, 12, r);
        }),
      ];
    case 1:
      return [
        figure(stroke, (f) => {
          f.box(0, 0, 0, 4, 4, 1.5);
          f.box(1, 1, 1.5, 2, 2, 1.5);
          f.dim(0, 4, 0, 0, 4, 3, -16, 0, l);
        }),
        figure(stroke, (f) => {
          for (let k = 0; k < 3; k++) f.box(k * 1.2, 0, 0, 1.2, 3, k + 1);
          f.dim(0, 3, 0, 3.6, 3, 0, -8, 12, r);
        }),
      ];
    default:
      return [
        figure(stroke, (f) => {
          f.box(0, 0, 0, 5, 4, 0.4);
          f.box(0.5, 0.5, 0.4, 4, 3, 2.5);
          f.dim(5, 0, 0, 5, 4, 0, 14, 10, l);
        }),
        figure(stroke, (f) => {
          f.box(-0.5, -0.5, 0, 2.5, 2.5, 0.3);
          f.box(0, 0, 0.3, 1.5, 1.5, 5);
          f.dim(0, 1.5, 0.3, 0, 1.5, 5.3, -16, 0, r);
        }),
      ];
  }
}

const lerpK = (dt: number, tau: number) => 1 - Math.exp(-Math.max(dt, 0) / tau);
/** Parallax travel in px over the whole scroll, per group (light, transform only). */
const PAR_ARCS = 10;
const PAR_TORUS = 24;
const PAR_ILL = 16;
const NARROW = 760;

/**
 * Static line-art behind the belt, as one SVG BeltLayer (`behind: true`): contour arcs and a wireframe
 * torus in the upper right, and one placeholder isometric illustration per section on the dark left and
 * right sides, crossfading with opacity as the active section changes.
 *
 * - high: everything, with light parallax from progress (transform only).
 * - mid: everything, no parallax.
 * - low: contour arcs only.
 * - static: nothing.
 */
export function createDecor(layout: BeltLayout, opts: DecorOptions = {}): BeltLayer {
  const sectionOf = sectionIndexById(layout);
  const labels = opts.labels ?? DEFAULT_LABELS;

  const svg = svgEl("svg", { class: "belt-decor", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const ARC = "rgba(255,255,255,0.3)";
  const arcsPar = svgEl("g", { class: "belt-decor-arcs" });
  const arcsPlace = svgEl("g");
  for (let i = 0; i < 8; i++) {
    arcsPlace.append(svgEl("path", { d: arcPath(110 + i * 45), fill: "none", stroke: ARC, "stroke-opacity": String(0.9 - i * 0.09), "stroke-width": "1", ...(i % 3 === 2 ? { "stroke-dasharray": "2 7" } : {}) }));
  }
  arcsPar.append(arcsPlace);

  const torusPar = svgEl("g", { class: "belt-decor-torus" });
  const torusPlace = svgEl("g");
  torusPlace.append(svgEl("path", { d: torusPath(70, 26), fill: "none", stroke: "rgba(255,255,255,0.35)", "stroke-width": "1" }));
  torusPar.append(torusPlace);

  const illsPar = svgEl("g", { class: "belt-decor-ills" });
  const ills = layout.sections.map((s, i) => {
    const stroke = rgbCss(shadeRgb(parseColor(s.color), 0.35));
    const [lf, rf] = illustration(i, stroke, labels[i % labels.length] ?? ["1.0 m", "1.0 m"]);
    const g = svgEl("g", { class: "belt-decor-ill", "data-section": s.id, opacity: "0", visibility: "hidden" });
    const left = svgEl("g");
    const right = svgEl("g");
    left.append(lf);
    right.append(rf);
    g.append(left, right);
    illsPar.append(g);
    return { g, left, right, op: 0, shown: false };
  });

  svg.append(arcsPar, torusPar, illsPar);

  let tier: Tier | null = null;
  let W = 0;
  let H = 0;
  let section = 0;
  let lastProgress = -1;
  const parT = ["", "", ""];

  const setPar = (el: SVGGElement, i: number, dy: number) => {
    const t = dy === 0 ? "" : `translate(0 ${dy.toFixed(2)})`;
    if (t !== parT[i]) {
      parT[i] = t;
      if (t) el.setAttribute("transform", t);
      else el.removeAttribute("transform");
    }
  };

  const applyTier = (t: Tier) => {
    tier = t;
    svg.style.display = t === "static" ? "none" : "block";
    const full = t === "high" || t === "mid";
    // display, not visibility: a child's own visibility attribute would override the parent's.
    torusPar.setAttribute("display", full ? "inline" : "none");
    illsPar.setAttribute("display", full ? "inline" : "none");
    if (t !== "high") {
      setPar(arcsPar, 0, 0);
      setPar(torusPar, 1, 0);
      setPar(illsPar, 2, 0);
    }
    lastProgress = -1;
  };

  const place = (w: number, h: number) => {
    W = w;
    H = h;
    const k = Math.min(1.4, Math.max(0.5, Math.min(w / 1280, h / 720)));
    arcsPlace.setAttribute("transform", `translate(${f1(w)} 0) scale(${k.toFixed(3)})`);
    torusPlace.setAttribute("transform", `translate(${f1(w * 0.84)} ${f1(h * 0.24)}) scale(${(k * 1.2).toFixed(3)})`);
    for (const il of ills) {
      il.left.setAttribute("transform", `translate(${f1(w * 0.2)} ${f1(h * 0.46)}) scale(${k.toFixed(3)})`);
      il.right.setAttribute("transform", `translate(${f1(w * 0.82)} ${f1(h * 0.42)}) scale(${k.toFixed(3)})`);
    }
  };

  return {
    el: svg,
    behind: true,
    update(ctx: BeltContext) {
      const t = ctx.frame.tier;
      if (t !== tier) applyTier(t);
      if (t === "static") return;
      if (ctx.W !== W || ctx.H !== H) {
        if (ctx.W === 0 || ctx.H === 0) return;
        place(ctx.W, ctx.H);
      }

      if (t === "high" && Math.abs(ctx.progress - lastProgress) > 0.0004) {
        lastProgress = ctx.progress;
        setPar(arcsPar, 0, Math.round(-ctx.progress * PAR_ARCS * 4) / 4);
        setPar(torusPar, 1, Math.round(-ctx.progress * PAR_TORUS * 4) / 4);
        setPar(illsPar, 2, Math.round(-ctx.progress * PAR_ILL * 4) / 4);
      }

      if (t === "low") return;
      const id = ctx.frame.activeId;
      const si = id === null ? undefined : sectionOf.get(id);
      if (si !== undefined) section = si;
      const k = lerpK(ctx.dt, 180);
      const narrow = W < NARROW;
      for (let i = 0; i < ills.length; i++) {
        const il = ills[i]!;
        const target = !narrow && i === section ? 1 : 0;
        let op = il.op + (target - il.op) * k;
        if (Math.abs(target - op) < 0.01) op = target;
        if (op === il.op) continue;
        il.op = op;
        const q = Math.round(op * 50) / 50;
        il.g.setAttribute("opacity", String(q));
        const on = op > 0;
        if (on !== il.shown) {
          il.shown = on;
          il.g.setAttribute("visibility", on ? "visible" : "hidden");
        }
      }
    },
    destroy() {
      svg.remove();
    },
  };
}
