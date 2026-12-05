import { describe, expect, it } from "vitest";
import { connectorPath, navDotY, NAV_ITEM_H, sectionIndexById, stepSpring, type Spring } from "./nav";
import { layoutSections, type SectionConfig } from "./sections";

const panel = (id: string) => ({ id, title: id, text: "x", link: { label: "go", href: `#${id}` }, media: "poster" as const });
const SECTIONS: SectionConfig[] = [
  { id: "a", title: "A", color: "#3b82f6", panels: [panel("a-1"), panel("a-2")] },
  { id: "b", title: "B", color: "#a855f7", panels: [panel("b-1")] },
];

describe("sectionIndexById", () => {
  it("maps section titles and panels to their section", () => {
    const m = sectionIndexById(layoutSections(SECTIONS));
    expect(m.get("a")).toBe(0);
    expect(m.get("a-2")).toBe(0);
    expect(m.get("b")).toBe(1);
    expect(m.get("b-1")).toBe(1);
    expect(m.get("nope")).toBeUndefined();
  });
});

describe("navDotY", () => {
  it("centers the rail and spaces rows by the item height", () => {
    const H = 300;
    const top = (H - 3 * NAV_ITEM_H) / 2;
    expect(navDotY(H, 3, 0)).toBeCloseTo(top + NAV_ITEM_H / 2);
    expect(navDotY(H, 3, 1) - navDotY(H, 3, 0)).toBeCloseTo(NAV_ITEM_H);
    // the middle row of an odd rail sits at the stage center
    expect(navDotY(H, 3, 1)).toBeCloseTo(H / 2);
  });
});

describe("stepSpring", () => {
  it("overshoots a little, then settles exactly on the target", () => {
    const s: Spring = { x: 0, v: 0 };
    let max = 0;
    for (let i = 0; i < 400; i++) {
      stepSpring(s, 100, 16);
      max = Math.max(max, s.x);
    }
    expect(max).toBeGreaterThan(100);
    expect(max).toBeLessThan(130);
    expect(s.x).toBe(100);
    expect(s.v).toBe(0);
  });

  it("stays finite after a very long frame", () => {
    const s: Spring = { x: 0, v: 0 };
    stepSpring(s, 100, 5000);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(1000);
  });
});

describe("connectorPath", () => {
  it("starts and ends at the given points", () => {
    expect(connectorPath(0, 0, 100, 50)).toBe("M0.0 0.0C60.0 0.0 60.0 50.0 100.0 50.0");
  });
});
