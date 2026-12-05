import type { BeltContext, BeltLayer } from "./index";
import { sectionIndexById } from "./nav";
import { parseColor, rgbCss, shadeRgb, type BeltLayout } from "./sections";
import type { Tier } from "./tier";

export interface NodesOptions {
  /** Node count including the hub. Default 30. */
  count?: number;
  /** Seed for the placement (same seed, same graph). Default 7. */
  seed?: number;
  /** Every n-th node gets a small thumbnail card. Default 5. */
  thumbEvery?: number;
  /** Cap on the canvas pixel ratio. Default 1.5. */
  dprCap?: number;
}

export interface GraphNode {
  /** Position as a fraction of the stage (x of width, y of height). */
  x: number;
  y: number;
  hub: boolean;
  thumb: boolean;
  /** Drift parameters (radians per ms, px). */
  phase: number;
  speed: number;
  amp: number;
}

export interface NodeGraph {
  nodes: GraphNode[];
  edges: [number, number][];
  hub: number;
}

/** Region of the stage the graph lives in, as fractions. Kept clear of the upper-right decor. */
export const NODE_REGION = { x0: 0.05, x1: 0.8, y0: 0.06, y1: 0.3 };
const CARD_W = 46;
const CARD_H = 30;
const COLS = 6;
const THROTTLE_MS = 33;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic node graph: one node per jittered grid cell (so nodes spread evenly), a hub in the
 * upper left, each node linked to its two nearest neighbours, the hub to its four nearest.
 */
export function buildNodeGraph(count = 30, seed = 7, thumbEvery = 5): NodeGraph {
  const rand = mulberry32(seed);
  const rows = Math.ceil(count / COLS);
  const hub = Math.min(count - 1, Math.floor(rows / 2) * COLS + 1);
  const { x0, x1, y0, y1 } = NODE_REGION;
  const cw = (x1 - x0) / COLS;
  const ch = (y1 - y0) / rows;
  const nodes: GraphNode[] = [];
  for (let k = 0; k < count; k++) {
    const col = k % COLS;
    const row = Math.floor(k / COLS);
    const isHub = k === hub;
    const jx = isHub ? 0 : (rand() - 0.5) * 0.7;
    const jy = isHub ? 0 : (rand() - 0.5) * 0.7;
    nodes.push({
      x: x0 + (col + 0.5 + jx) * cw,
      y: y0 + (row + 0.5 + jy) * ch,
      hub: isHub,
      thumb: !isHub && thumbEvery > 0 && k % thumbEvery === 3,
      phase: rand() * Math.PI * 2,
      speed: 0.00018 + rand() * 0.0002,
      amp: 5 + rand() * 8,
    });
  }

  const dist = (a: GraphNode, b: GraphNode) => Math.hypot((a.x - b.x) * 1.78, a.y - b.y);
  const seen = new Set<string>();
  const edges: [number, number][] = [];
  const link = (i: number, j: number) => {
    const a = Math.min(i, j);
    const b = Math.max(i, j);
    const key = `${a}-${b}`;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    edges.push([a, b]);
  };
  const nearest = (i: number, n: number) =>
    nodes
      .map((o, j) => ({ j, d: j === i ? Infinity : dist(nodes[i]!, o) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, n)
      .map((p) => p.j);
  for (let i = 0; i < count; i++) for (const j of nearest(i, i === hub ? 4 : 2)) link(i, j);
  return { nodes, edges, hub };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Floating node graph near the top of the stage (a BeltLayer under the belt items). A hub node shows the
 * active section's title; some nodes carry small generated thumbnail cards (gradients, no images).
 *
 * - high: nodes drift slowly; redrawn at most every 33 ms.
 * - mid: a static snapshot, redrawn only when the active section (or the size) changes.
 * - low / static: hidden, no canvas.
 */
export function createNodes(layout: BeltLayout, opts: NodesOptions = {}): BeltLayer {
  const graph = buildNodeGraph(opts.count ?? 30, opts.seed ?? 7, opts.thumbEvery ?? 5);
  const dprCap = opts.dprCap ?? 1.5;
  const sectionOf = sectionIndexById(layout);
  const sections = layout.sections;
  const cols = sections.map((s) => parseColor(s.color));

  const root = document.createElement("div");
  root.className = "belt-nodes";
  root.setAttribute("aria-hidden", "true");
  root.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  let canvas: HTMLCanvasElement | null = null;
  let g: CanvasRenderingContext2D | null = null;
  let grads: CanvasGradient[] = [];
  let tier: Tier | null = null;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let dirty = true;
  let section = 0;
  let drawnSection = -1;
  let lastDraw = -1e9;

  const removeCanvas = () => {
    if (!canvas) return;
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
    canvas = null;
    g = null;
    grads = [];
  };

  const ensureCanvas = (): boolean => {
    if (canvas) return true;
    const c = document.createElement("canvas");
    c.className = "belt-nodes-canvas";
    c.style.cssText = "position:absolute;left:0;top:0;width:100%;height:40%";
    const c2d = c.getContext("2d");
    if (!c2d) return false;
    canvas = c;
    g = c2d;
    // One card gradient per section, built at the origin; each card is drawn after a translate.
    grads = cols.map((col) => {
      const gr = c2d.createLinearGradient(0, 0, CARD_W, CARD_H);
      gr.addColorStop(0, rgbCss(shadeRgb(col, 0.3)));
      gr.addColorStop(1, rgbCss(shadeRgb(col, -0.35)));
      return gr;
    });
    root.append(c);
    return true;
  };

  const applyTier = (t: Tier) => {
    tier = t;
    dirty = true;
    drawnSection = -1;
    W = 0;
    const show = (t === "high" || t === "mid") && ensureCanvas();
    if (!show) removeCanvas();
    root.style.display = show ? "block" : "none";
  };

  const resize = (w: number, h: number) => {
    W = w;
    H = h;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    if (canvas && g) {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * 0.4 * dpr));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    dirty = true;
  };

  const draw = (now: number, animate: boolean) => {
    if (!g) return;
    g.clearRect(0, 0, W, H * 0.4);
    const n = graph.nodes.length;
    const xs: number[] = new Array(n);
    const ys: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const nd = graph.nodes[i]!;
      let x = nd.x * W;
      let y = nd.y * H;
      if (animate && !nd.hub) {
        x += Math.cos(now * nd.speed + nd.phase) * nd.amp;
        y += Math.sin(now * nd.speed * 0.8 + nd.phase * 1.3) * nd.amp;
      }
      xs[i] = x;
      ys[i] = y;
    }

    g.beginPath();
    for (const [a, b] of graph.edges) {
      g.moveTo(xs[a]!, ys[a]!);
      g.lineTo(xs[b]!, ys[b]!);
    }
    g.strokeStyle = "rgba(150,170,255,0.22)";
    g.lineWidth = 1;
    g.stroke();

    g.beginPath();
    for (let i = 0; i < n; i++) {
      const nd = graph.nodes[i]!;
      if (nd.hub) continue;
      const r = nd.thumb ? 3.5 : 2.5;
      g.moveTo(xs[i]! + r, ys[i]!);
      g.arc(xs[i]!, ys[i]!, r, 0, Math.PI * 2);
    }
    g.fillStyle = "rgba(190,205,255,0.85)";
    g.fill();

    let card = 0;
    for (let i = 0; i < n; i++) {
      if (!graph.nodes[i]!.thumb) continue;
      const gr = grads[card % Math.max(1, grads.length)];
      card++;
      g.save();
      g.translate(xs[i]! + 10, ys[i]! - CARD_H - 6);
      g.beginPath();
      roundRect(g, 0, 0, CARD_W, CARD_H, 4);
      if (gr) {
        g.fillStyle = gr;
        g.globalAlpha = 0.85;
        g.fill();
      }
      g.globalAlpha = 1;
      g.strokeStyle = "rgba(255,255,255,0.35)";
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.fillRect(6, 8, CARD_W - 18, 3);
      g.fillRect(6, 15, CARD_W - 26, 3);
      g.restore();
    }

    const hx = xs[graph.hub]!;
    const hy = ys[graph.hub]!;
    const hc = cols[section] ?? [96, 130, 246];
    const css = rgbCss(hc);
    g.beginPath();
    g.arc(hx, hy, 10, 0, Math.PI * 2);
    g.strokeStyle = css;
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    g.arc(hx, hy, 4.5, 0, Math.PI * 2);
    g.fillStyle = css;
    g.fill();
    g.textBaseline = "alphabetic";
    g.font = "700 9px system-ui, sans-serif";
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.fillText(`SECTION ${String(section + 1).padStart(2, "0")}`, hx + 18, hy - 5);
    g.font = "700 15px system-ui, sans-serif";
    g.fillStyle = "rgba(255,255,255,0.92)";
    g.fillText((sections[section]?.title ?? "").toUpperCase(), hx + 18, hy + 11);
  };

  return {
    el: root,
    update(ctx: BeltContext) {
      const t = ctx.frame.tier;
      if (t !== tier) applyTier(t);
      if (!canvas) return;
      if (ctx.W !== W || ctx.H !== H || Math.min(window.devicePixelRatio || 1, dprCap) !== dpr) {
        if (ctx.W === 0 || ctx.H === 0) return;
        resize(ctx.W, ctx.H);
      }
      const id = ctx.frame.activeId;
      const si = id === null ? undefined : sectionOf.get(id);
      if (si !== undefined) section = si;
      const changed = section !== drawnSection;

      if (t === "mid") {
        if (!dirty && !changed) return;
        dirty = false;
        drawnSection = section;
        draw(0, false);
        return;
      }
      if (!dirty && !changed && ctx.now - lastDraw < THROTTLE_MS) return;
      dirty = false;
      drawnSection = section;
      lastDraw = ctx.now;
      draw(ctx.now, true);
    },
    destroy() {
      removeCanvas();
      root.remove();
    },
  };
}
