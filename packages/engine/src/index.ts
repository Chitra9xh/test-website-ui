import { DEFAULT_PATH, pathAt, pathLength, type PathConfig } from "./path";
import { DEFAULT_PROJECTION, project, type ProjectionConfig } from "./projection";
import { rectToQuad, toMatrix3d, type Quad } from "./homography";
import { createRibbon, type RibbonTint } from "./ribbon";
import { createScroll } from "./scroll";
import { createLoop } from "./loop";
import { createTierController, type Tier } from "./tier";
import { billboardWeight, DEFAULT_BILLBOARD, fadeAt, type BillboardConfig } from "./panels";
import { DEFAULT_FOCUS, DEFAULT_SPACING } from "./sections";

export { pathAt, pathLength, DEFAULT_PATH } from "./path";
export type { PathConfig, PathSample, Vec3 } from "./path";
export { project, DEFAULT_PROJECTION } from "./projection";
export type { ProjectionConfig, Projected } from "./projection";
export { homography, rectToQuad, applyHomography, toMatrix3d } from "./homography";
export type { Mat3, Pt, Quad } from "./homography";
export type { Tier } from "./tier";
export { layoutSections, pathPosition, createSectionColors, createTint, parseColor, mixRgb, shadeRgb, rgbCss, smoothstep, DEFAULT_FOCUS, DEFAULT_SPACING } from "./sections";
export type { SectionConfig, PanelConfig, LayoutOptions, LayoutEntry, BeltLayout, Rgb } from "./sections";
export { createPanels, billboardWeight, fadeAt, posterGradient, posterDataUri, DEFAULT_BILLBOARD } from "./panels";
export type { PanelsHandle, BillboardConfig } from "./panels";
export type { RibbonTint } from "./ribbon";
export { createRuler } from "./ruler";
export type { RulerOptions } from "./ruler";
export { createCallouts } from "./callouts";
export type { CalloutOptions } from "./callouts";
export { createNav, sectionIndexById, navDotY, stepSpring, connectorPath } from "./nav";
export type { NavLayer, NavOptions, Spring } from "./nav";
export { createGrid, gridPull, driftPoint } from "./grid";
export type { GridOptions } from "./grid";
export { createNodes, buildNodeGraph, NODE_REGION } from "./nodes";
export type { NodesOptions, NodeGraph, GraphNode } from "./nodes";
export { createDecor, iso, isoBox, arcPath, torusPath } from "./decor";
export type { DecorOptions } from "./decor";

/** Hard cap on items rendered per frame. */
const MAX_ACTIVE = 12;

export interface BeltItem {
  id: string;
  el: HTMLElement;
  /** Element size in CSS px (the rect the homography starts from). Default 260 x 160. */
  w?: number;
  h?: number;
  /** Sideways offset in belt widths (-0.5..0.5). Default 0. */
  lateral?: number;
  /** Length along the belt in world units at scale 1. Default 150. */
  length?: number;
  /** Position along the belt in spacing units; larger = nearer. Default: array index. Item sits at s = focus - slot*spacing + progress*span. */
  slot?: number;
  /** Width as a fraction of belt width. Default: config.itemWidth. */
  widthFrac?: number;
  /** Lift and tilt toward the camera near the focus (needs config.billboard). Default false. */
  billboard?: boolean;
}

export interface BeltConfig {
  items: BeltItem[];
  path?: Partial<PathConfig>;
  projection?: Partial<ProjectionConfig>;
  /** Scroll distance in viewport heights. Default 6. */
  scrollScreens?: number;
  /** Lerp time constant in ms. Default 90. */
  smoothing?: number;
  /** Belt distance between neighbouring items, in path units 0..1. Default 0.075. */
  spacing?: number;
  /** Path position where the active item sits. Default 0.45. */
  focus?: number;
  /** Item width as a fraction of belt width. Default 0.7. */
  itemWidth?: number;
  /** Billboard lift for items with billboard: true. Omit to keep every item flat on the belt. */
  billboard?: Partial<BillboardConfig>;
  /** Distance fade [start, end] in path units: opacity 1 up to start, 0 at end. Omit for no fade. */
  fade?: [number, number];
  /** Belt color along the path (e.g. createTint(layout)). Omit for the default blue-violet gradient. */
  ribbonTint?: RibbonTint;
  layers?: BeltLayer[];
  /** Vanishing/origin point as fractions of stage [x, y]. Default [0.5, 0.8]. */
  center?: [number, number];
  /** Ribbon polyline samples. Default 48. */
  ribbonSamples?: number;
  tier?: Tier;
  debug?: boolean;
}

export interface BeltAnchor {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
}

export interface BeltFrame {
  progress: number;
  activeId: string | null;
  tier: Tier;
  /** Item id -> screen-space position from the projection. The object is reused every frame. */
  anchors: Record<string, BeltAnchor>;
}

export interface BeltContext {
  progress: number;
  /** Stage size in CSS px. */
  W: number;
  H: number;
  path: PathConfig;
  /** Live projection (focal length and origin already scaled for the stage). Do not mutate. */
  proj: ProjectionConfig;
  frame: BeltFrame;
  /** Timestamp of this frame in ms (the rAF time), for layers that animate on their own. */
  now: number;
  /** Time since the previous frame in ms, clamped to 100. */
  dt: number;
  /** Item id -> [x0,y0,x1,y1,x2,y2,x3,y3] screen corners (tl, tr, br, bl). Reused every frame; valid while frame.anchors[id].visible. */
  quads: Record<string, number[]>;
  /** Path position of a slot at the current progress. */
  sOf(slot: number): number;
  /** Slot at path position s at the current progress. */
  slotOf(s: number): number;
  /** Distance fade 0..1 at path position s (1 when no fade is configured). */
  fade(s: number): number;
}

/** Extra layer drawn on the stage from the shared projection (ruler, callouts). Not a belt item. */
export interface BeltLayer {
  el: Element;
  /** Paint below the ribbon (backgrounds). Wins over `above`. */
  behind?: boolean;
  /** Paint above the belt items (default: below them, above the ribbon). */
  above?: boolean;
  update(ctx: BeltContext): void;
  destroy?(): void;
}

/** Per-frame cost of all layer update() calls, measured only while debug is on. */
export interface BeltTiming {
  frames: number;
  lastMs: number;
  avgMs: number;
  maxMs: number;
}

export interface BeltHandle {
  subscribe(cb: (frame: BeltFrame) => void): () => void;
  /** Scroll the belt so item `id` is focused. `instant` skips the smooth scroll (used for deep links). */
  scrollToItem(id: string, opts?: { instant?: boolean }): void;
  setTier(tier: Tier): void;
  /** Additive helper: draw the centerline and sample points. */
  setDebug(on: boolean): void;
  /** Additive: layer update time per frame (measured while debug is on). */
  getTiming(): BeltTiming;
  resetTiming(): void;
  destroy(): void;
}

export function createBelt(root: HTMLElement, config: BeltConfig): BeltHandle {
  const items = config.items;
  const n = items.length;
  const pathCfg: PathConfig = { ...DEFAULT_PATH, ...config.path };
  const projBase: ProjectionConfig = { ...DEFAULT_PROJECTION, ...config.projection };
  const proj: ProjectionConfig = { ...projBase };
  const spacing = config.spacing ?? DEFAULT_SPACING;
  const focus = config.focus ?? DEFAULT_FOCUS;
  const itemWidth = config.itemWidth ?? 0.7;
  const center = config.center ?? [0.5, 0.8];
  const slots = items.map((it, i) => it.slot ?? i);
  const span = Math.max(1, ...slots) * spacing;
  const bb: BillboardConfig | null = config.billboard ? { ...DEFAULT_BILLBOARD, ...config.billboard } : null;
  const fade = config.fade;
  const straightEnd = pathCfg.segmentLength / pathLength(pathCfg);

  // DOM: sticky stage + tall spacer (native scroll only)
  const stage = document.createElement("div");
  stage.className = "belt-stage";
  stage.style.cssText = "position:sticky;top:0;height:100vh;height:100dvh;overflow:hidden";
  const spacer = document.createElement("div");
  spacer.className = "belt-spacer";
  spacer.setAttribute("aria-hidden", "true");
  spacer.style.height = `${(config.scrollScreens ?? 6) * 100}vh`;

  const ribbon = createRibbon(config.ribbonSamples ?? 48, config.ribbonTint);
  ribbon.setDebug(!!config.debug);
  const layers = config.layers ?? [];
  for (const l of layers) if (l.behind) stage.append(l.el);
  stage.append(ribbon.svg);
  for (const l of layers) if (!l.above && !l.behind) stage.append(l.el);

  const state = items.map((it) => {
    const w = it.w ?? 260;
    const h = it.h ?? 160;
    const s = it.el.style;
    s.position = "absolute";
    s.left = "0";
    s.top = "0";
    s.width = `${w}px`;
    s.height = `${h}px`;
    s.transformOrigin = "0 0";
    s.willChange = "transform";
    s.visibility = "hidden";
    stage.append(it.el);
    return { w, h, shown: false, op: 1 };
  });
  for (const l of layers) if (l.above && !l.behind) stage.append(l.el);
  root.append(stage, spacer);

  const tier = createTierController(config.tier);
  const scroll = createScroll(root, stage, config.smoothing ?? 90);
  const loop = createLoop();
  const subs = new Set<(f: BeltFrame) => void>();
  const anchors: Record<string, BeltAnchor> = {};
  for (const it of items) anchors[it.id] = { x: 0, y: 0, depth: 0, visible: false };
  const frame: BeltFrame = { progress: 0, activeId: null, tier: tier.get(), anchors };
  const quads: Record<string, number[]> = {};
  for (const it of items) quads[it.id] = [0, 0, 0, 0, 0, 0, 0, 0];
  const ctx: BeltContext = {
    progress: 0,
    W: 0,
    H: 0,
    path: pathCfg,
    proj,
    frame,
    now: 0,
    dt: 16,
    quads,
    sOf: (slot) => focus - slot * spacing + ctx.progress * span,
    slotOf: (s) => (focus - s + ctx.progress * span) / spacing,
    fade: (s) => (fade ? fadeAt(s, fade[0], fade[1]) : 1),
  };

  let timingOn = !!config.debug;
  const timing = { frames: 0, total: 0, last: 0, max: 0 };

  let W = 0;
  let H = 0;
  let viewDirty = true;
  const markView = () => {
    viewDirty = true;
  };
  window.addEventListener("resize", markView);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(markView) : null;
  ro?.observe(stage);

  const sigmaOf = (i: number, progress: number) => focus - slots[i]! * spacing + progress * span;
  const cand: number[] = [];

  const render = (progress: number, now: number, dt: number) => {
    if (viewDirty) {
      viewDirty = false;
      W = stage.clientWidth;
      H = stage.clientHeight;
      proj.cx = W * center[0];
      proj.cy = H * center[1];
      proj.focalLength = projBase.focalLength * Math.min(1, W / 1100);
    }
    ribbon.update(pathCfg, proj, progress);

    // choose at most MAX_ACTIVE items inside the visible window
    cand.length = 0;
    for (let i = 0; i < n; i++) {
      const s = sigmaOf(i, progress);
      if (s >= -0.02 && s <= 1) cand.push(i);
    }
    if (cand.length > MAX_ACTIVE) {
      cand.sort((a, b) => Math.abs(sigmaOf(a, progress) - focus) - Math.abs(sigmaOf(b, progress) - focus));
      cand.length = MAX_ACTIVE;
    }

    let best = Infinity;
    let activeId: string | null = null;
    const live = new Set<number>(cand);
    for (let i = 0; i < n; i++) {
      const it = items[i]!;
      const st = state[i]!;
      const a = anchors[it.id]!;
      let ok = false;
      if (live.has(i)) {
        const sg = sigmaOf(i, progress);
        const op = fade ? fadeAt(sg, fade[0], fade[1]) : 1;
        const q = pathAt(sg, pathCfg);
        const hw = (q.width * (it.widthFrac ?? itemWidth)) / 2;
        const hl = ((it.length ?? 150) * q.scale) / 2;
        const off = (it.lateral ?? 0) * q.width;
        let cx = q.p[0] + q.right[0] * off;
        let cy = q.p[1] + q.right[1] * off;
        let cz = q.p[2] + q.right[2] * off;
        let tx = q.tangent[0];
        let ty = q.tangent[1];
        let tz = q.tangent[2];
        // Billboard: weight peaks at the focus on the straight section. Rotate the panel about
        // the across-belt axis toward the camera, and lift/pull it off the belt.
        const bw = bb && it.billboard ? billboardWeight(sg, focus, bb.reach, straightEnd) : 0;
        if (bw > 0 && bb) {
          const th = (bw * bb.tilt * Math.PI) / 180;
          const ct = Math.cos(th);
          const st = Math.sin(th);
          tx = q.tangent[0] * ct + q.normal[0] * st;
          ty = q.tangent[1] * ct + q.normal[1] * st;
          tz = q.tangent[2] * ct + q.normal[2] * st;
          const lift = bw * bb.lift;
          const pull = bw * bb.pull;
          cx += q.normal[0] * lift - q.tangent[0] * pull;
          cy += q.normal[1] * lift - q.tangent[1] * pull;
          cz += q.normal[2] * lift - q.tangent[2] * pull;
        }
        const corner = (la: number, lr: number) =>
          project([cx + tx * la + q.right[0] * lr, cy + ty * la + q.right[1] * lr, cz + tz * la + q.right[2] * lr], proj);
        const tl = corner(hl, -hw);
        const tr = corner(hl, hw);
        const br = corner(-hl, hw);
        const bl = corner(-hl, -hw);
        const mid = project([cx, cy, cz], proj);
        if (op > 0 && tl && tr && br && bl && mid) {
          const quad: Quad = [[tl.x, tl.y], [tr.x, tr.y], [br.x, br.y], [bl.x, bl.y]];
          try {
            it.el.style.transform = toMatrix3d(rectToQuad(st.w, st.h, quad));
            ok = true;
            const qo = Math.round(op * 50) / 50;
            if (qo !== st.op) {
              st.op = qo;
              it.el.style.opacity = String(qo);
            }
            const qd = quads[it.id]!;
            qd[0] = tl.x;
            qd[1] = tl.y;
            qd[2] = tr.x;
            qd[3] = tr.y;
            qd[4] = br.x;
            qd[5] = br.y;
            qd[6] = bl.x;
            qd[7] = bl.y;
            a.x = mid.x;
            a.y = mid.y;
            a.depth = mid.depth;
            const d = Math.abs(sg - focus);
            if (d < best) {
              best = d;
              activeId = it.id;
            }
          } catch {
            ok = false;
          }
        }
      }
      a.visible = ok;
      if (ok !== st.shown) {
        st.shown = ok;
        it.el.style.visibility = ok ? "visible" : "hidden";
      }
    }

    frame.progress = progress;
    frame.activeId = activeId;
    frame.tier = tier.get();
    ctx.progress = progress;
    ctx.W = W;
    ctx.H = H;
    ctx.now = now;
    ctx.dt = dt;
    if (timingOn) {
      const t0 = performance.now();
      for (const l of layers) l.update(ctx);
      const d = performance.now() - t0;
      timing.frames++;
      timing.total += d;
      timing.last = d;
      if (d > timing.max) timing.max = d;
    } else {
      for (const l of layers) l.update(ctx);
    }
    subs.forEach((cb) => cb(frame));
  };

  loop.add((now, dt) => render(scroll.update(dt), now, dt));
  loop.observe(root);
  render(scroll.snap(), performance.now(), 16);
  loop.start();

  return {
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    scrollToItem(id, opts) {
      const i = items.findIndex((it) => it.id === id);
      if (i < 0) return;
      const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: scroll.scrollYFor((slots[i]! * spacing) / span), behavior: reduce || opts?.instant ? "auto" : "smooth" });
    },
    setTier(t) {
      tier.set(t);
    },
    setDebug(on) {
      ribbon.setDebug(on);
      timingOn = on;
    },
    getTiming() {
      return { frames: timing.frames, lastMs: timing.last, avgMs: timing.frames ? timing.total / timing.frames : 0, maxMs: timing.max };
    },
    resetTiming() {
      timing.frames = 0;
      timing.total = 0;
      timing.last = 0;
      timing.max = 0;
    },
    destroy() {
      loop.destroy();
      scroll.destroy();
      for (const l of layers) {
        l.destroy?.();
        l.el.remove();
      }
      ro?.disconnect();
      window.removeEventListener("resize", markView);
      subs.clear();
      stage.remove();
      spacer.remove();
    },
  };
}
