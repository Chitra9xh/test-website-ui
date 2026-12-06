import { describe, expect, it } from "vitest";
import { ARRANGEMENTS, arcPath, DIMS, dimEnds, dimLabel, easeOutBack, iso, isoBox, partProgress, PARTS, torusPath } from "./decor";

const count = (s: string, ch: string) => s.split(ch).length - 1;

describe("iso", () => {
  it("moves right-down along x, left-down along y and up along z", () => {
    const [x1, y1] = iso(1, 0, 0);
    const [x2, y2] = iso(0, 1, 0);
    const [, y3] = iso(0, 0, 1);
    expect(x1).toBeGreaterThan(0);
    expect(y1).toBeGreaterThan(0);
    expect(x2).toBeLessThan(0);
    expect(y2).toBeGreaterThan(0);
    expect(y3).toBeLessThan(0);
  });

  it("scales with u", () => {
    expect(iso(1, 2, 3, 10)).toEqual(iso(1, 2, 3).map((v) => v * 10));
  });
});

describe("isoBox", () => {
  it("draws 9 visible and 3 hidden edges", () => {
    const b = isoBox(0, 0, 0, 2, 2, 2, 10);
    expect(count(b.solid, "M")).toBe(9);
    expect(count(b.hidden, "M")).toBe(3);
  });
});

describe("torusPath and arcPath", () => {
  it("has one subpath per tube circle and ring", () => {
    expect(count(torusPath(70, 26, 16, 6), "M")).toBe(22);
  });

  it("an arc runs from straight down to straight left", () => {
    expect(arcPath(100)).toBe("M0 100.0A100.0 100.0 0 0 1 -100.0 0");
  });
});

describe("arrangements", () => {
  it("keep the same number of parts on every recipe and side, so parts can be reorganized", () => {
    for (const side of [ARRANGEMENTS.left, ARRANGEMENTS.right]) {
      expect(side.length).toBe(3);
      for (const arr of side) {
        expect(arr.length).toBe(PARTS);
        for (const box of arr) {
          expect(box.length).toBe(6);
          for (const v of box.slice(3)) expect(v).toBeGreaterThan(0);
        }
      }
    }
  });

  it("are three distinct arrangements per side", () => {
    for (const side of [ARRANGEMENTS.left, ARRANGEMENTS.right]) {
      const keys = new Set(side.map((arr) => JSON.stringify(arr)));
      expect(keys.size).toBe(3);
    }
  });

  it("every dimension line points at a part that exists", () => {
    for (const dims of [DIMS.left, DIMS.right]) {
      for (const d of dims) {
        expect(d.part).toBeGreaterThanOrEqual(0);
        expect(d.part).toBeLessThan(PARTS);
      }
    }
  });
});

describe("tween", () => {
  it("easeOutBack starts at 0, ends exactly at 1 and overshoots only a little", () => {
    expect(easeOutBack(0)).toBe(0);
    expect(easeOutBack(1)).toBe(1);
    expect(easeOutBack(-3)).toBe(0);
    expect(easeOutBack(7)).toBe(1);
    let max = 0;
    for (let i = 0; i <= 100; i++) max = Math.max(max, easeOutBack(i / 100));
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThan(1.08);
  });

  it("never turns a box inside out while it moves between any two arrangements", () => {
    for (const side of [ARRANGEMENTS.left, ARRANGEMENTS.right]) {
      for (const from of side) {
        for (const to of side) {
          for (let p = 0; p < PARTS; p++) {
            for (let i = 0; i <= 100; i++) {
              const e = easeOutBack(i / 100);
              for (let k = 3; k < 6; k++) {
                const v = from[p]![k]! + (to[p]![k]! - from[p]![k]!) * e;
                expect(v).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
  });

  it("staggers parts: a later part has not started when an earlier one is halfway", () => {
    const dur = 600;
    expect(partProgress(300, 0, dur)).toBeCloseTo(0.5);
    expect(partProgress(300, 45, dur)).toBeLessThan(partProgress(300, 0, dur));
    expect(partProgress(10, 45, dur)).toBe(0);
    expect(partProgress(5000, 135, dur)).toBe(1);
  });
});

describe("dimensions", () => {
  it("measures the edge it follows and labels it in placeholder meters", () => {
    const box = [0, 0, 0, 3, 2, 5];
    expect(dimEnds(box, "w").len).toBe(3);
    expect(dimEnds(box, "d").len).toBe(2);
    expect(dimEnds(box, "h").len).toBe(5);
    expect(dimLabel(3)).toBe("1.2 m");
    expect(dimLabel(5)).toBe("2.0 m");
    // a half-way size gives a label between the two ends, so the number counts as the box grows
    expect(dimLabel(4)).toBe("1.6 m");
  });
});
