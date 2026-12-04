import type { Vec3 } from "./path";

export interface ProjectionConfig {
  /** Focal length in pixels. */
  focalLength: number;
  /** Camera pitch in degrees; positive looks down. */
  pitch: number;
  /** Camera position in world units. */
  camera: Vec3;
  /** Principal point (screen center) in px. */
  cx: number;
  cy: number;
  /** Points closer than this depth are not drawn. */
  near: number;
}

export const DEFAULT_PROJECTION: ProjectionConfig = {
  focalLength: 1500,
  pitch: 22,
  camera: [0, 420, 700],
  cx: 0,
  cy: 0,
  near: 1,
};

export interface Projected {
  x: number;
  y: number;
  depth: number;
}

const RAD = Math.PI / 180;

/** Pinhole projection. Returns null when the point is behind the near plane. */
export function project(p: Vec3, cfg: ProjectionConfig = DEFAULT_PROJECTION): Projected | null {
  const phi = cfg.pitch * RAD;
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const vx = p[0] - cfg.camera[0];
  const vy = p[1] - cfg.camera[1];
  const vz = p[2] - cfg.camera[2];
  // camera basis: right=(1,0,0), forward=(0,-sin,-cos), up=(0,cos,-sin)
  const depth = -vy * sp - vz * cp;
  if (depth < cfg.near) return null;
  const xc = vx;
  const yc = vy * cp - vz * sp;
  const k = cfg.focalLength / depth;
  return { x: cfg.cx + xc * k, y: cfg.cy - yc * k, depth };
}
