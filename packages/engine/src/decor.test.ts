import { describe, expect, it } from "vitest";
import { arcPath, iso, isoBox, torusPath } from "./decor";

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
