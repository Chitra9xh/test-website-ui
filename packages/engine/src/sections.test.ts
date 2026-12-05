import { describe, expect, it } from "vitest";
import { DEFAULT_PATH, pathLength } from "./path";
import { billboardWeight, fadeAt } from "./panels";
import { createSectionColors, createTint, DEFAULT_FOCUS, DEFAULT_SPACING, layoutSections, mixRgb, parseColor, pathPosition, rgbCss, type SectionConfig } from "./sections";

const panel = (id: string) => ({ id, title: id, text: "t", link: { label: "l", href: "#" }, media: "poster" as const });
const sections: SectionConfig[] = [
  { id: "a", title: "A", color: "#3b82f6", panels: [panel("a1"), panel("a2"), panel("a3")] },
  { id: "b", title: "B", color: "#a855f7", panels: [panel("b1"), panel("b2"), panel("b3")] },
  { id: "c", title: "C", color: "#f97316", panels: [panel("c1"), panel("c2")] },
];

describe("layoutSections", () => {
  const layout = layoutSections(sections);

  it("puts every title and panel on the belt in increasing slot order", () => {
    expect(layout.entries).toHaveLength(11);
    for (let i = 1; i < layout.entries.length; i++) {
      expect(layout.entries[i]!.slot).toBeGreaterThan(layout.entries[i - 1]!.slot);
    }
  });

  it("places each title before (farther than) its panels", () => {
    for (const [si, section] of sections.entries()) {
      const title = layout.entries.find((e) => e.kind === "title" && e.sectionIndex === si)!;
      for (const p of section.panels) {
        expect(layout.entries.find((e) => e.id === p.id)!.slot).toBeGreaterThan(title.slot);
      }
    }
  });

  it("focuses slot 0 at progress 0 and the last slot at progress 1", () => {
    expect(pathPosition(layout, 0, 0)).toBeCloseTo(DEFAULT_FOCUS);
    expect(pathPosition(layout, layout.maxSlot, 1)).toBeCloseTo(DEFAULT_FOCUS);
  });

  it("keeps the whole content inside the 12-item budget", () => {
    expect(layout.entries.length).toBeLessThanOrEqual(12);
    expect(layout.maxSlot * DEFAULT_SPACING).toBeGreaterThan(0);
  });
});

describe("billboardWeight", () => {
  const straightEnd = DEFAULT_PATH.segmentLength / pathLength(DEFAULT_PATH);

  it("is 1 at the focus and 0 beyond reach", () => {
    expect(billboardWeight(DEFAULT_FOCUS, DEFAULT_FOCUS, 0.2, straightEnd)).toBeCloseTo(1);
    expect(billboardWeight(DEFAULT_FOCUS + 0.2, DEFAULT_FOCUS, 0.2, straightEnd)).toBe(0);
    expect(billboardWeight(DEFAULT_FOCUS - 0.25, DEFAULT_FOCUS, 0.2, straightEnd)).toBe(0);
  });

  it("is 0 once the straight section has ended", () => {
    expect(billboardWeight(straightEnd, 0.55, 0.3, straightEnd)).toBe(0);
    expect(billboardWeight(straightEnd + 0.05, 0.55, 0.3, straightEnd)).toBe(0);
  });

  it("stays within 0..1", () => {
    for (let s = -0.1; s <= 1.1; s += 0.01) {
      const w = billboardWeight(s, DEFAULT_FOCUS, 0.2, straightEnd);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
    }
  });
});

describe("section color blend", () => {
  const layout = layoutSections(sections);
  const colorAt = createSectionColors(layout, 1.5);
  const [a, b, c] = sections.map((x) => parseColor(x.color)) as [ReturnType<typeof parseColor>, ReturnType<typeof parseColor>, ReturnType<typeof parseColor>];
  const seamAB = (layout.ranges[0]!.end + layout.ranges[1]!.start) / 2;

  it("keeps a pure section color well away from the seams", () => {
    expect(colorAt(layout.ranges[0]!.start)).toEqual(a);
    expect(colorAt(-5)).toEqual(a);
    expect(colorAt(layout.maxSlot + 5)).toEqual(c);
    expect(colorAt((layout.ranges[1]!.start + layout.ranges[1]!.end) / 2)).toEqual(b);
  });

  it("is exactly 50/50 at the seam and continuous across it", () => {
    const mid = mixRgb(a, b, 0.5);
    const left = colorAt(seamAB - 1e-6);
    const right = colorAt(seamAB + 1e-6);
    for (let k = 0; k < 3; k++) {
      expect(left[k]).toBeCloseTo(mid[k]!, 2);
      expect(right[k]).toBeCloseTo(mid[k]!, 2);
    }
  });

  it("createTint follows the content: the focused slot has that section's color", () => {
    const tint = createTint(layout);
    expect(tint(DEFAULT_FOCUS, 0)).toBe(rgbCss(a));
    expect(tint(DEFAULT_FOCUS, 1)).toBe(rgbCss(c));
  });
});

describe("fadeAt", () => {
  it("is 1 mid-belt, 0 at the far end, and ramps in at the near end", () => {
    expect(fadeAt(0.3, 0.62, 0.88)).toBe(1);
    expect(fadeAt(0.88, 0.62, 0.88)).toBe(0);
    expect(fadeAt(0.95, 0.62, 0.88)).toBe(0);
    expect(fadeAt(-0.02, 0.62, 0.88)).toBe(0);
    const mid = fadeAt(0.75, 0.62, 0.88);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });
});
