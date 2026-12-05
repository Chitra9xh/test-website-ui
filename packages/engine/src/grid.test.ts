import { describe, expect, it } from "vitest";
import { driftPoint, gridPull } from "./grid";

describe("gridPull", () => {
  it("is strongest near the pointer and fades with distance", () => {
    const near = gridPull(60, 34, 150);
    const mid = gridPull(150, 34, 150);
    const far = gridPull(300, 34, 150);
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(gridPull(600, 34, 150)).toBeLessThan(0.01);
  });

  it("matches strength * exp(-r^2/sigma^2) away from the pointer", () => {
    expect(gridPull(150, 34, 150)).toBeCloseTo(34 * Math.exp(-1), 6);
  });

  it("never pulls a vertex past the pointer", () => {
    for (const r of [0.5, 1, 5, 20, 40]) expect(gridPull(r, 34, 150)).toBeLessThanOrEqual(r * 0.9 + 1e-9);
  });

  it("is zero at the pointer and with no strength", () => {
    expect(gridPull(0, 34, 150)).toBe(0);
    expect(gridPull(50, 0, 150)).toBe(0);
  });
});

describe("driftPoint", () => {
  it("stays inside the stage and actually moves", () => {
    const out = [0, 0];
    const seen = new Set<string>();
    for (let t = 0; t < 120000; t += 1000) {
      driftPoint(t, 1280, 720, out);
      expect(out[0]).toBeGreaterThan(0);
      expect(out[0]).toBeLessThan(1280);
      expect(out[1]).toBeGreaterThan(0);
      expect(out[1]).toBeLessThan(720);
      seen.add(out.map((v) => Math.round(v)).join(","));
    }
    expect(seen.size).toBeGreaterThan(50);
  });
});
