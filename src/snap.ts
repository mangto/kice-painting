import type { Doc, Id } from './types';
import type { Resolved } from './resolve';
import type { Vec } from './math/geom';
import { intersectCurves, nearestOnCurve, type Curve } from './curves';

export interface Inter extends Vec {
  ids: [string, string];
}

export interface SnapCurve {
  id: string;
  c: Curve;
}

export interface Snap extends Vec {
  kind: 'point' | 'intersection' | 'graph' | 'curve' | 'grid' | 'free';
  pointId?: Id;
  /** 곡선 위 (작도된 'on' 점으로 만들 수 있음) */
  on?: { id: Id; t: number };
  /** 교점 (작도된 'intersect' 점으로 만들 수 있음) */
  inter?: [string, string];
}

/** 화면에 보이는 곡선들 (스냅·선택 대상) */
export function buildCurves(doc: Doc, res: Resolved): SnapCurve[] {
  const s = doc.settings;
  const out: SnapCurve[] = [];
  if (s.axes.show) {
    if (s.ymin <= 0 && s.ymax >= 0) out.push({ id: 'axis-x', c: res.curves.get('axis-x')! });
    if (s.xmin <= 0 && s.xmax >= 0) out.push({ id: 'axis-y', c: res.curves.get('axis-y')! });
  }
  for (const o of doc.objects) {
    if (o.hidden) continue;
    if (o.kind === 'segment' || o.kind === 'circle' || o.kind === 'polygon' || o.kind === 'graph') {
      const c = res.curves.get(o.id);
      if (c) out.push({ id: o.id, c });
    }
  }
  return out;
}

export function findIntersections(curves: SnapCurve[]): Inter[] {
  const out: Inter[] = [];
  for (let i = 0; i < curves.length; i++)
    for (let j = i + 1; j < curves.length; j++) {
      for (const p of intersectCurves(curves[i].c, curves[j].c)) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        if (out.some((q) => Math.abs(q.x - p.x) < 1e-7 && Math.abs(q.y - p.y) < 1e-7)) continue;
        out.push({ x: p.x, y: p.y, ids: [curves[i].id, curves[j].id] });
      }
    }
  return out;
}

export interface SnapCtx {
  doc: Doc;
  res: Resolved;
  curves: SnapCurve[];
  inters: Inter[];
}

export function snapAt(
  ctx: SnapCtx,
  w: Vec,
  tol: number,
  opts: { noSnap?: boolean; excludePoint?: Id; excludeCurves?: Set<string>; noPoints?: boolean } = {},
): Snap {
  const s = ctx.doc.settings;
  const dist = (a: Vec, b: Vec) => Math.hypot((a.x - b.x) * s.sx, (a.y - b.y) * s.sy);
  if (opts.noSnap) return { ...w, kind: 'free' };
  const hidden = new Set(ctx.doc.objects.filter((o) => o.hidden).map((o) => o.id));
  let best: Snap | null = null;
  let bd = tol;
  if (!opts.noPoints)
    for (const [id, p] of ctx.res.pts) {
      if (id === opts.excludePoint || hidden.has(id)) continue;
      const d = dist(p, w);
      if (d < bd) {
        bd = d;
        best = { x: p.x, y: p.y, kind: 'point', pointId: id };
      }
    }
  if (best) return best;
  bd = tol;
  for (const p of ctx.inters) {
    if (opts.excludeCurves && (opts.excludeCurves.has(p.ids[0]) || opts.excludeCurves.has(p.ids[1]))) continue;
    const d = dist(p, w);
    if (d < bd) {
      bd = d;
      best = { x: p.x, y: p.y, kind: 'intersection', inter: p.ids };
    }
  }
  if (best) return best;
  bd = tol * 0.75;
  for (const { id, c } of ctx.curves) {
    if (opts.excludeCurves?.has(id)) continue;
    const n = nearestOnCurve(c, w, s.sx, s.sy);
    if (n.d < bd) {
      bd = n.d;
      const isGraph = c.k === 'fx' || c.k === 'poly';
      best = { x: n.x, y: n.y, kind: isGraph ? 'graph' : 'curve', on: c.k === 'outline' ? undefined : { id, t: n.t } };
    }
  }
  if (best) return best;
  if (s.grid.snap && s.grid.step > 0) {
    const st = s.grid.step;
    const g = { x: Math.round(w.x / st) * st, y: Math.round(w.y / st) * st };
    if (dist(g, w) < tol * 1.2) return { ...g, kind: 'grid' };
  }
  return { ...w, kind: 'free' };
}

/** 커서 근처의 곡선 (작도 도구에서 선/원/그래프 고르기) */
export function pickCurve(ctx: SnapCtx, w: Vec, tol: number, filter: (c: Curve, id: string) => boolean): string | null {
  const s = ctx.doc.settings;
  let best: string | null = null;
  let bd = tol;
  for (const { id, c } of ctx.curves) {
    if (!filter(c, id)) continue;
    const n = nearestOnCurve(c, w, s.sx, s.sy);
    if (n.d < bd) {
      bd = n.d;
      best = id;
    }
  }
  return best;
}

/** 'on' 점을 끌 때의 새 매개변수 */
export function nearestT(ctx: SnapCtx, curveId: Id, w: Vec): number | null {
  const c = ctx.res.curves.get(curveId);
  if (!c) return null;
  if (c.k === 'fx') return Math.max(c.a, Math.min(c.b, w.x));
  const n = nearestOnCurve(c, w, ctx.doc.settings.sx, ctx.doc.settings.sy);
  return Number.isFinite(n.d) ? n.t : null;
}
