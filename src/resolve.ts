import type { CircleObj, Doc, GraphObj, Id, Obj, PointObj, Settings } from './types';
import { compileFn } from './math/expr';
import { clipParam, type TPt, type Vec } from './math/geom';
import { intersectCurves, pointOnCurve, tangentDir, type Curve } from './curves';
import { innerFrame, type FrameBox } from './frame';

export interface GraphInfo {
  id: Id;
  obj: GraphObj;
  lines: TPt[][];
  err: string | null;
  at: (t: number) => Vec | null;
  end: Vec | null;
  /** y=f(x) 인 경우의 f */
  f: ((x: number) => number) | null;
}

export interface Resolved {
  pts: Map<Id, Vec>;
  graphs: Map<Id, GraphInfo>;
  /** 객체 id(및 'axis-x', 'axis-y') → 곡선 */
  curves: Map<string, Curve>;
  circles: Map<Id, { c: Vec; r: number }>;
}

// ---------------- 그래프 샘플링 ----------------
const sampleCache = new Map<string, TPt[][]>();

function sampleFx(f: (x: number) => number, a: number, b: number, lo: number, hi: number, sy: number): TPt[][] {
  const lines: TPt[][] = [];
  let cur: TPt[] = [];
  const ok = (y: number) => Number.isFinite(y) && y >= lo && y <= hi;
  const flush = () => {
    if (cur.length > 1) lines.push(cur);
    cur = [];
  };
  const push = (x: number, y: number) => {
    const last = cur[cur.length - 1];
    if (!last || last.x !== x) cur.push({ x, y, t: x });
  };
  const edge = (xin: number, xout: number) => {
    let A = xin;
    let B = xout;
    for (let k = 0; k < 44; k++) {
      const m = (A + B) / 2;
      if (ok(f(m))) A = m;
      else B = m;
    }
    return A;
  };
  const seg = (x0: number, y0: number, x1: number, y1: number, depth: number): void => {
    const in0 = ok(y0);
    const in1 = ok(y1);
    if (in0 && in1) {
      if (depth < 8 && Math.abs(y1 - y0) * sy > 2.5) {
        const xm = (x0 + x1) / 2;
        const ym = f(xm);
        seg(x0, y0, xm, ym, depth + 1);
        seg(xm, ym, x1, y1, depth + 1);
        return;
      }
      push(x0, y0);
      push(x1, y1);
      return;
    }
    if (in0 && !in1) {
      const xe = edge(x0, x1);
      seg(x0, y0, xe, f(xe), depth);
      flush();
      return;
    }
    if (!in0 && in1) {
      flush();
      const xs = edge(x1, x0);
      seg(xs, f(xs), x1, y1, depth);
      return;
    }
    if (depth < 4) {
      const xm = (x0 + x1) / 2;
      const ym = f(xm);
      seg(x0, y0, xm, ym, depth + 1);
      seg(xm, ym, x1, y1, depth + 1);
    } else flush();
  };
  const N = 240;
  let x0 = a;
  let y0 = f(a);
  for (let i = 1; i <= N; i++) {
    const x1 = a + ((b - a) * i) / N;
    const y1 = f(x1);
    seg(x0, y0, x1, y1, 0);
    x0 = x1;
    y0 = y1;
  }
  flush();
  return lines;
}

function sampleParam(fx: (t: number) => number, fy: (t: number) => number, a: number, b: number, sx: number, sy: number): TPt[][] {
  const lines: TPt[][] = [];
  let cur: TPt[] = [];
  const P = (t: number): TPt => ({ x: fx(t), y: fy(t), t });
  const fin = (p: TPt) => Number.isFinite(p.x) && Number.isFinite(p.y);
  const flush = () => {
    if (cur.length > 1) lines.push(cur);
    cur = [];
  };
  const seg = (p: TPt, q: TPt, depth: number): void => {
    if (!fin(p) || !fin(q)) {
      flush();
      return;
    }
    if (depth < 7 && Math.hypot((q.x - p.x) * sx, (q.y - p.y) * sy) > 3) {
      const m = P((p.t + q.t) / 2);
      seg(p, m, depth + 1);
      seg(m, q, depth + 1);
      return;
    }
    if (!cur.length) cur.push(p);
    cur.push(q);
  };
  const N = 300;
  let p = P(a);
  for (let i = 1; i <= N; i++) {
    const q = P(a + ((b - a) * i) / N);
    seg(p, q, 0);
    p = q;
  }
  flush();
  return lines;
}

function graphInfo(g: GraphObj, s: Settings, fr: FrameBox): GraphInfo {
  if (sampleCache.size > 300) sampleCache.clear();
  if (g.type === 'fx') {
    const c = compileFn(g.expr, 'x');
    const f = c.fn;
    if (!f) return { id: g.id, obj: g, lines: [], err: c.err, at: () => null, end: null, f: null };
    // 정의역을 표시 영역(축 범위) 안으로 자름
    const a = Math.max(g.tMin, fr.xmin);
    const b = Math.min(g.tMax, fr.xmax);
    const key = ['fx', g.expr, a, b, fr.ymin, fr.ymax, s.sy].join('|');
    let lines = sampleCache.get(key);
    if (!lines) {
      lines = b > a ? sampleFx(f, a, b, fr.ymin, fr.ymax, s.sy) : [];
      sampleCache.set(key, lines);
    }
    const last = lines[lines.length - 1];
    return {
      id: g.id,
      obj: g,
      lines,
      err: lines.length ? null : '표시할 곡선이 없습니다 (정의역/표시 범위 확인)',
      at: (t) => {
        const y = f(t);
        return Number.isFinite(y) ? { x: t, y } : null;
      },
      end: last ? last[last.length - 1] : null,
      f,
    };
  }
  const cx = compileFn(g.exprX, 't');
  const cy = compileFn(g.exprY, 't');
  if (!cx.fn || !cy.fn) return { id: g.id, obj: g, lines: [], err: cx.err || cy.err, at: () => null, end: null, f: null };
  const fx = cx.fn;
  const fy = cy.fn;
  const key = ['p', g.exprX, g.exprY, g.tMin, g.tMax, s.sx, s.sy].join('|');
  let lines = sampleCache.get(key);
  if (!lines) {
    lines = g.tMax > g.tMin ? sampleParam(fx, fy, g.tMin, g.tMax, s.sx, s.sy) : [];
    sampleCache.set(key, lines);
  }
  const last = lines[lines.length - 1];
  return {
    id: g.id,
    obj: g,
    lines,
    err: lines.length ? null : '표시할 곡선이 없습니다',
    at: (t) => {
      const x = fx(t);
      const y = fy(t);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    },
    end: last ? last[last.length - 1] : null,
    f: null,
  };
}

// ---------------- 기하 계산 ----------------
const unit = (v: Vec): Vec => {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
};

export function circumcircle(a: Vec, b: Vec, c: Vec): { c: Vec; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { c: { x: ux, y: uy }, r: Math.hypot(a.x - ux, a.y - uy) };
}

export function incircle(A: Vec, B: Vec, C: Vec): { c: Vec; r: number } | null {
  const a = Math.hypot(B.x - C.x, B.y - C.y);
  const b = Math.hypot(A.x - C.x, A.y - C.y);
  const c = Math.hypot(A.x - B.x, A.y - B.y);
  const p = a + b + c;
  const area = Math.abs((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y)) / 2;
  if (p < 1e-12 || area < 1e-12) return null;
  return { c: { x: (a * A.x + b * B.x + c * C.x) / p, y: (a * A.y + b * B.y + c * C.y) / p }, r: (2 * area) / p };
}

const memo = new WeakMap<Doc, Resolved>();

export function resolve(doc: Doc): Resolved {
  const hit = memo.get(doc);
  if (hit) return hit;
  const s = doc.settings;
  const frame = innerFrame(s);
  const graphs = new Map<Id, GraphInfo>();
  const curves = new Map<string, Curve>();
  const pts = new Map<Id, Vec>();
  const circles = new Map<Id, { c: Vec; r: number }>();
  const kinds = new Map<Id, Obj['kind']>();
  for (const o of doc.objects) kinds.set(o.id, o.kind);

  curves.set('axis-x', { k: 'line', p: { x: 0, y: 0 }, d: { x: 1, y: 0 }, t0: frame.xmin, t1: frame.xmax });
  curves.set('axis-y', { k: 'line', p: { x: 0, y: 0 }, d: { x: 0, y: 1 }, t0: frame.ymin, t1: frame.ymax });

  for (const o of doc.objects) {
    if (o.kind !== 'graph') continue;
    const g = graphInfo(o, s, frame);
    graphs.set(o.id, g);
    if (!g.lines.length) continue;
    curves.set(o.id, g.f ? { k: 'fx', f: g.f, a: o.tMin, b: o.tMax, lines: g.lines } : { k: 'poly', lines: g.lines });
  }

  const P = (id: Id | undefined) => (id ? pts.get(id) : undefined);
  const lineOf = (id: Id | undefined) => {
    const c = id ? curves.get(id) : undefined;
    return c && c.k === 'line' ? c : undefined;
  };
  const graphAt = (id: Id) => graphs.get(id)?.at;
  const dirOf = (d: { line?: Id; a?: Id; b?: Id }): Vec | null | undefined => {
    if (d.line) {
      const l = lineOf(d.line);
      return l ? l.d : undefined;
    }
    const a = P(d.a);
    const b = P(d.b);
    if (!a || !b) return undefined;
    return { x: b.x - a.x, y: b.y - a.y };
  };

  /** true: 처리 끝 (성공 또는 계산 불가), false: 의존 대상 대기 */
  const tryPoint = (o: PointObj): boolean => {
    const d = o.def;
    const set = (v: Vec | null | undefined) => {
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) pts.set(o.id, v);
      return true;
    };
    switch (d.type) {
      case 'free':
        return set({ x: o.x, y: o.y });
      case 'on': {
        const c = curves.get(d.id);
        if (!c) return !kinds.has(d.id) && d.id !== 'axis-x' && d.id !== 'axis-y' ? set({ x: o.x, y: o.y }) : false;
        return set(pointOnCurve(c, d.t, graphAt(d.id)));
      }
      case 'midpoint': {
        const a = P(d.a);
        const b = P(d.b);
        if (!a || !b) return false;
        return set({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
      case 'intersect': {
        const c1 = curves.get(d.o1);
        const c2 = curves.get(d.o2);
        if (!c1 || !c2) return false;
        const cand = intersectCurves(c1, c2);
        let best: Vec | null = null;
        let bd = Infinity;
        for (const q of cand) {
          const dd = Math.hypot((q.x - o.x) * s.sx, (q.y - o.y) * s.sy);
          if (dd < bd) {
            bd = dd;
            best = q;
          }
        }
        return set(best);
      }
      case 'foot': {
        const p = P(d.p);
        const l = lineOf(d.line);
        if (!p || !l) return false;
        const dd = l.d.x * l.d.x + l.d.y * l.d.y;
        if (!dd) return true;
        const t = ((p.x - l.p.x) * l.d.x + (p.y - l.p.y) * l.d.y) / dd;
        return set({ x: l.p.x + l.d.x * t, y: l.p.y + l.d.y * t });
      }
      case 'reflect': {
        const p = P(d.p);
        if (!p) return false;
        if (kinds.get(d.over) === 'point') {
          const c = P(d.over);
          if (!c) return false;
          return set({ x: 2 * c.x - p.x, y: 2 * c.y - p.y });
        }
        const l = lineOf(d.over);
        if (!l) return false;
        const dd = l.d.x * l.d.x + l.d.y * l.d.y;
        if (!dd) return true;
        const t = ((p.x - l.p.x) * l.d.x + (p.y - l.p.y) * l.d.y) / dd;
        const fx = l.p.x + l.d.x * t;
        const fy = l.p.y + l.d.y * t;
        return set({ x: 2 * fx - p.x, y: 2 * fy - p.y });
      }
      case 'rotate': {
        const p = P(d.p);
        const c = P(d.c);
        if (!p || !c) return false;
        const a = (d.deg * Math.PI) / 180;
        const vx = p.x - c.x;
        const vy = p.y - c.y;
        return set({ x: c.x + vx * Math.cos(a) - vy * Math.sin(a), y: c.y + vx * Math.sin(a) + vy * Math.cos(a) });
      }
      case 'center': {
        const c = circles.get(d.circle);
        if (!c) return false;
        return set(c.c);
      }
      case 'regcenter': {
        const a = P(d.a);
        const b = P(d.b);
        if (!a || !b) return false;
        const n = Math.max(3, Math.round(d.n));
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const nn = unit({ x: -(b.y - a.y), y: b.x - a.x });
        const h = len / 2 / Math.tan(Math.PI / n);
        return set({ x: (a.x + b.x) / 2 + nn.x * h, y: (a.y + b.y) / 2 + nn.y * h });
      }
      case 'perpdir':
      case 'pardir': {
        const p = P(d.p);
        const dir = dirOf(d);
        if (!p || dir === undefined) return false;
        if (!dir || (!dir.x && !dir.y)) return true;
        const u = unit(dir);
        const v = d.type === 'perpdir' ? { x: -u.y, y: u.x } : u;
        return set({ x: p.x + v.x, y: p.y + v.y });
      }
      case 'bisdir': {
        const a = P(d.a);
        const c = P(d.o);
        const b = P(d.b);
        if (!a || !b || !c) return false;
        const u = unit({ x: a.x - c.x, y: a.y - c.y });
        const v = unit({ x: b.x - c.x, y: b.y - c.y });
        let w = { x: u.x + v.x, y: u.y + v.y };
        if (Math.hypot(w.x, w.y) < 1e-9) w = { x: -u.y, y: u.x };
        w = unit(w);
        return set({ x: c.x + w.x, y: c.y + w.y });
      }
      case 'tangent': {
        const p = P(d.p);
        const c = curves.get(d.obj);
        if (!p || !c) return false;
        const t = tangentDir(c, p, s.sx, s.sy, graphAt(d.obj));
        if (!t) return true;
        const u = unit(t);
        return set({ x: p.x + u.x, y: p.y + u.y });
      }
    }
  };

  const tryCircle = (o: CircleObj): boolean => {
    let res: { c: Vec; r: number } | null = null;
    if (o.def === 'radius' || o.def === 'through') {
      const c = P(o.c);
      if (!c) return false;
      if (o.def === 'radius') res = { c, r: o.r };
      else {
        const p = P(o.p);
        if (!p) return false;
        res = { c, r: Math.hypot(p.x - c.x, p.y - c.y) };
      }
    } else {
      const ps = (o.pts ?? []).map(P);
      if (ps.length < 3 || ps.some((v) => !v)) return false;
      res = o.def === 'circum' ? circumcircle(ps[0]!, ps[1]!, ps[2]!) : incircle(ps[0]!, ps[1]!, ps[2]!);
    }
    if (res && res.r > 0) {
      circles.set(o.id, res);
      curves.set(o.id, { k: 'circle', c: res.c, r: res.r, arc: o.arc ? [o.start, o.end] : null });
    }
    return true;
  };

  const tryObj = (o: Obj): boolean => {
    switch (o.kind) {
      case 'point':
        return tryPoint(o);
      case 'segment': {
        const a = P(o.a);
        const b = P(o.b);
        if (!a || !b) return false;
        const d = { x: b.x - a.x, y: b.y - a.y };
        let t0 = 0;
        let t1 = 1;
        if (o.mode !== 'segment') {
          const r = clipParam(a, d, frame, o.mode === 'ray' ? 0 : -1e9, 1e9);
          if (r) [t0, t1] = r;
        }
        curves.set(o.id, { k: 'line', p: a, d, t0, t1 });
        return true;
      }
      case 'circle':
        return tryCircle(o);
      case 'polygon': {
        const ps = o.pts.map(P);
        if (ps.some((v) => !v)) return false;
        if (ps.length >= 2) curves.set(o.id, { k: 'outline', pts: ps as Vec[] });
        return true;
      }
      default:
        return true;
    }
  };

  let pending = doc.objects.filter((o) => o.kind === 'point' || o.kind === 'segment' || o.kind === 'circle' || o.kind === 'polygon');
  for (let pass = 0; pass < 64 && pending.length; pass++) {
    const next = pending.filter((o) => !tryObj(o));
    if (next.length === pending.length) break;
    pending = next;
  }

  const r = { pts, graphs, curves, circles };
  memo.set(doc, r);
  return r;
}

/** 작도된 점의 저장 좌표를 현재 계산값으로 맞춘다 (교점 선택의 연속성 유지) */
export function syncDerived(doc: Doc, hintFrom?: Doc) {
  if (hintFrom) {
    const prev = resolve(hintFrom);
    for (const o of doc.objects)
      if (o.kind === 'point' && o.def.type !== 'free') {
        const v = prev.pts.get(o.id);
        if (v) {
          o.x = v.x;
          o.y = v.y;
        }
      }
  }
  const res = resolve(doc);
  for (const o of doc.objects)
    if (o.kind === 'point' && o.def.type !== 'free') {
      const v = res.pts.get(o.id);
      if (v) {
        o.x = v.x;
        o.y = v.y;
      }
    }
}
