import { describe, expect, it } from "vitest";
import { DEFAULT_PATH, pathAt, pathLength } from "./path";
import { DEFAULT_PROJECTION, project } from "./projection";
import { applyHomography, rectToQuad, toMatrix3d, type Quad } from "./homography";

describe("pathAt", () => {
  const N = 200;
  const samples = Array.from({ length: N + 1 }, (_, i) => pathAt(i / N));

  it("recedes in -z and rises in y monotonically", () => {
    for (let i = 1; i <= N; i++) {
      const a = samples[i - 1]!.p;
      const b = samples[i]!.p;
      expect(b[2]).toBeLessThanOrEqual(a[2] + 1e-9);
      expect(b[1]).toBeGreaterThanOrEqual(a[1] - 1e-9);
    }
  });

  it("scale goes 1 -> shrink and width never reaches zero", () => {
    expect(samples[0]!.scale).toBeCloseTo(1);
    expect(samples[N]!.scale).toBeCloseTo(DEFAULT_PATH.shrink);
    for (const s of samples) expect(s.width).toBeGreaterThan(0);
  });

  it("has unit tangent/normal, perpendicular, and a continuous centerline", () => {
    const step = pathLength() / N;
    for (let i = 0; i <= N; i++) {
      const { tangent: t, normal: n } = samples[i]!;
      expect(Math.hypot(...t)).toBeCloseTo(1);
      expect(Math.hypot(...n)).toBeCloseTo(1);
      expect(t[0] * n[0] + t[1] * n[1] + t[2] * n[2]).toBeCloseTo(0);
      if (i > 0) {
        const a = samples[i - 1]!.p;
        const b = samples[i]!.p;
        expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeLessThanOrEqual(step * 1.001);
      }
    }
  });
});

describe("project", () => {
  it("projects the point straight ahead to the principal point", () => {
    const cam = { ...DEFAULT_PROJECTION, pitch: 0, camera: [0, 0, 0] as [number, number, number], cx: 400, cy: 300 };
    const r = project([0, 0, -1000], cam)!;
    expect(r.x).toBeCloseTo(400);
    expect(r.y).toBeCloseTo(300);
    expect(r.depth).toBeCloseTo(1000);
  });

  it("shrinks with distance and rejects points behind the camera", () => {
    const cam = { ...DEFAULT_PROJECTION, pitch: 0, camera: [0, 0, 0] as [number, number, number] };
    const near = project([100, 0, -500], cam)!;
    const far = project([100, 0, -1000], cam)!;
    expect(far.x).toBeLessThan(near.x);
    expect(project([0, 0, 50], cam)).toBeNull();
  });
});

describe("homography", () => {
  const quad: Quad = [[120, 40], [360, 70], [330, 260], [90, 210]];

  it("maps rect corners onto the quad (round trip)", () => {
    const h = rectToQuad(200, 100, quad);
    const rect: [number, number][] = [[0, 0], [200, 0], [200, 100], [0, 100]];
    rect.forEach(([x, y], i) => {
      const [u, v] = applyHomography(h, x, y);
      expect(u).toBeCloseTo(quad[i]![0], 6);
      expect(v).toBeCloseTo(quad[i]![1], 6);
    });
  });

  it("maps the center of an affine quad to its center", () => {
    const par: Quad = [[10, 10], [110, 30], [130, 130], [30, 110]];
    const [u, v] = applyHomography(rectToQuad(100, 100, par), 50, 50);
    expect(u).toBeCloseTo(70);
    expect(v).toBeCloseTo(70);
  });

  it("emits a column-major matrix3d string", () => {
    const s = toMatrix3d(rectToQuad(1, 1, [[0, 0], [1, 0], [1, 1], [0, 1]]));
    expect(s).toBe("matrix3d(1.000000,0,0,0,0,1.000000,0,0,0,0,1,0,0,0,0,1.000000)");
  });

  it("throws on a degenerate quad", () => {
    expect(() => rectToQuad(10, 10, [[0, 0], [0, 0], [0, 0], [0, 0]])).toThrow();
  });
});
