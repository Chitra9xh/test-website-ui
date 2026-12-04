export type Vec3 = [number, number, number];

export interface PathConfig {
  /** Length of the straight segment (world units). */
  segmentLength: number;
  /** Heading of the straight segment, degrees from -z toward +x. */
  straightAngle: number;
  /** Radius of the upward arc (world units). */
  arcRadius: number;
  /** How far the arc turns upward, degrees (max 90 so z stays monotonic). */
  arcSweep: number;
  /** Final scale at s=1 (0.8-0.9). Scale goes 1 -> shrink. */
  shrink: number;
  /** Belt width at s=0 (world units). */
  beltWidth: number;
}

export const DEFAULT_PATH: PathConfig = {
  segmentLength: 1400,
  straightAngle: 18,
  arcRadius: 900,
  arcSweep: 70,
  shrink: 0.85,
  beltWidth: 520,
};

export interface PathSample {
  p: Vec3;
  /** Unit direction of travel. */
  tangent: Vec3;
  /** Unit belt-surface normal (up on the straight part). */
  normal: Vec3;
  /** Unit vector across the belt (tangent x up-ish), left-to-right. */
  right: Vec3;
  /** Belt width at s (already includes scale). */
  width: number;
  /** 1 at s=0 down to `shrink` at s=1. */
  scale: number;
}

const RAD = Math.PI / 180;

export function pathLength(cfg: PathConfig = DEFAULT_PATH): number {
  return cfg.segmentLength + cfg.arcRadius * cfg.arcSweep * RAD;
}

/** Clamp to 0..1. */
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Point on the belt centerline. s is 0..1 by arc length.
 * Straight segment recedes toward -z at `straightAngle`, then an arc rotates
 * the direction upward about the horizontal axis across the belt.
 */
export function pathAt(s: number, cfg: PathConfig = DEFAULT_PATH): PathSample {
  const t = clamp01(s);
  const a = cfg.straightAngle * RAD;
  const sweep = Math.min(cfg.arcSweep, 90) * RAD;
  const dx = Math.sin(a);
  const dz = -Math.cos(a);
  const u = t * (cfg.segmentLength + cfg.arcRadius * sweep);

  let p: Vec3;
  let tangent: Vec3;
  let normal: Vec3;
  if (u <= cfg.segmentLength) {
    p = [dx * u, 0, dz * u];
    tangent = [dx, 0, dz];
    normal = [0, 1, 0];
  } else {
    const th = (u - cfg.segmentLength) / cfg.arcRadius;
    const sn = Math.sin(th);
    const cs = Math.cos(th);
    const along = cfg.segmentLength + cfg.arcRadius * sn;
    const lift = cfg.arcRadius * (1 - cs);
    p = [dx * along, lift, dz * along];
    tangent = [dx * cs, sn, dz * cs];
    normal = [-dx * sn, cs, -dz * sn];
  }

  const scale = 1 + (cfg.shrink - 1) * t;
  return {
    p,
    tangent,
    normal,
    right: [Math.cos(a), 0, Math.sin(a)],
    width: cfg.beltWidth * scale,
    scale,
  };
}
