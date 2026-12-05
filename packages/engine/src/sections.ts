/** Defaults shared with createBelt (index.ts imports them so there is one source of truth). */
export const DEFAULT_FOCUS = 0.45;
export const DEFAULT_SPACING = 0.075;

export interface PanelConfig {
  id: string;
  title: string;
  /** Placeholder body copy (real DOM text, selectable). */
  text: string;
  link: { label: string; href: string };
  /** "video" panels may play while focused; "poster" panels only show the generated poster. */
  media: "video" | "poster";
  /** Optional video URL. Without it a video panel still reports its playing state (no real assets are shipped). */
  videoSrc?: string;
}

export interface SectionConfig {
  id: string;
  title: string;
  /** Hex color, #rgb or #rrggbb. */
  color: string;
  panels: PanelConfig[];
}

export interface LayoutOptions {
  /** Slots from a title to its first panel. Default 1.5. */
  titleAdvance?: number;
  /** Slots between neighbouring panels. Default 1.25. */
  panelAdvance?: number;
  /** Slots from a section's last panel to the next title. Default 1.75. */
  sectionAdvance?: number;
}

export interface LayoutEntry {
  id: string;
  kind: "title" | "panel";
  sectionIndex: number;
  /** Position along the belt in spacing units; larger = nearer the camera. */
  slot: number;
  panel?: PanelConfig;
}

export interface BeltLayout {
  sections: SectionConfig[];
  /** Ordered far to near, i.e. by increasing slot (DOM order = paint order). */
  entries: LayoutEntry[];
  /** Slot of the last entry. */
  maxSlot: number;
  /** First and last slot of each section. */
  ranges: { start: number; end: number }[];
}

/**
 * Layout pass: gives every title and panel a slot. Item position on the belt is
 * s = focus - slot * spacing + progress * span, so slot 0 is focused at progress 0.
 * A title sits farther away than its panels, so it reads above them on screen.
 */
export function layoutSections(sections: SectionConfig[], opts: LayoutOptions = {}): BeltLayout {
  const titleAdvance = opts.titleAdvance ?? 1.5;
  const panelAdvance = opts.panelAdvance ?? 1.25;
  const sectionAdvance = opts.sectionAdvance ?? 1.75;
  const entries: LayoutEntry[] = [];
  const ranges: { start: number; end: number }[] = [];
  let cursor = 0;
  sections.forEach((section, sectionIndex) => {
    const start = cursor;
    let end = cursor;
    entries.push({ id: section.id, kind: "title", sectionIndex, slot: cursor });
    cursor += titleAdvance;
    section.panels.forEach((panel, i) => {
      entries.push({ id: panel.id, kind: "panel", sectionIndex, slot: cursor, panel });
      end = cursor;
      cursor += i === section.panels.length - 1 ? sectionAdvance : panelAdvance;
    });
    ranges.push({ start, end });
  });
  const last = entries[entries.length - 1];
  return { sections, entries, maxSlot: last ? last.slot : 0, ranges };
}

/** Path position s (0..1) of a slot at the given progress. Mirrors the placement in createBelt. */
export function pathPosition(
  layout: BeltLayout,
  slot: number,
  progress: number,
  focus: number = DEFAULT_FOCUS,
  spacing: number = DEFAULT_SPACING,
): number {
  const span = Math.max(1, layout.maxSlot) * spacing;
  return focus - slot * spacing + progress * span;
}

// ---- color helpers (shared by panels, titles and the ribbon blend) ----

export const smoothstep = (t: number): number => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

export type Rgb = [number, number, number];

export function parseColor(hex: string): Rgb {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h, 16);
  if (h.length !== 6 || Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** f > 0 lightens toward white, f < 0 darkens toward black (both -1..1). */
export function shadeRgb(c: Rgb, f: number): Rgb {
  return f >= 0 ? mixRgb(c, [255, 255, 255], f) : mixRgb(c, [0, 0, 0], -f);
}

export function rgbCss(c: Rgb): string {
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

/**
 * Section color for a slot. Each section keeps its own color; within `blend` slots of the
 * seam between two sections the colors cross-fade (exactly 50/50 at the seam).
 */
export function createSectionColors(layout: BeltLayout, blend = 1.5): (slot: number) => Rgb {
  const cols = layout.sections.map((s) => parseColor(s.color));
  const bounds: number[] = [];
  for (let i = 0; i < layout.ranges.length - 1; i++) {
    bounds.push((layout.ranges[i]!.end + layout.ranges[i + 1]!.start) / 2);
  }
  const fallback: Rgb = [59, 130, 246];
  return (slot) => {
    if (cols.length === 0) return fallback;
    let i = 0;
    while (i < bounds.length && slot >= bounds[i]!) i++;
    let c = cols[i]!;
    if (i < bounds.length) {
      const d = bounds[i]! - slot;
      if (d < blend) c = mixRgb(c, cols[i + 1]!, smoothstep(0.5 - d / (2 * blend)));
    }
    if (i > 0) {
      const d = slot - bounds[i - 1]!;
      if (d < blend) c = mixRgb(c, cols[i - 1]!, smoothstep(0.5 - d / (2 * blend)));
    }
    return c;
  };
}

/** Ribbon tint callback for BeltConfig.ribbonTint: CSS color of the belt at path position s. */
export function createTint(
  layout: BeltLayout,
  opts: { focus?: number; spacing?: number; blend?: number } = {},
): (s: number, progress: number) => string {
  const focus = opts.focus ?? DEFAULT_FOCUS;
  const spacing = opts.spacing ?? DEFAULT_SPACING;
  const span = Math.max(1, layout.maxSlot) * spacing;
  const colorAt = createSectionColors(layout, opts.blend);
  return (s, progress) => rgbCss(colorAt((focus - s + progress * span) / spacing));
}
