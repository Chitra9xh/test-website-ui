import type { BeltFrame, BeltItem } from "./index";
import { parseColor, rgbCss, shadeRgb, smoothstep, type BeltLayout, type PanelConfig, type SectionConfig } from "./sections";

/** DOM sizes in CSS px and belt lengths in world units. Placement itself comes from the shared projection. */
const PANEL_W = 300;
const PANEL_H = 180;
const PANEL_LENGTH = 190;
const TITLE_W = 500;
const TITLE_H = 200;
const TITLE_LENGTH = 200;
const TITLE_WIDTH_FRAC = 0.96;

export interface BillboardConfig {
  /** Max extra height along the belt normal, world units. */
  lift: number;
  /** Max extra pull toward the camera along the belt, world units. */
  pull: number;
  /** Max rotation toward the camera, degrees. */
  tilt: number;
  /** Half-width of the weight bell around the focus, in path units. */
  reach: number;
}

export const DEFAULT_BILLBOARD: BillboardConfig = { lift: 100, pull: 40, tilt: 66, reach: 0.2 };

/**
 * Billboard weight 0..1 for path position s: 1 at the focus, easing to 0 at `reach`,
 * and forced to 0 after the straight section ends so the arc is never lifted.
 */
export function billboardWeight(s: number, focus: number, reach: number, straightEnd: number): number {
  const d = Math.abs(s - focus) / reach;
  if (d >= 1) return 0;
  const bell = smoothstep(1 - d);
  const fadeStart = straightEnd - 0.1;
  const mask = s >= straightEnd ? 0 : s <= fadeStart ? 1 : 1 - smoothstep((s - fadeStart) / 0.1);
  return bell * mask;
}

/**
 * Distance fade 0..1: 1 up to `start`, easing to 0 at `end` (far end of the belt),
 * plus a short ramp where items enter at the near end.
 */
export function fadeAt(s: number, start: number, end: number): number {
  const far = s <= start ? 1 : s >= end ? 0 : 1 - smoothstep((s - start) / (end - start));
  const near = s >= 0.03 ? 1 : s <= -0.02 ? 0 : (s + 0.02) / 0.05;
  return far * near;
}

/** Flat poster base color as a CSS color (the name is kept from the gradient version). */
export function posterGradient(color: string): string {
  return rgbCss(parseColor(color));
}

/** One flat geometric mark per variant: circle, triangle, stripes (repeats). */
function posterMark(variant: number, fill: string): string {
  switch (((variant % 3) + 3) % 3) {
    case 0:
      return `<circle cx="236" cy="90" r="46" fill="${fill}"/>`;
    case 1:
      return `<polygon points="190,150 244,34 298,150" fill="${fill}"/>`;
    default:
      return [0, 1, 2].map((k) => `<rect x="${176 + k * 44}" y="30" width="22" height="120" fill="${fill}"/>`).join("");
  }
}

/** The same flat poster (solid color plus one flat mark) as a data URI, for a CSS background or <video poster>. */
export function posterDataUri(color: string, variant = 0): string {
  const c = parseColor(color);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">` +
    `<rect width="320" height="180" fill="${rgbCss(c)}"/>${posterMark(variant, rgbCss(shadeRgb(c, -0.45)))}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

interface VideoView {
  id: string;
  el: HTMLElement;
  video: HTMLVideoElement | null;
  src: string | undefined;
  focused: boolean;
  onscreen: boolean;
  playing: boolean;
}

/** Static stacked text-shadow that fakes a flat extruded block letter (one solid color, no blur). Set once, never animated. */
function extrudeShadow(color: string): string {
  const solid = rgbCss(shadeRgb(parseColor(color), -0.35));
  const layers: string[] = [];
  for (let i = 1; i <= 8; i++) layers.push(`${i * 0.5}px ${i}px 0 ${solid}`);
  return layers.join(",");
}

function createTitleEl(section: SectionConfig): HTMLElement {
  const el = node("h2", "belt-title", section.title);
  el.dataset.section = section.id;
  // Text color comes from CSS (near-black reads on every section color); only the extrusion follows the section.
  el.style.textShadow = extrudeShadow(section.color);
  return el;
}

function createPanelEl(section: SectionConfig, panel: PanelConfig, variant: number): { el: HTMLElement; media: HTMLElement; video: HTMLVideoElement | null } {
  const el = node("article", "belt-panel");
  el.dataset.panel = panel.id;
  el.dataset.section = section.id;
  el.dataset.media = panel.media;

  const media = node("div", "belt-panel-media");
  media.style.backgroundColor = posterGradient(section.color);
  media.style.backgroundImage = `url("${posterDataUri(section.color, variant)}")`;
  media.style.backgroundSize = "cover";
  let video: HTMLVideoElement | null = null;
  if (panel.media === "video") {
    media.append(node("span", "belt-panel-bar"), node("span", "belt-panel-badge", "VIDEO"));
    if (panel.videoSrc) {
      video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.preload = "none";
      video.poster = posterDataUri(section.color, variant);
      video.setAttribute("playsinline", "");
      video.setAttribute("aria-hidden", "true");
      media.prepend(video);
    }
  }

  const link = node("a", "belt-panel-link", panel.link.label);
  link.href = panel.link.href;
  el.append(media, node("h3", "belt-panel-title", panel.title), node("p", "belt-panel-text", panel.text), link);
  return { el, media, video };
}

export interface PanelsHandle {
  /** Belt items in far-to-near order, ready for createBelt({ items }). */
  items: BeltItem[];
  /** Call from belt.subscribe: only the focused video panel plays. */
  onFrame(frame: BeltFrame): void;
  destroy(): void;
}

export function createPanels(layout: BeltLayout): PanelsHandle {
  const items: BeltItem[] = [];
  const views = new Map<string, VideoView>();
  const byMedia = new Map<Element, VideoView>();

  const apply = (v: VideoView) => {
    const want = v.focused && v.onscreen;
    if (want === v.playing) return;
    v.playing = want;
    v.el.dataset.playing = String(want);
    const media = v.video;
    if (!media) return;
    if (want) {
      if (!media.src && v.src) media.src = v.src;
      media.play().catch(() => {});
    } else {
      media.pause();
    }
  };

  // A video must also stop when its panel leaves the screen (the shared loop pauses with it).
  const io =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            const v = byMedia.get(e.target);
            if (!v) continue;
            v.onscreen = e.isIntersecting;
            apply(v);
          }
        })
      : null;

  for (const entry of layout.entries) {
    const section = layout.sections[entry.sectionIndex];
    if (!section) continue;
    if (entry.kind === "title") {
      items.push({
        id: entry.id,
        el: createTitleEl(section),
        w: TITLE_W,
        h: TITLE_H,
        length: TITLE_LENGTH,
        widthFrac: TITLE_WIDTH_FRAC,
        slot: entry.slot,
      });
      continue;
    }
    const panel = entry.panel;
    if (!panel) continue;
    const built = createPanelEl(section, panel, section.panels.indexOf(panel));
    items.push({ id: entry.id, el: built.el, w: PANEL_W, h: PANEL_H, length: PANEL_LENGTH, slot: entry.slot, billboard: true });
    if (panel.media === "video") {
      const view: VideoView = { id: entry.id, el: built.el, video: built.video, src: panel.videoSrc, focused: false, onscreen: true, playing: false };
      built.el.dataset.playing = "false";
      views.set(entry.id, view);
      byMedia.set(built.media, view);
      io?.observe(built.media);
    }
  }

  let lastActive: string | null = null;
  return {
    items,
    onFrame(frame) {
      if (frame.activeId === lastActive) return;
      lastActive = frame.activeId;
      for (const v of views.values()) {
        v.focused = v.id === lastActive;
        apply(v);
      }
    },
    destroy() {
      io?.disconnect();
      for (const v of views.values()) {
        v.focused = false;
        apply(v);
      }
      views.clear();
      byMedia.clear();
    },
  };
}
