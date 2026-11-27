export interface Vec {
  x: number;
  y: number;
}
export interface TPt extends Vec {
  t: number;
}
export interface Frame {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
export const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
export const len = (a: Vec) => Math.hypot(a.x, a.y);
export const norm = (a: Vec): Vec => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};

/** Liang–Barsky: 직선 p + d t (t ∈ [t0,t1]) 를 프레임으로 자른 t 구간 */
export function clipParam(p: Vec, d: Vec, f: Frame, t0: number, t1: number): [number, number] | null {
  let a = t0;
  let b = t1;
  const test = (pp: number, q: number) => {
    if (Math.abs(pp) < 1e-15) return q >= 0;
    const r = q / pp;
    if (pp < 0) {
      if (r > b) return false;
      if (r > a) a = r;
    } else {
      if (r < a) return false;
      if (r < b) b = r;
    }
    return true;
  };
  if (
    test(-d.x, p.x - f.xmin) &&
    test(d.x, f.xmax - p.x) &&
    test(-d.y, p.y - f.ymin) &&
    test(d.y, f.ymax - p.y) &&
    a <= b
  )
    return [a, b];
  return null;
}

/** 각도(도)를 [0,360) 으로 */
export const normDeg = (d: number) => ((d % 360) + 360) % 360;

export function inArc(angleDeg: number, start: number, end: number): boolean {
  const span = normDeg(end - start) || 360;
  return normDeg(angleDeg - start) <= span + 1e-9;
}

/** 선분-선분 교점 */
export function segSeg(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-14) return null;
  const w = sub(c, a);
  const t = cross(w, s) / den;
  const u = cross(w, r) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return add(a, mul(r, t));
}
