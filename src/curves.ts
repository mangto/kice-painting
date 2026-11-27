import { inArc, segSeg, type TPt, type Vec } from './math/geom';

/** 교점·스냅·작도에 쓰는 곡선 표현 (세계 좌표) */
export type Curve =
  | { k: 'line'; p: Vec; d: Vec; t0: number; t1: number }
  | { k: 'circle'; c: Vec; r: number; arc: [number, number] | null }
  | { k: 'fx'; f: (x: number) => number; a: number; b: number; lines: TPt[][] }
  | { k: 'poly'; lines: TPt[][] }
  | { k: 'outline'; pts: Vec[] };

export function toPoly(c: Curve): Vec[][] {
  switch (c.k) {
    case 'line':
      return [[
        { x: c.p.x + c.d.x * c.t0, y: c.p.y + c.d.y * c.t0 },
        { x: c.p.x + c.d.x * c.t1, y: c.p.y + c.d.y * c.t1 },
      ]];
    case 'circle': {
      const pts: Vec[] = [];
      const a0 = c.arc ? c.arc[0] : 0;
      const span = c.arc ? ((((c.arc[1] - c.arc[0]) % 360) + 360) % 360 || 360) : 360;
      for (let i = 0; i <= 256; i++) {
        const a = ((a0 + (span * i) / 256) * Math.PI) / 180;
        pts.push({ x: c.c.x + c.r * Math.cos(a), y: c.c.y + c.r * Math.sin(a) });
      }
      return [pts];
    }
    case 'outline':
      return [[...c.pts, c.pts[0]]];
    default:
      return c.lines;
  }
}

function roots(h: (x: number) => number, a: number, b: number, N = 600): number[] {
  const out: number[] = [];
  if (!(b > a)) return out;
  let x0 = a;
  let h0 = h(a);
  for (let i = 1; i <= N; i++) {
    const x1 = a + ((b - a) * i) / N;
    const h1 = h(x1);
    if (Number.isFinite(h0) && Number.isFinite(h1)) {
      if (h0 === 0) out.push(x0);
      else if (h0 * h1 < 0) {
        let A = x0;
        let B = x1;
        let hA = h0;
        for (let k = 0; k < 64; k++) {
          const m = (A + B) / 2;
          const hm = h(m);
          if (!Number.isFinite(hm)) break;
          if (hA * hm <= 0) B = m;
          else {
            A = m;
            hA = hm;
          }
        }
        const r = (A + B) / 2;
        if (Math.abs(h(r)) < 1e-6) out.push(r);
      }
    }
    x0 = x1;
    h0 = h1;
  }
  if (Number.isFinite(h0) && h0 === 0) out.push(x0);
  return out;
}

export function rootsOf(h: (x: number) => number, a: number, b: number) {
  return roots(h, a, b, 800);
}

function polyPoly(A: Vec[][], B: Vec[][]): Vec[] {
  const out: Vec[] = [];
  for (const la of A)
    for (const lb of B)
      for (let i = 1; i < la.length; i++) {
        const a0 = la[i - 1];
        const a1 = la[i];
        const minx = Math.min(a0.x, a1.x);
        const maxx = Math.max(a0.x, a1.x);
        const miny = Math.min(a0.y, a1.y);
        const maxy = Math.max(a0.y, a1.y);
        for (let j = 1; j < lb.length; j++) {
          const b0 = lb[j - 1];
          const b1 = lb[j];
          if (Math.max(b0.x, b1.x) < minx || Math.min(b0.x, b1.x) > maxx) continue;
          if (Math.max(b0.y, b1.y) < miny || Math.min(b0.y, b1.y) > maxy) continue;
          const p = segSeg(a0, a1, b0, b1);
          if (p) out.push(p);
        }
      }
  return out;
}

const arcOk = (c: Extract<Curve, { k: 'circle' }>, p: Vec) =>
  !c.arc || inArc((Math.atan2(p.y - c.c.y, p.x - c.c.x) * 180) / Math.PI, c.arc[0], c.arc[1]);

/** 두 곡선의 교점 */
export function intersectCurves(A: Curve, B: Curve): Vec[] {
  if (A.k === 'line' && B.k === 'line') {
    const den = A.d.x * B.d.y - A.d.y * B.d.x;
    if (Math.abs(den) < 1e-12) return [];
    const w = { x: B.p.x - A.p.x, y: B.p.y - A.p.y };
    const t = (w.x * B.d.y - w.y * B.d.x) / den;
    const u = (w.x * A.d.y - w.y * A.d.x) / den;
    const e = 1e-9;
    if (t < A.t0 - e || t > A.t1 + e || u < B.t0 - e || u > B.t1 + e) return [];
    return [{ x: A.p.x + A.d.x * t, y: A.p.y + A.d.y * t }];
  }
  if (A.k === 'circle' && B.k === 'line') return intersectCurves(B, A);
  if (A.k === 'line' && B.k === 'circle') {
    const fx = A.p.x - B.c.x;
    const fy = A.p.y - B.c.y;
    const a = A.d.x * A.d.x + A.d.y * A.d.y;
    const b = 2 * (fx * A.d.x + fy * A.d.y);
    const c = fx * fx + fy * fy - B.r * B.r;
    let disc = b * b - 4 * a * c;
    if (disc < -1e-12 || a === 0) return [];
    disc = Math.max(0, disc);
    const ts = disc < 1e-18 ? [-b / (2 * a)] : [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)];
    return ts
      .filter((t) => t >= A.t0 - 1e-9 && t <= A.t1 + 1e-9)
      .map((t) => ({ x: A.p.x + A.d.x * t, y: A.p.y + A.d.y * t }))
      .filter((p) => arcOk(B, p));
  }
  if (A.k === 'circle' && B.k === 'circle') {
    const dx = B.c.x - A.c.x;
    const dy = B.c.y - A.c.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-12 || d > A.r + B.r + 1e-12 || d < Math.abs(A.r - B.r) - 1e-12) return [];
    const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, A.r * A.r - a * a));
    const mx = A.c.x + (a * dx) / d;
    const my = A.c.y + (a * dy) / d;
    const ps = [
      { x: mx + (h * dy) / d, y: my - (h * dx) / d },
      { x: mx - (h * dy) / d, y: my + (h * dx) / d },
    ];
    return (h < 1e-12 ? [ps[0]] : ps).filter((p) => arcOk(A, p) && arcOk(B, p));
  }
  if (B.k === 'fx' && (A.k === 'line' || A.k === 'circle')) return intersectCurves(B, A);
  if (A.k === 'fx') {
    const f = A.f;
    if (B.k === 'line') {
      if (Math.abs(B.d.x) < 1e-12) {
        const x = B.p.x;
        if (x < A.a || x > A.b) return [];
        const y = f(x);
        if (!Number.isFinite(y)) return [];
        const t = (y - B.p.y) / B.d.y;
        return t >= B.t0 - 1e-9 && t <= B.t1 + 1e-9 ? [{ x, y }] : [];
      }
      const h = (x: number) => (f(x) - B.p.y) * B.d.x - (x - B.p.x) * B.d.y;
      const xa = B.p.x + B.d.x * B.t0;
      const xb = B.p.x + B.d.x * B.t1;
      return roots(h, Math.max(A.a, Math.min(xa, xb)), Math.min(A.b, Math.max(xa, xb))).map((x) => ({ x, y: f(x) }));
    }
    if (B.k === 'circle') {
      const h = (x: number) => (x - B.c.x) ** 2 + (f(x) - B.c.y) ** 2 - B.r * B.r;
      return roots(h, Math.max(A.a, B.c.x - B.r), Math.min(A.b, B.c.x + B.r))
        .map((x) => ({ x, y: f(x) }))
        .filter((p) => arcOk(B, p));
    }
    if (B.k === 'fx') {
      const g = B.f;
      return roots((x) => f(x) - g(x), Math.max(A.a, B.a), Math.min(A.b, B.b)).map((x) => ({ x, y: f(x) }));
    }
  }
  return polyPoly(toPoly(A), toPoly(B));
}

export interface Nearest {
  /** 종이 px 거리 */
  d: number;
  x: number;
  y: number;
  /** 곡선 고유의 매개변수 (on 정의에 그대로 사용) */
  t: number;
}

function nearestOnLines(lines: TPt[][], w: Vec, sx: number, sy: number): Nearest {
  let best: Nearest = { d: Infinity, x: 0, y: 0, t: 0 };
  const px = w.x * sx;
  const py = w.y * sy;
  for (const ln of lines)
    for (let i = 1; i < ln.length; i++) {
      const a = ln[i - 1];
      const b = ln[i];
      const ax = a.x * sx, ay = a.y * sy, bx = b.x * sx, by = b.y * sy;
      const vx = bx - ax, vy = by - ay;
      const L2 = vx * vx + vy * vy;
      let u = L2 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
      u = Math.max(0, Math.min(1, u));
      const qx = ax + vx * u, qy = ay + vy * u;
      const d = Math.hypot(px - qx, py - qy);
      if (d < best.d) best = { d, x: qx / sx, y: qy / sy, t: a.t + (b.t - a.t) * u };
    }
  return best;
}

export function nearestOnCurve(c: Curve, w: Vec, sx: number, sy: number): Nearest {
  switch (c.k) {
    case 'line': {
      const dd = c.d.x * c.d.x * sx * sx + c.d.y * c.d.y * sy * sy;
      let t = dd ? (((w.x - c.p.x) * c.d.x * sx * sx + (w.y - c.p.y) * c.d.y * sy * sy) / dd) : 0;
      t = Math.max(c.t0, Math.min(c.t1, t));
      const x = c.p.x + c.d.x * t;
      const y = c.p.y + c.d.y * t;
      return { d: Math.hypot((x - w.x) * sx, (y - w.y) * sy), x, y, t };
    }
    case 'circle': {
      const a = Math.atan2(w.y - c.c.y, w.x - c.c.x);
      if (c.arc && !inArc((a * 180) / Math.PI, c.arc[0], c.arc[1])) return { d: Infinity, x: 0, y: 0, t: 0 };
      const x = c.c.x + c.r * Math.cos(a);
      const y = c.c.y + c.r * Math.sin(a);
      return { d: Math.hypot((x - w.x) * sx, (y - w.y) * sy), x, y, t: a };
    }
    case 'outline':
      return nearestOnLines([[...c.pts, c.pts[0]].map((p, i) => ({ ...p, t: i }))], w, sx, sy);
    case 'fx': {
      const n = nearestOnLines(c.lines, w, sx, sy);
      const y = c.f(n.t);
      return Number.isFinite(y) ? { ...n, x: n.t, y } : n;
    }
    default:
      return nearestOnLines(c.lines, w, sx, sy);
  }
}

/** 'on' 정의의 매개변수 t 에서의 점 */
export function pointOnCurve(c: Curve, t: number, at?: (t: number) => Vec | null): Vec | null {
  switch (c.k) {
    case 'line': {
      const u = Math.max(c.t0, Math.min(c.t1, t));
      return { x: c.p.x + c.d.x * u, y: c.p.y + c.d.y * u };
    }
    case 'circle':
      return { x: c.c.x + c.r * Math.cos(t), y: c.c.y + c.r * Math.sin(t) };
    case 'fx': {
      const y = c.f(t);
      return Number.isFinite(y) ? { x: t, y } : null;
    }
    case 'poly':
      return at ? at(t) : null;
    default:
      return null;
  }
}

/** 곡선 위 점에서의 접선 방향 (정규화 안 됨) */
export function tangentDir(c: Curve, p: Vec, sx: number, sy: number, at?: (t: number) => Vec | null): Vec | null {
  switch (c.k) {
    case 'line':
      return c.d;
    case 'circle':
      return { x: -(p.y - c.c.y), y: p.x - c.c.x };
    case 'fx': {
      const h = 1e-5 * (1 + Math.abs(p.x));
      const d = (c.f(p.x + h) - c.f(p.x - h)) / (2 * h);
      return Number.isFinite(d) ? { x: 1, y: d } : null;
    }
    case 'poly': {
      if (!at) return null;
      const n = nearestOnLines(c.lines, p, sx, sy);
      const h = 1e-5 * (1 + Math.abs(n.t));
      const a = at(n.t - h);
      const b = at(n.t + h);
      return a && b ? { x: b.x - a.x, y: b.y - a.y } : null;
    }
    default:
      return null;
  }
}
