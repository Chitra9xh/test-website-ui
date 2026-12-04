export type Pt = [number, number];
/** Four corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];
/** Row-major 3x3, h[8] fixed to 1. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Solve the 8x8 system for the homography mapping `src` corners onto `dst`. */
export function homography(src: Quad, dst: Quad): Mat3 {
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i] as Pt;
    const [u, v] = dst[i] as Pt;
    a.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
    a.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  // Gaussian elimination with partial pivoting
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) {
      if (Math.abs((a[r] as number[])[c] as number) > Math.abs((a[piv] as number[])[c] as number)) piv = r;
    }
    const tmp = a[c] as number[];
    a[c] = a[piv] as number[];
    a[piv] = tmp;
    const pr = a[c] as number[];
    const pv = pr[c] as number;
    if (Math.abs(pv) < 1e-12) throw new Error("homography: degenerate quad");
    for (let k = c; k < 9; k++) pr[k] = (pr[k] as number) / pv;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const row = a[r] as number[];
      const f = row[c] as number;
      if (f === 0) continue;
      for (let k = c; k < 9; k++) row[k] = (row[k] as number) - f * (pr[k] as number);
    }
  }
  const h = a.map((r) => r[8] as number);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1] as Mat3;
}

/** Convenience: homography from an axis-aligned w x h rect at the origin to a quad. */
export function rectToQuad(w: number, h: number, dst: Quad): Mat3 {
  return homography([[0, 0], [w, 0], [w, h], [0, h]], dst);
}

export function applyHomography(m: Mat3, x: number, y: number): Pt {
  const d = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d];
}

/**
 * CSS matrix3d string for the homography. The element must have
 * `position:absolute; left:0; top:0; transform-origin:0 0`.
 */
export function toMatrix3d(m: Mat3): string {
  const f = (n: number) => (Math.abs(n) < 1e-12 ? "0" : n.toFixed(6));
  return `matrix3d(${f(m[0])},${f(m[3])},0,${f(m[6])},${f(m[1])},${f(m[4])},0,${f(m[7])},0,0,1,0,${f(m[2])},${f(m[5])},0,${f(m[8])})`;
}
