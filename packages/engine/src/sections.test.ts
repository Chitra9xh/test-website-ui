import { describe, expect, it } from "vitest";
import { DEFAULT_PATH, pathLength } from "./path";
import { billboardWeight, fadeAt } from "./panels";
import { DEFAULT_FOCUS, DEFAULT_SPACING, layoutSections, pathPosition, ribbonBands, type SectionConfig } from "./sections";

const panel = (id: string) => ({ id, title: id, text: "t", link: { label: "l", href: "#" }, media: "poster" as const });
const sections: SectionConfig[] = [
  { id: "a", title: "A", color: "#ff5b2e", panels: [panel("a1"), panel("a2"), panel("a3")] },
  { id: "b", title: "B", color: "#1fb58f", panels: [panel("b1"), panel("b2"), panel("b3")] },
  { id: "c", title: "C", color: "#f2c230", panels: [panel("c1"), panel("c2")] },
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

describe("ribbonBands (flat belt bands with hard seams)", () => {
  const layout = layoutSections(sections);
  const seamSlot = (i: number) => (layout.ranges[i]!.end + layout.ranges[i + 1]!.start) / 2;
  const seamS = (i: number, progress: number) => pathPosition(layout, seamSlot(i), progress);

  it("tiles the belt from 0 to 1 with no gap and no overlap", () => {
    for (const p of [0, 0.2, 0.5, 0.8, 1]) {
      const bands = ribbonBands(layout, p);
      expect(bands[0]!.s0).toBe(0);
      expect(bands[bands.length - 1]!.s1).toBe(1);
      for (let i = 1; i < bands.length; i++) expect(bands[i]!.s0).toBe(bands[i - 1]!.s1);
      for (const b of bands) expect(b.s1).toBeGreaterThan(b.s0);
    }
  });

  it("puts the seam at the path position of the slot between two sections", () => {
    const p = 0.5;
    const bands = ribbonBands(layout, p);
    // nearest band is the last section; the seams sit at the slots between neighbouring sections
    expect(bands.map((b) => b.color)).toEqual(["#f2c230", "#1fb58f", "#ff5b2e"]);
    expect(bands[0]!.s1).toBeCloseTo(seamS(1, p), 10);
    expect(bands[1]!.s1).toBeCloseTo(seamS(0, p), 10);
  });

  it("uses only the pure section colors: a seam is a hard step, never a blend", () => {
    const allowed = new Set(sections.map((x) => x.color));
    for (let p = 0; p <= 1.0001; p += 0.1) {
      for (const b of ribbonBands(layout, p)) expect(allowed.has(b.color)).toBe(true);
    }
  });

  it("moves the seams with progress, and drops a band that has left the belt", () => {
    expect(seamS(0, 0.7)).toBeGreaterThan(seamS(0, 0.3));
    // at progress 0 the last section's seam lies behind the near end, so only the sections still on the belt remain
    const start = ribbonBands(layout, 0);
    expect(start.length).toBeLessThan(3);
    expect(start[start.length - 1]!.s1).toBe(1);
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
