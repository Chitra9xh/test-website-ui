import { describe, expect, it } from "vitest";
import { driftPoint, floorRow, gridPull } from "./grid";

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

describe("floorRow", () => {
  const NR = 26;
  const STEP = 150;
  const rows = (offset: number) => Array.from({ length: NR }, (_, k) => floorRow(k, offset, STEP, NR));

  it("lays rows one step apart, nearest first, and keeps them in front of the near edge", () => {
    const r = rows(0);
    for (let k = 1; k < NR; k++) expect(r[k - 1]!.z - r[k]!.z).toBeCloseTo(STEP);
    expect(r[0]!.z).toBeLessThanOrEqual(520);
    expect(r[0]!.z).toBeGreaterThan(520 - STEP - 1e-9);
  });

  it("makes every 5th line the bright one, and a line keeps its brightness while the floor slides", () => {
    const r = rows(0);
    const bright = r.map((row, k) => (row.major ? k : -1)).filter((k) => k >= 0);
    for (let j = 1; j < bright.length; j++) expect(bright[j]! - bright[j - 1]!).toBe(5);
    // slide by 37 units: the bright line at k moves 37 units toward the camera and is still bright
    const k0 = bright[1]!;
    const slid = rows(37);
    const moved = slid.find((row) => row.major && Math.abs(row.z - (r[k0]!.z + 37)) < 1e-6);
    expect(moved).toBeDefined();
  });

  it("is born invisible at the near edge, solid in the middle and nearly gone at the far end", () => {
    const r = rows(520); // a row sits exactly on the near edge
    expect(r[0]!.fade).toBeCloseTo(0, 6);
    expect(r[8]!.fade).toBeGreaterThan(0.99);
    expect(r[NR - 1]!.fade).toBeLessThan(0.05);
  });
});
