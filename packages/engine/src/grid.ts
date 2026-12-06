import type { BeltContext, BeltLayer } from "./index";
import { project, type ProjectionConfig } from "./projection";
import type { Tier } from "./tier";

export interface GridOptions {
  /** Lines that run into the distance on the high tier (made odd, so one sits at x = 0). Default 29. */
  cols?: number;
  /** Lines across the floor on the high tier. Default 26. */
  rows?: number;
  /** Largest pull toward the pointer in px. Default 56. */
  strength?: number;
  /** Pull radius in px (the sigma of the falloff). Default 0.24 * min(W, H). */
  sigma?: number;
  /** How far the floor slides toward the camera over the whole scroll, in world units. Default 1800. */
  scroll?: number;
  /** Line color (any CSS color; alpha comes from the per-segment buckets). Default white. */
  color?: string;
  /** Cap on the canvas pixel ratio. Default 1.5. */
  dprCap?: number;
}

/** The floor is a plane below the belt (the belt lies at y = 0), drawn with the same projection as the belt. */
const FLOOR_Y = -90;
/** Nearest floor row in world z; the camera sits at z = 700. */
const Z_NEAR = 520;
const STEP = 150;
const MID_COLS = 15;
const MID_ROWS = 13;
const MID_STEP = 300;
/** Per-segment alpha is quantised into NA levels and the width into NW levels, so a frame is at most NA * NW strokes. */
const NA = 8;
const NW = 3;
const A_MINOR = 0.1;
const A_MAJOR = 0.24;
const A_BOOST = 0.4;
const A_MAX = 0.64;
/** Line widths in device pixels, so the hairlines stay one device pixel at any pixel ratio. */
const WIDTHS = [1, 1.7, 2.6];
/** Time constants in ms. */
const POINTER_TAU = 110;
const ENGAGE_TAU = 260;
const IDLE_ENGAGE = 0.55;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Row `k` (0 = nearest) of the floor when it has slid `offset` world units toward the camera.
 * A line keeps its id `m` while it moves, so every 5th line stays the bright one. `fade` is 0 at the
 * near edge (a line is born invisible) and eases to 0 again toward the far end.
 */
export function floorRow(k: number, offset: number, step: number, nr: number): { z: number; major: boolean; fade: number } {
  const m = Math.ceil((offset - Z_NEAR) / step) + k;
  const z = offset - m * step;
  const u = (Z_NEAR - z) / (nr * step);
  return { z, major: (((m % 5) + 5) % 5) === 0, fade: smooth(0, (1.5 * step) / (nr * step), u) * (1 - smooth(0.55, 1, u)) };
}

interface Topo {
  nc: number;
  nr: number;
  nseg: number;
  segA: Int32Array;
  segB: Int32Array;
  /** Row of the segment (its start row for a column segment). */
  segRow: Int16Array;
  /** Column of a column segment, -1 for a row segment. */
  segCol: Int16Array;
  bucket: Uint8Array;
  order: Int32Array;
}

function buildTopo(nc: number, nr: number): Topo {
  const nseg = nr * (nc - 1) + nc * (nr - 1);
  const t: Topo = {
    nc,
    nr,
    nseg,
    segA: new Int32Array(nseg),
    segB: new Int32Array(nseg),
    segRow: new Int16Array(nseg),
    segCol: new Int16Array(nseg),
    bucket: new Uint8Array(nseg),
    order: new Int32Array(nseg),
  };
  let s = 0;
  for (let k = 0; k < nr; k++) {
    for (let i = 0; i < nc - 1; i++, s++) {
      t.segA[s] = k * nc + i;
      t.segB[s] = k * nc + i + 1;
      t.segRow[s] = k;
      t.segCol[s] = -1;
    }
  }
  for (let i = 0; i < nc; i++) {
    for (let k = 0; k < nr - 1; k++, s++) {
      t.segA[s] = k * nc + i;
      t.segB[s] = (k + 1) * nc + i;
      t.segRow[s] = k;
      t.segCol[s] = i;
    }
  }
  return t;
}

/**
 * Pull of a vertex toward the pointer, in px: strength * exp(-r^2 / sigma^2), never more than 90% of
 * the distance r so a vertex cannot overshoot the pointer.
 */
export function gridPull(r: number, strength: number, sigma: number): number {
  if (r <= 0 || sigma <= 0) return 0;
  return Math.min(r * 0.9, strength * Math.exp(-(r * r) / (sigma * sigma)));
}

/** Slow idle path for touch devices without a touch: a Lissajous curve over the stage. Writes [x, y] into `out`. */
export function driftPoint(timeMs: number, W: number, H: number, out: number[]): void {
  out[0] = W * (0.5 + 0.28 * Math.sin(timeMs * 0.00021));
  out[1] = H * (0.45 + 0.22 * Math.sin(timeMs * 0.00033 + 1));
}

const lerpK = (dt: number, tau: number) => 1 - Math.exp(-Math.max(dt, 0) / tau);

/**
 * Background floor grid that bends toward the pointer, like gravity. A BeltLayer with `behind: true`.
 *
 * The grid is a plane below the belt drawn with the shared projection, so its lines recede toward the
 * belt's vanishing point. Hairlines are one device pixel wide and every 5th line is brighter. Alpha and
 * width are set per segment in a few buckets (edge fade, depth fade, nearness to the pointer), never
 * with gradients, glow or blur.
 *
 * - high: ~29 x 26 floor on a 2D canvas, pulled toward a lerped pointer, sliding slowly with progress.
 * - mid: a coarser floor drawn once per resize, no pointer, no sliding.
 * - low: no canvas; a thin ring outline that follows the pointer, moved with transform only.
 * - static: nothing.
 *
 * The layer redraws only when something changed (pointer, progress, size, tier). Touch devices
 * ((hover: hover) false) use the touch point while touching and a slow idle drift otherwise.
 */
export function createGrid(opts: GridOptions = {}): BeltLayer {
  const topoHigh = buildTopo((opts.cols ?? 29) | 1, opts.rows ?? 26);
  const topoMid = buildTopo(MID_COLS, MID_ROWS);
  const strengthBase = opts.strength ?? 56;
  const scroll = opts.scroll ?? 1800;
  const color = opts.color ?? "#ffffff";
  const dprCap = opts.dprCap ?? 1.5;

  const root = document.createElement("div");
  root.className = "belt-grid";
  root.setAttribute("aria-hidden", "true");
  root.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const ring = document.createElement("div");
  ring.className = "belt-grid-ring";
  ring.style.cssText =
    "position:absolute;left:0;top:0;display:none;box-sizing:border-box;border-radius:50%;border:1px solid rgba(255,255,255,0.45);will-change:transform";
  root.append(ring);

  let canvas: HTMLCanvasElement | null = null;
  let g: CanvasRenderingContext2D | null = null;
  let tier: Tier | null = null;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let ox = 0;
  let oy = 0;
  let dirty = true;
  let lastProgress = -1;
  let proj: ProjectionConfig | null = null;
  // Scratch buffers, grown once to the biggest mesh and reused every frame.
  let pos = new Float32Array(0);
  let ok = new Uint8Array(0);
  let rowFade = new Float32Array(0);
  let rowMajor = new Uint8Array(0);
  const counts = new Int32Array(NA * NW);
  const starts = new Int32Array(NA * NW);
  const wp: [number, number, number] = [0, FLOOR_Y, 0];

  // Pointer state (stage coordinates). Listeners only store numbers; no layout reads in handlers.
  let tx = 0;
  let ty = 0;
  let px = 0;
  let py = 0;
  let engage = 0;
  let inside = false;
  let touching = false;
  let seeded = false;
  const hoverMq = typeof matchMedia === "function" ? matchMedia("(hover: hover)") : null;
  let touchMode = hoverMq ? !hoverMq.matches : false;
  const drift = [0, 0];

  const seed = (x: number, y: number) => {
    tx = x - ox;
    ty = y - oy;
    if (!seeded) {
      seeded = true;
      px = tx;
      py = ty;
    }
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    inside = true;
    seed(e.clientX, e.clientY);
  };
  const onLeave = () => {
    inside = false;
  };
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touching = true;
    seed(t.clientX, t.clientY);
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 0) touching = false;
  };
  const onMq = () => {
    touchMode = hoverMq ? !hoverMq.matches : false;
    dirty = true;
  };
  const passive = { passive: true } as const;
  window.addEventListener("pointermove", onPointer, passive);
  window.addEventListener("blur", onLeave);
  document.documentElement.addEventListener("mouseleave", onLeave);
  window.addEventListener("touchstart", onTouch, passive);
  window.addEventListener("touchmove", onTouch, passive);
  window.addEventListener("touchend", onTouchEnd, passive);
  window.addEventListener("touchcancel", onTouchEnd, passive);
  if (hoverMq?.addEventListener) hoverMq.addEventListener("change", onMq);

  const removeCanvas = () => {
    if (!canvas) return;
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
    canvas = null;
    g = null;
  };

  const ensureCanvas = (): boolean => {
    if (canvas) return true;
    const c = document.createElement("canvas");
    c.className = "belt-grid-canvas";
    c.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
    const c2d = c.getContext("2d");
    if (!c2d) return false;
    canvas = c;
    g = c2d;
    root.insertBefore(c, ring);
    return true;
  };

  const applyTier = (t: Tier) => {
    tier = t;
    dirty = true;
    W = 0; // force a size pass
    root.style.display = t === "static" ? "none" : "block";
    const wantCanvas = (t === "high" || t === "mid") && ensureCanvas();
    if (!wantCanvas) removeCanvas();
    ring.style.display = t === "low" || ((t === "high" || t === "mid") && !canvas) ? "block" : "none";
  };

  const resize = (w: number, h: number) => {
    W = w;
    H = h;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    if (canvas && g) {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const d = Math.round(Math.min(w, h) * 0.26);
    ring.style.width = `${d}px`;
    ring.style.height = `${d}px`;
    // Stage origin in viewport px, read once per resize (the stage is sticky at the top of the viewport).
    const r = root.getBoundingClientRect();
    ox = r.left;
    oy = r.top;
    if (!seeded) {
      // Before any pointer: rest at the upper middle so the low-tier ring has a sensible home.
      px = tx = w * 0.5;
      py = ty = h * 0.4;
    }
    dirty = true;
  };

  /** Move the lerped pointer and the engagement toward their targets. Returns true if either moved. */
  const stepPointer = (ctx: BeltContext): boolean => {
    let wantX = tx;
    let wantY = ty;
    let want: number;
    if (touching) {
      want = 1;
    } else if (touchMode) {
      driftPoint(ctx.now, W, H, drift);
      wantX = drift[0]!;
      wantY = drift[1]!;
      want = IDLE_ENGAGE;
      if (!seeded) {
        px = wantX;
        py = wantY;
        seeded = true;
      }
    } else {
      want = inside && seeded ? 1 : 0;
    }
    const kp = lerpK(ctx.dt, POINTER_TAU);
    const ke = lerpK(ctx.dt, ENGAGE_TAU);
    const nx = px + (wantX - px) * kp;
    const ny = py + (wantY - py) * kp;
    const ne = engage + (want - engage) * ke;
    const moved = Math.abs(nx - px) > 0.05 || Math.abs(ny - py) > 0.05 || Math.abs(ne - engage) > 0.002;
    px = Math.abs(wantX - nx) < 0.2 ? wantX : nx;
    py = Math.abs(wantY - ny) < 0.2 ? wantY : ny;
    engage = Math.abs(want - ne) < 0.004 ? want : ne;
    return moved;
  };

  /** Draw the floor: project every vertex, pull it toward the pointer, then stroke the segments bucket by bucket. */
  const draw = (t: Topo, step: number, offset: number, withPull: boolean) => {
    if (!g || !proj) return;
    const { nc, nr, nseg, segA, segB, segRow, segCol, bucket, order } = t;
    if (pos.length < nc * nr * 2) {
      pos = new Float32Array(nc * nr * 2);
      ok = new Uint8Array(nc * nr);
      rowFade = new Float32Array(nr);
      rowMajor = new Uint8Array(nr);
    }
    const half = (nc - 1) / 2;
    const sigma = opts.sigma ?? 0.24 * Math.min(W, H);
    const s2 = sigma * sigma;
    const strength = strengthBase * engage;
    const pull = withPull && strength > 0.01;

    for (let k = 0; k < nr; k++) {
      const row = floorRow(k, offset, step, nr);
      rowFade[k] = row.fade;
      rowMajor[k] = row.major ? 1 : 0;
      wp[2] = row.z;
      for (let i = 0; i < nc; i++) {
        const v = k * nc + i;
        wp[0] = (i - half) * step;
        const p = project(wp, proj);
        if (!p) {
          ok[v] = 0;
          continue;
        }
        ok[v] = 1;
        let x = p.x;
        // Snap to the middle of a device pixel row so the horizontal lines are one crisp pixel.
        let y = (Math.floor(p.y * dpr) + 0.5) / dpr;
        if (pull) {
          const dx = px - x;
          const dy = py - y;
          const r = Math.sqrt(dx * dx + dy * dy);
          const a = gridPull(r, strength, sigma);
          if (a > 0) {
            x += (dx / r) * a;
            y += (dy / r) * a;
          }
        }
        pos[v * 2] = x;
        pos[v * 2 + 1] = y;
      }
    }

    // Edge fade: segments fade out over the outer band of the stage, per segment alpha, not a gradient.
    const band = 0.12 * Math.min(W, H);
    counts.fill(0);
    for (let s = 0; s < nseg; s++) {
      const a = segA[s]!;
      const b = segB[s]!;
      if (!ok[a] || !ok[b]) {
        bucket[s] = 255;
        continue;
      }
      const k = segRow[s]!;
      const col = segCol[s]!;
      const ax = pos[a * 2]!;
      const ay = pos[a * 2 + 1]!;
      const bx = pos[b * 2]!;
      const by = pos[b * 2 + 1]!;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      let fade = col < 0 ? rowFade[k]! : (rowFade[k]! + rowFade[k + 1]!) / 2;
      fade *= smooth(0, band, Math.min(mx, W - mx, my, H - my));
      if (fade < 0.02) {
        bucket[s] = 255;
        continue;
      }
      const major = col < 0 ? rowMajor[k] === 1 : (((col - half) % 5) + 5) % 5 === 0;
      let boost = 0;
      if (pull) {
        const dx = mx - px;
        const dy = my - py;
        boost = engage * Math.exp(-(dx * dx + dy * dy) / s2);
      }
      const alpha = fade * ((major ? A_MAJOR : A_MINOR) + A_BOOST * boost);
      const al = Math.min(NA - 1, Math.max(0, Math.round((alpha / A_MAX) * NA) - 1));
      const wl = boost < 0.12 ? 0 : boost < 0.5 ? 1 : 2;
      const bk = wl * NA + al;
      bucket[s] = bk;
      counts[bk]!++;
    }

    // Counting sort by bucket, then one stroke per non-empty bucket.
    let acc = 0;
    for (let b = 0; b < NA * NW; b++) {
      starts[b] = acc;
      acc += counts[b]!;
    }
    for (let s = 0; s < nseg; s++) {
      const bk = bucket[s]!;
      if (bk !== 255) order[starts[bk]!++] = s;
    }
    g.clearRect(0, 0, W, H);
    g.strokeStyle = color;
    let at = 0;
    for (let b = 0; b < NA * NW; b++) {
      const n = counts[b]!;
      if (n === 0) continue;
      g.globalAlpha = (((b % NA) + 1) / NA) * A_MAX;
      g.lineWidth = WIDTHS[Math.floor(b / NA)]! / dpr;
      g.beginPath();
      for (let j = at; j < at + n; j++) {
        const s = order[j]!;
        const a = segA[s]!;
        const c = segB[s]!;
        g.moveTo(pos[a * 2]!, pos[a * 2 + 1]!);
        g.lineTo(pos[c * 2]!, pos[c * 2 + 1]!);
      }
      g.stroke();
      at += n;
    }
    g.globalAlpha = 1;
  };

  let ringT = "";
  const moveRing = (x: number, y: number) => {
    const d = Math.round(Math.min(W, H) * 0.26);
    const t = `translate3d(${(x - d / 2).toFixed(1)}px,${(y - d / 2).toFixed(1)}px,0)`;
    if (t !== ringT) {
      ringT = t;
      ring.style.transform = t;
    }
  };

  return {
    el: root,
    behind: true,
    update(ctx: BeltContext) {
      const t = ctx.frame.tier;
      if (t !== tier) applyTier(t);
      if (t === "static") return;
      proj = ctx.proj;
      if (ctx.W !== W || ctx.H !== H || Math.min(window.devicePixelRatio || 1, dprCap) !== dpr) {
        if (ctx.W === 0 || ctx.H === 0) return;
        resize(ctx.W, ctx.H);
      }

      if (t === "mid" && canvas) {
        if (dirty) {
          dirty = false;
          draw(topoMid, MID_STEP, 0, false);
        }
        return;
      }

      const moved = stepPointer(ctx);
      if (!canvas) {
        // low tier (or no 2D context): the ring follows the pointer with transform only
        if (moved || dirty) {
          dirty = false;
          moveRing(px, py);
          ring.style.opacity = String(Math.round(Math.max(engage, 0.25) * 100) / 100);
        }
        return;
      }

      const progressMoved = Math.abs(ctx.progress - lastProgress) > 0.0004;
      if (!moved && !progressMoved && !dirty) return;
      dirty = false;
      lastProgress = ctx.progress;
      draw(topoHigh, STEP, ctx.progress * scroll, true);
    },
    destroy() {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("blur", onLeave);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      hoverMq?.removeEventListener?.("change", onMq);
      removeCanvas();
      ring.remove();
      root.remove();
    },
  };
}
