import type { BeltContext, BeltLayer } from "./index";
import { sectionIndexById } from "./nav";
import { mixRgb, parseColor, rgbCss, shadeRgb, type BeltLayout, type Rgb } from "./sections";
import type { Tier } from "./tier";

const NS = "http://www.w3.org/2000/svg";
const C30 = Math.cos(Math.PI / 6);
const RAD = Math.PI / 180;

export interface DecorOptions {
  /** Placeholder meters per grid unit, used for the dimension labels. Default 0.4. */
  unitMeters?: number;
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

/** A box in grid units: x, y, z (its far bottom corner), then width (x), depth (y) and height (z). */
export type Box = readonly [x: number, y: number, z: number, w: number, d: number, h: number];

/** Boxes per side. Every arrangement has exactly this many, so each part always has somewhere to go. */
export const PARTS = 4;

/**
 * The three placeholder arrangements per side (they repeat if there are more sections). Part `i` of one
 * arrangement turns into part `i` of the next, so the same boxes move, grow and shrink between sections.
 * The boxes are laid out around the middle of the side, so the group stays centered while it moves.
 */
export const ARRANGEMENTS: { left: Box[][]; right: Box[][] } = {
  left: [
    // cluster: one cube with three small satellites
    [[-2.4, -2.4, 0, 3, 3, 3], [1.4, -2.4, 0, 1.4, 1.4, 1.4], [-2.4, 1.4, 0, 1.4, 1.4, 0.8], [1.4, 1.4, 0, 0.8, 0.8, 0.8]],
    // stack: a wide base with smaller blocks piled on it and a rail beside it
    [[-2.6, -2, 0, 4, 4, 1.5], [-1.6, -1, 1.5, 2, 2, 1.5], [-1.1, -0.5, 3, 1, 1, 1], [1.6, -2, 0, 0.8, 4, 0.8]],
    // slab: a thin plate, a tall block on it and two low blocks in front
    [[-2.5, -2.2, 0, 5, 4, 0.4], [-2, -1.7, 0.4, 4, 3, 2.5], [-2.5, 2, 0, 2, 0.8, 0.8], [0.1, 2, 0, 2, 0.8, 0.8]],
  ],
  right: [
    // plate: a flat plate with a short column of three blocks beside it
    [[-3, -2, 0, 4, 4, 0.4], [1.4, -2, 0, 1, 1, 1], [1.4, -0.6, 0, 1, 1, 0.6], [1.4, 0.8, 0, 1, 1, 0.3]],
    // steps: four boxes of rising height in a row
    [[-2.4, -1.5, 0, 1.2, 3, 1], [-1.2, -1.5, 0, 1.2, 3, 2], [0, -1.5, 0, 1.2, 3, 3], [1.2, -1.5, 0, 0.8, 3, 0.6]],
    // tower: a tall column on a base with two small blocks beside it
    [[-1.6, -1.6, 0, 2.5, 2.5, 0.3], [-1.1, -1.1, 0.3, 1.5, 1.5, 4], [1.2, -1.1, 0, 1, 1, 1], [1.2, 0.1, 0, 1, 1, 2]],
  ],
};

export type DimAxis = "w" | "d" | "h";
/** A dimension line that follows one edge of one part, pushed out by a screen-space offset. */
export interface DimSpec {
  part: number;
  axis: DimAxis;
  off: [number, number];
}
export const DIMS: { left: DimSpec[]; right: DimSpec[] } = {
  left: [
    { part: 0, axis: "h", off: [-16, 0] },
    { part: 0, axis: "d", off: [14, 10] },
  ],
  right: [
    { part: 1, axis: "h", off: [-16, 0] },
    { part: 0, axis: "w", off: [-8, 12] },
  ],
};

/** End points of the dimension line of `box` along `axis`, on the edges that face the viewer, and the measured length in grid units. */
export function dimEnds(box: ArrayLike<number>, axis: DimAxis): { a: [number, number, number]; b: [number, number, number]; len: number } {
  const x = box[0]!;
  const y = box[1]!;
  const z = box[2]!;
  const w = box[3]!;
  const d = box[4]!;
  const h = box[5]!;
  if (axis === "w") return { a: [x, y + d, z], b: [x + w, y + d, z], len: w };
  if (axis === "d") return { a: [x + w, y, z], b: [x + w, y + d, z], len: d };
  return { a: [x, y + d, z], b: [x, y + d, z + h], len: h };
}

/** Label text for a length in grid units, e.g. 3 units at 0.4 m each is "1.2 m". */
export function dimLabel(len: number, unitMeters = 0.4): string {
  return `${(len * unitMeters).toFixed(1)} m`;
}

/** Eases out with a small overshoot, so the parts settle into place like a light spring. 0 at 0, exactly 1 at 1. */
export function easeOutBack(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const c1 = 1.1;
  const c3 = c1 + 1;
  const v = u - 1;
  return 1 + c3 * v * v * v + c1 * v * v;
}

/** Progress 0..1 of a part that starts `delay` ms after the tween began, `now - t0` ms in. */
export function partProgress(elapsed: number, delay: number, duration: number): number {
  return Math.min(1, Math.max(0, (elapsed - delay) / duration));
}

const U = 26;
/** Tween timing in ms. */
const DURATION = 600;
const STAGGER = 45;
const RIGHT_LAG = 22;

/** Geometry of a dimension line: the extension lines, the line itself, end ticks, and where its label goes. */
function dimGeometry(a: [number, number], b: [number, number], o: [number, number]): { d: string; tx: number; ty: number } {
  const p0 = a[0] + o[0];
  const p1 = a[1] + o[1];
  const q0 = b[0] + o[0];
  const q1 = b[1] + o[1];
  const len = Math.hypot(q0 - p0, q1 - p1) || 1;
  const nx = -(q1 - p1) / len;
  const ny = (q0 - p0) / len;
  let d = `M${f1(a[0])} ${f1(a[1])}L${f1(p0)} ${f1(p1)}M${f1(b[0])} ${f1(b[1])}L${f1(q0)} ${f1(q1)}M${f1(p0)} ${f1(p1)}L${f1(q0)} ${f1(q1)}`;
  d += `M${f1(p0 - nx * 4)} ${f1(p1 - ny * 4)}L${f1(p0 + nx * 4)} ${f1(p1 + ny * 4)}M${f1(q0 - nx * 4)} ${f1(q1 - ny * 4)}L${f1(q0 + nx * 4)} ${f1(q1 + ny * 4)}`;
  const ol = Math.hypot(o[0], o[1]) || 1;
  return { d, tx: (p0 + q0) / 2 + (o[0] / ol) * 14, ty: (p1 + q1) / 2 + (o[1] / ol) * 14 + 4 };
}

const NARROW = 760;
/** Parallax travel in px over the whole scroll, per group (light, transform only). */
const PAR_ARCS = 10;
const PAR_TORUS = 24;
const PAR_ILL = 16;

interface PartState {
  cur: number[];
  from: number[];
  to: number[];
  curC: Rgb;
  fromC: Rgb;
  toC: Rgb;
  delay: number;
  hid: SVGPathElement;
  sol: SVGPathElement;
  color: string;
}
interface DimState {
  spec: DimSpec;
  path: SVGPathElement;
  text: SVGTextElement;
  label: string;
}
interface SideState {
  g: SVGGElement;
  arrangements: Box[][];
  parts: PartState[];
  dims: DimState[];
  lag: number;
}

/**
 * Static line-art behind the belt, as one SVG BeltLayer (`behind: true`): contour arcs and a wireframe
 * torus in the upper right, and a set of placeholder isometric boxes on the dark left and right sides.
 *
 * Each side keeps one fixed set of boxes. When the active section changes they do not fade: they move
 * into the next section's arrangement (positions, sizes and heights tween, each part a little later than
 * the one before), their dimension lines follow, and the dimension labels count to their new values.
 * Paths are rebuilt only while the tween runs; when it ends the layer does no per-frame work.
 *
 * - high: everything, with light parallax from progress (transform only).
 * - mid: everything, no parallax.
 * - low: contour arcs only.
 * - static: nothing.
 * - under prefers-reduced-motion the boxes snap to the new arrangement; under 760 px they are hidden.
 */
export function createDecor(layout: BeltLayout, opts: DecorOptions = {}): BeltLayer {
  const sectionOf = sectionIndexById(layout);
  const unitMeters = opts.unitMeters ?? 0.4;
  const colors = layout.sections.map((s) => shadeRgb(parseColor(s.color), 0.35));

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

  const illsPar = svgEl("g", { class: "belt-decor-ills", "data-section": layout.sections[0]?.id ?? "", "data-moving": "false" });
  const makeSide = (name: "left" | "right", lag: number): SideState => {
    const g = svgEl("g", { class: "belt-decor-side", "data-side": name });
    const arrangements = ARRANGEMENTS[name];
    const start = arrangements[0]!;
    const c0 = colors[0] ?? ([255, 255, 255] as Rgb);
    const parts: PartState[] = [];
    for (let p = 0; p < PARTS; p++) {
      const pg = svgEl("g", { class: "belt-decor-part", "data-part": String(p) });
      const hid = svgEl("path", { fill: "none", "stroke-opacity": "0.3", "stroke-width": "1", "stroke-dasharray": "3 4" });
      const sol = svgEl("path", { fill: "none", "stroke-opacity": "0.6", "stroke-width": "1.3", "stroke-linejoin": "round" });
      pg.append(hid, sol);
      g.append(pg);
      const b = start[p]!;
      parts.push({ cur: [...b], from: [...b], to: [...b], curC: c0, fromC: c0, toC: c0, delay: p * STAGGER + lag, hid, sol, color: "" });
    }
    const dims: DimState[] = DIMS[name].map((spec, i) => {
      const dg = svgEl("g", { class: "belt-decor-dim", "data-dim": String(i) });
      const path = svgEl("path", { fill: "none", stroke: "rgba(255,255,255,0.45)", "stroke-width": "1" });
      const text = svgEl("text", { "text-anchor": "middle", "font-size": "11", fill: "rgba(255,255,255,0.6)" });
      dg.append(path, text);
      g.append(dg);
      return { spec, path, text, label: "" };
    });
    illsPar.append(g);
    return { g, arrangements, parts, dims, lag };
  };
  const sides = [makeSide("left", 0), makeSide("right", RIGHT_LAG)];

  /** Rebuild every path, color and label of one side from its current (interpolated) parameters. */
  const render = (side: SideState) => {
    for (const p of side.parts) {
      const e = isoBox(p.cur[0]!, p.cur[1]!, p.cur[2]!, p.cur[3]!, p.cur[4]!, p.cur[5]!, U);
      p.hid.setAttribute("d", e.hidden);
      p.sol.setAttribute("d", e.solid);
      const c = rgbCss(p.curC);
      if (c !== p.color) {
        p.color = c;
        p.hid.setAttribute("stroke", c);
        p.sol.setAttribute("stroke", c);
      }
    }
    for (const d of side.dims) {
      const { a, b, len } = dimEnds(side.parts[d.spec.part]!.cur, d.spec.axis);
      const geo = dimGeometry(iso(a[0], a[1], a[2], U), iso(b[0], b[1], b[2], U), d.spec.off);
      d.path.setAttribute("d", geo.d);
      d.text.setAttribute("x", f1(geo.tx));
      d.text.setAttribute("y", f1(geo.ty));
      const label = dimLabel(len, unitMeters);
      if (label !== d.label) {
        d.label = label;
        d.text.textContent = label;
      }
    }
  };

  svg.append(arcsPar, torusPar, illsPar);
  for (const s of sides) render(s);

  const reduceQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  let tier: Tier | null = null;
  let W = 0;
  let H = 0;
  let section = 0;
  let seen = false;
  let moving = false;
  let t0 = 0;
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

  const showIlls = () => {
    const full = (tier === "high" || tier === "mid") && W >= NARROW;
    // display, not visibility: a child's own visibility attribute would override the parent's.
    illsPar.setAttribute("display", full ? "inline" : "none");
  };

  const applyTier = (t: Tier) => {
    tier = t;
    svg.style.display = t === "static" ? "none" : "block";
    torusPar.setAttribute("display", t === "high" || t === "mid" ? "inline" : "none");
    showIlls();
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
    sides[0]!.g.setAttribute("transform", `translate(${f1(w * 0.2)} ${f1(h * 0.46)}) scale(${k.toFixed(3)})`);
    sides[1]!.g.setAttribute("transform", `translate(${f1(w * 0.82)} ${f1(h * 0.47)}) scale(${k.toFixed(3)})`);
    showIlls();
  };

  /** Start moving every part from where it is now to the arrangement of the current section. */
  const retarget = (now: number, snap: boolean) => {
    const col = colors[section] ?? colors[0] ?? ([255, 255, 255] as Rgb);
    for (const s of sides) {
      const arr = s.arrangements[section % s.arrangements.length]!;
      for (let p = 0; p < s.parts.length; p++) {
        const ps = s.parts[p]!;
        const to = arr[p]!;
        for (let k = 0; k < 6; k++) {
          ps.from[k] = ps.cur[k]!;
          ps.to[k] = to[k]!;
        }
        ps.fromC = ps.curC;
        ps.toC = col;
        if (snap) {
          for (let k = 0; k < 6; k++) ps.cur[k] = to[k]!;
          ps.curC = col;
        }
      }
      if (snap) render(s);
    }
    t0 = now;
    moving = !snap;
    illsPar.setAttribute("data-section", layout.sections[section]?.id ?? "");
    illsPar.setAttribute("data-moving", String(moving));
  };

  /** Advance the tween to `now`: interpolate every part, rebuild the paths, and stop when all parts have arrived. */
  const step = (now: number) => {
    const elapsed = now - t0;
    let done = true;
    for (const s of sides) {
      for (const ps of s.parts) {
        const u = partProgress(elapsed, ps.delay, DURATION);
        if (u < 1) done = false;
        const e = easeOutBack(u);
        for (let k = 0; k < 6; k++) ps.cur[k] = ps.from[k]! + (ps.to[k]! - ps.from[k]!) * e;
        ps.curC = mixRgb(ps.fromC, ps.toC, Math.min(1, e));
      }
      render(s);
    }
    if (done) {
      moving = false;
      illsPar.setAttribute("data-moving", "false");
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
      if (si !== undefined) {
        if (si !== section) {
          section = si;
          // First section seen (a deep link), hidden (narrow) or reduced motion: jump straight there, nothing to animate.
          retarget(ctx.now, !seen || W < NARROW || !!reduceQuery?.matches);
        }
        seen = true;
      }
      if (moving) step(ctx.now);
    },
    destroy() {
      svg.remove();
    },
  };
}
