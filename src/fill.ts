/**
 * 닫힌 영역 자동 채우기 (페인트 통) — 벡터 방식.
 *
 * 1) 벽이 되는 모든 선을 꺾은선으로 바꾼다 (직선은 그대로, 호·곡선은 촘촘히 샘플링)
 * 2) 선분끼리의 교점·접점에서 모두 쪼개 평면 그래프를 만든다
 * 3) 각 꼭짓점에서 각도 순으로 이웃을 정렬해 면(face)을 따라 돈다
 * 4) 클릭한 점을 품는 가장 작은 유한 면 = 칠할 영역 (안에 떨어진 섬은 구멍으로)
 *
 * 경계가 선의 중심선을 정확히 따르므로 계단 모양·튀어나옴·빈틈이 없다.
 * 결과는 종이 좌표계 SVG path (fill-rule: evenodd).
 */
import type { Vec } from './math/geom';

export interface Wall {
  d: string;
}

type Frame = { x0: number; y0: number; x1: number; y1: number };
export type AxisWalls = 'auto' | 'on' | 'off';

const cache = new Map<string, string | null>();
const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

/**
 * axisMode 'auto': 먼저 좌표축을 무시하고 찾아 보고, 영역이 닫히지 않으면 축을 경계로 다시,
 * 그래도 열려 있으면 표시 범위(프레임)를 경계로 쓴다.
 */
export function floodFillPath(walls: Wall[], axisWalls: Wall[], frame: Frame, seed: Vec, axisMode: AxisWalls = 'auto'): string | null {
  const key =
    axisMode + '|' + frame.x0 + ',' + frame.y0 + ',' + frame.x1 + ',' + frame.y1 + '|' + f2(seed.x) + ',' + f2(seed.y) + '|' +
    walls.map((w) => w.d).join(';') + '|' + axisWalls.map((w) => w.d).join(';');
  if (cache.has(key)) return cache.get(key)!;
  const tries: [Wall[], boolean][] =
    axisMode === 'on'
      ? [[[...walls, ...axisWalls], false], [[...walls, ...axisWalls], true]]
      : axisMode === 'off'
        ? [[walls, false], [walls, true]]
        : [[walls, false], [[...walls, ...axisWalls], false], [[...walls, ...axisWalls], true]];
  let out: string | null = null;
  for (const [w, useFrame] of tries) {
    const r = compute(w, frame, seed, useFrame);
    if (r === 'leak') continue;
    out = r;
    break;
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** 클릭 시점에 축을 경계로 써야 하는지 판단 ('off': 축 없이 닫힘, 'on': 축이 필요) */
export function detectAxisMode(walls: Wall[], axisWalls: Wall[], frame: Frame, seed: Vec): 'on' | 'off' {
  if (!axisWalls.length) return 'off';
  return compute(walls, frame, seed, false) === 'leak' ? 'on' : 'off';
}

// ------------------------------------------------------------------ 경로 → 꺾은선
let samplerPath: SVGPathElement | null = null;

function sampleSubpath(d: string, step: number): Vec[] {
  if (!samplerPath) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;left:-9999px');
    samplerPath = document.createElementNS(NS, 'path') as SVGPathElement;
    svg.appendChild(samplerPath);
    document.body.appendChild(svg);
  }
  const pts: Vec[] = [];
  try {
    samplerPath.setAttribute('d', d);
    const L = samplerPath.getTotalLength();
    const n = Math.min(3000, Math.max(2, Math.ceil(L / step)));
    for (let i = 0; i <= n; i++) {
      const q = samplerPath.getPointAtLength((L * i) / n);
      pts.push({ x: q.x, y: q.y });
    }
  } catch {
    /* 무시 */
  }
  return pts;
}

const polyCache = new Map<string, Vec[][]>();

/** 우리가 만드는 경로(M L H V Z, 그 밖에 A Q C T)를 꺾은선들로 (결과 캐시) */
export function pathToPolylines(d: string): Vec[][] {
  const hit = polyCache.get(d);
  if (hit) return hit;
  const r = pathToPolylinesRaw(d);
  if (polyCache.size > 2000) polyCache.clear();
  polyCache.set(d, r);
  return r;
}

/** SVG 호(A 명령)를 점들로: 끝점 표기 → 중심 표기 변환 (SVG 명세 F.6.5) */
function arcPoints(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: number, fs: number, x2: number, y2: number, out: Vec[]) {
  if (rx === 0 || ry === 0) {
    out.push({ x: x2, y: y2 });
    return;
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let k = Math.sqrt(Math.max(0, num / den));
  if (fa === fs) k = -k;
  const cxp = (k * rx * y1p) / ry;
  const cyp = (-k * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / 1.2));
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    out.push({ x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy });
  }
}

function bezierPoints(p: Vec[], out: Vec[]) {
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  const n = Math.max(4, Math.ceil(len / 1.2));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    if (p.length === 3) out.push({ x: u * u * p[0].x + 2 * u * t * p[1].x + t * t * p[2].x, y: u * u * p[0].y + 2 * u * t * p[1].y + t * t * p[2].y });
    else
      out.push({
        x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
        y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
      });
  }
}

/** 절대 좌표 명령(M L H V A Q T C Z)으로 된 경로를 꺾은선들로 */
function pathToPolylinesRaw(d: string): Vec[][] {
  const out: Vec[][] = [];
  let pts: Vec[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastQ: Vec | null = null;
  const flush = () => {
    if (pts.length > 1) out.push(pts);
    pts = [];
  };
  for (const m of d.matchAll(/([MLHVZAQCTS])([^MLHVZAQCTS]*)/gi)) {
    const c = m[1];
    const n = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
    if (c !== 'Q' && c !== 'T') lastQ = null;
    switch (c) {
      case 'M':
        flush();
        cx = n[0];
        cy = n[1];
        sx = cx;
        sy = cy;
        pts.push({ x: cx, y: cy });
        for (let i = 2; i + 1 < n.length; i += 2) {
          cx = n[i];
          cy = n[i + 1];
          pts.push({ x: cx, y: cy });
        }
        break;
      case 'L':
        for (let i = 0; i + 1 < n.length; i += 2) {
          cx = n[i];
          cy = n[i + 1];
          pts.push({ x: cx, y: cy });
        }
        break;
      case 'H':
        for (const v of n) {
          cx = v;
          pts.push({ x: cx, y: cy });
        }
        break;
      case 'V':
        for (const v of n) {
          cy = v;
          pts.push({ x: cx, y: cy });
        }
        break;
      case 'A':
        for (let i = 0; i + 6 < n.length + 0; i += 7) {
          arcPoints(cx, cy, n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4], n[i + 5], n[i + 6], pts);
          cx = n[i + 5];
          cy = n[i + 6];
        }
        break;
      case 'Q':
        for (let i = 0; i + 3 < n.length + 0; i += 4) {
          const ctrl = { x: n[i], y: n[i + 1] };
          bezierPoints([{ x: cx, y: cy }, ctrl, { x: n[i + 2], y: n[i + 3] }], pts);
          lastQ = ctrl;
          cx = n[i + 2];
          cy = n[i + 3];
        }
        break;
      case 'T':
        for (let i = 0; i + 1 < n.length; i += 2) {
          const ctrl: Vec = lastQ ? { x: 2 * cx - lastQ.x, y: 2 * cy - lastQ.y } : { x: cx, y: cy };
          bezierPoints([{ x: cx, y: cy }, ctrl, { x: n[i], y: n[i + 1] }], pts);
          lastQ = ctrl;
          cx = n[i];
          cy = n[i + 1];
        }
        break;
      case 'C':
        for (let i = 0; i + 5 < n.length + 0; i += 6) {
          bezierPoints([{ x: cx, y: cy }, { x: n[i], y: n[i + 1] }, { x: n[i + 2], y: n[i + 3] }, { x: n[i + 4], y: n[i + 5] }], pts);
          cx = n[i + 4];
          cy = n[i + 5];
        }
        break;
      case 'Z':
      case 'z':
        pts.push({ x: sx, y: sy });
        cx = sx;
        cy = sy;
        flush();
        break;
      default:
        // 소문자(상대 좌표) 등은 우리 경로에 없음: 브라우저로 샘플링
        flush();
        return [...out, ...[sampleSubpath(d, 1.2)].filter((p) => p.length > 1)];
    }
  }
  flush();
  return out;
}

// ------------------------------------------------------------------ 평면 그래프
interface Seg {
  a: Vec;
  b: Vec;
  /** 쪼갤 위치 (0~1) */
  cuts: number[];
}

const EPS = 1e-7;

function compute(walls: Wall[], frame: Frame, seed: Vec, useFrame: boolean): string | null | 'leak' {
  // 1) 선분 모으기
  const segs: Seg[] = [];
  const addPoly = (pts: Vec[]) => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
      segs.push({ a, b, cuts: [0, 1] });
    }
  };
  for (const w of walls) for (const pl of pathToPolylines(w.d)) addPoly(pl);
  if (useFrame) {
    const { x0, y0, x1, y1 } = frame;
    addPoly([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }]);
  }
  if (segs.length < 2) return 'leak';

  // 2) 교점 찾기 (격자로 후보 줄이기)
  const CELL = 12;
  const grid = new Map<string, number[]>();
  segs.forEach((s, i) => {
    const gx0 = Math.floor(Math.min(s.a.x, s.b.x) / CELL);
    const gx1 = Math.floor(Math.max(s.a.x, s.b.x) / CELL);
    const gy0 = Math.floor(Math.min(s.a.y, s.b.y) / CELL);
    const gy1 = Math.floor(Math.max(s.a.y, s.b.y) / CELL);
    for (let gx = gx0; gx <= gx1; gx++)
      for (let gy = gy0; gy <= gy1; gy++) {
        const k = gx + ',' + gy;
        const l = grid.get(k);
        if (l) l.push(i);
        else grid.set(k, [i]);
      }
  });
  const seen = new Set<number>();
  const N = segs.length;
  const TOL = 0.02; // px: 이만큼 가까우면 닿은 것으로
  const onSeg = (p: Vec, s: Seg): number | null => {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const L2 = dx * dx + dy * dy;
    const t = ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / L2;
    if (t < -EPS || t > 1 + EPS) return null;
    const qx = s.a.x + dx * t;
    const qy = s.a.y + dy * t;
    return Math.hypot(qx - p.x, qy - p.y) < TOL ? Math.max(0, Math.min(1, t)) : null;
  };
  for (const list of grid.values())
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const i = Math.min(list[x], list[y]);
        const j = Math.max(list[x], list[y]);
        const key = i * N + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const A = segs[i];
        const B = segs[j];
        const rx = A.b.x - A.a.x;
        const ry = A.b.y - A.a.y;
        const sx = B.b.x - B.a.x;
        const sy = B.b.y - B.a.y;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) > 1e-12) {
          const wx = B.a.x - A.a.x;
          const wy = B.a.y - A.a.y;
          const t = (wx * sy - wy * sx) / den;
          const u = (wx * ry - wy * rx) / den;
          if (t > -EPS && t < 1 + EPS && u > -EPS && u < 1 + EPS) {
            A.cuts.push(Math.max(0, Math.min(1, t)));
            B.cuts.push(Math.max(0, Math.min(1, u)));
            continue;
          }
        }
        // 평행하거나 끝점끼리 살짝 닿는 경우: 끝점이 다른 선분 위에 있으면 쪼갬
        for (const [P, S] of [[A.a, B], [A.b, B], [B.a, A], [B.b, A]] as [Vec, Seg][]) {
          const t = onSeg(P, S);
          if (t != null) S.cuts.push(t);
        }
      }

  // 3) 꼭짓점 합치기 + 간선
  const Q = 50; // 0.02px 격자로 반올림해 같은 점으로
  const vid = new Map<string, number>();
  const verts: Vec[] = [];
  const idOf = (p: Vec) => {
    const k = Math.round(p.x * Q) + ',' + Math.round(p.y * Q);
    let id = vid.get(k);
    if (id === undefined) {
      id = verts.length;
      verts.push(p);
      vid.set(k, id);
    }
    return id;
  };
  const adj: Set<number>[] = [];
  const link = (u: number, v: number) => {
    if (u === v) return;
    (adj[u] ??= new Set()).add(v);
    (adj[v] ??= new Set()).add(u);
  };
  for (const s of segs) {
    const ts = [...new Set(s.cuts.map((t) => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
    let prev = idOf(s.a);
    for (let k = 1; k < ts.length; k++) {
      const t = ts[k];
      const p = t >= 1 ? s.b : { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
      const id = idOf(p);
      link(prev, id);
      prev = id;
    }
  }

  // 4) 면 따라 돌기 (y 를 위로 뒤집어 반시계 = 유한 면)
  const nb: number[][] = verts.map((v, i) => {
    const l = [...(adj[i] ?? [])];
    return l.sort((p, q) => Math.atan2(-(verts[p].y - v.y), verts[p].x - v.x) - Math.atan2(-(verts[q].y - v.y), verts[q].x - v.x));
  });
  const used = new Set<string>();
  const faces: { cyc: number[]; area: number }[] = [];
  for (let u = 0; u < verts.length; u++)
    for (const v of nb[u]) {
      if (used.has(u + '>' + v)) continue;
      const cyc: number[] = [];
      let a = u;
      let b = v;
      let guard = 0;
      while (!used.has(a + '>' + b) && guard++ < 200000) {
        used.add(a + '>' + b);
        cyc.push(a);
        const l = nb[b];
        const i = l.indexOf(a);
        const c = l[(i - 1 + l.length) % l.length];
        a = b;
        b = c;
      }
      let area = 0;
      for (let k = 0; k < cyc.length; k++) {
        const p = verts[cyc[k]];
        const q = verts[cyc[(k + 1) % cyc.length]];
        area += p.x * -q.y - q.x * -p.y;
      }
      faces.push({ cyc, area: area / 2 });
    }

  // 5) 클릭한 점을 품는 가장 작은 유한 면
  const inside = (cyc: number[], p: Vec) => {
    let c = false;
    for (let i = 0, j = cyc.length - 1; i < cyc.length; j = i++) {
      const a = verts[cyc[i]];
      const b = verts[cyc[j]];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  let best: { cyc: number[]; area: number } | null = null;
  for (const f of faces) {
    if (f.area <= 1e-6) continue;
    if (best && f.area >= best.area) continue;
    if (inside(f.cyc, seed)) best = f;
  }
  if (!best) return 'leak';

  // 6) 경로 + 안에 떨어진 섬(다른 연결 성분의 바깥 경계)은 구멍으로
  const toD = (cyc: number[]) => {
    let d = '';
    cyc.forEach((id, k) => {
      const p = verts[id];
      d += (k ? 'L' : 'M') + f2(p.x) + ' ' + f2(p.y);
    });
    return d + 'Z';
  };
  let d = toD(best.cyc);
  const own = new Set(best.cyc);
  for (const f of faces) {
    if (f.area >= -1e-6 || f.cyc.some((id) => own.has(id))) continue;
    const p = verts[f.cyc[0]];
    if (inside(best.cyc, p) && !inside(f.cyc, seed)) d += toD(f.cyc);
  }
  return d;
}
