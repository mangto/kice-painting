import type { Doc, DotType, FillType, Label, LineStyle, Obj, PointObj } from './types';
import type { Resolved } from './resolve';
import { compileFn } from './math/expr';
import { clipParam, norm, normDeg, type Vec } from './math/geom';
import { layoutMath, type MBox } from './mathText';
import { buildScope, expandLabel, hasDyn } from './dyn';
import { detectAxisMode, floodFillPath, type Wall } from './fill';
import { buildStats, type StatsCtx } from './stats';

export interface LabelRef {
  /** 객체 id 또는 'axes' */
  id: string;
  field: string;
}

export type Dr =
  | {
      t: 'path';
      d: string;
      stroke: string | null;
      width: number;
      dash: string | null;
      fill: string | null;
      round?: boolean;
      evenodd?: boolean;
    }
  | { t: 'dot'; x: number; y: number; r: number; hollow: boolean; color: string; width: number }
  | {
      t: 'label';
      ref: LabelRef;
      box: MBox;
      x0: number;
      y0: number;
      color: string;
      family: string;
    };

export interface Entry {
  id: string;
  layer: number;
  dr: Dr;
  hit?: 'stroke' | 'area';
  /** 영역 채우기 시 벽으로 쓰지 않음 (보조 점선 등) */
  noWall?: boolean;
}

export const HATCH_ID = 'kice-hatch';

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

export function polyPath(pts: Vec[], close = false): string {
  if (!pts.length) return '';
  let d = 'M' + f2(pts[0].x) + ' ' + f2(pts[0].y);
  for (let i = 1; i < pts.length; i++) d += 'L' + f2(pts[i].x) + ' ' + f2(pts[i].y);
  return close ? d + 'Z' : d;
}

export function dashFor(style: LineStyle, w: number): string | null {
  if (style === 'dashed') return `${f2(Math.max(3.2 * w, 2.4))} ${f2(Math.max(2.2 * w, 1.7))}`;
  if (style === 'dotted') return `0 ${f2(Math.max(1.9, w * 2.7))}`;
  return null;
}

/** 라벨 배치. align 문자: l(기준점 왼쪽), r(오른쪽), a(위), b(아래). 비어 있으면 중앙 */
export function placeLabel(box: MBox, ax: number, ay: number, lb: Label, align = '', gapPx = 3) {
  const h = box.asc + box.desc;
  let cx = ax;
  let cy = ay;
  if (align.includes('l')) cx = ax - gapPx - box.w / 2;
  if (align.includes('r')) cx = ax + gapPx + box.w / 2;
  if (align.includes('a')) cy = ay - gapPx - h / 2;
  if (align.includes('b')) cy = ay + gapPx + h / 2;
  cx += lb.dx;
  cy += lb.dy;
  return { x0: cx - box.w / 2, y0: cy + (box.asc - box.desc) / 2 };
}

export function buildScene(doc: Doc, res: Resolved): Entry[] {
  const s = doc.settings;
  const st = s.style;
  const X = (x: number) => x * s.sx;
  const Y = (y: number) => -y * s.sy;
  const P = (v: Vec): Vec => ({ x: X(v.x), y: Y(v.y) });
  const out: Entry[] = [];
  const frame = { xmin: s.xmin, xmax: s.xmax, ymin: s.ymin, ymax: s.ymax };
  const fillOf = (f: FillType) => (f === 'gray' ? st.fillColor : f === 'hatch' ? `url(#${HATCH_ID})` : null);
  const needScope = doc.objects.some((o) => hasLabelDyn(o));
  const scope = needScope ? buildScope(doc, res) : {};

  const label = (id: string, field: string, ax: number, ay: number, lb: Label, align = '', local?: Record<string, unknown>) => {
    if (!lb.text.trim()) return;
    const text = hasDyn(lb.text) ? expandLabel(lb.text, scope, local) : lb.text;
    const box = layoutMath(text, st.fontSize, st.fontFamily, st.uprightCaps);
    const { x0, y0 } = placeLabel(box, ax, ay, lb, align);
    out.push({ id, layer: 10, dr: { t: 'label', ref: { id, field }, box, x0, y0, color: st.color, family: st.fontFamily } });
  };
  const stroke = (id: string, layer: number, d: string, w: number, style: LineStyle, color = st.color, hit = true, noWall = false) => {
    out.push({
      id,
      layer,
      dr: { t: 'path', d, stroke: color, width: w, dash: dashFor(style, w), fill: null, round: style === 'dotted' },
      hit: hit ? 'stroke' : undefined,
      noWall,
    });
  };
  const area = (id: string, layer: number, d: string, fill: string | null, hit = true, evenodd = false) => {
    out.push({ id, layer, dr: { t: 'path', d, stroke: null, width: 0, dash: null, fill, evenodd }, hit: hit ? 'area' : undefined, noWall: true });
  };
  const dot = (id: string, p: Vec, type: DotType, layer = 8) => {
    if (type === 'none') return;
    out.push({
      id,
      layer,
      dr: {
        t: 'dot',
        x: p.x,
        y: p.y,
        r: type === 'hollow' ? st.dotRadius * 1.05 : st.dotRadius,
        hollow: type === 'hollow',
        color: st.color,
        width: st.lineWidth,
      },
    });
  };

  // ---- 좌표축 ----
  if (s.axes.show) {
    const ax = s.axes;
    const xa = X(s.xmin);
    const xb = X(s.xmax);
    const ya = Y(s.ymin);
    const yb = Y(s.ymax);
    const AL = 5.6;
    const AW = 1.85;
    const w = st.axisWidth;
    const c = st.axisColor;
    const cut = ax.arrows ? AL * 0.7 : 0;
    if (s.ymin <= 0 && s.ymax >= 0) {
      stroke('axes', 2, `M${f2(xa)} 0H${f2(xb - cut)}`, w, 'solid', c, false);
      if (ax.arrows) area('axes', 2, `M${f2(xb)} 0L${f2(xb - AL)} ${f2(-AW)}L${f2(xb - AL * 0.72)} 0L${f2(xb - AL)} ${f2(AW)}Z`, c, false);
      label('axes', 'xLabel', xb, 0, ax.xLabel, 'r');
    }
    if (s.xmin <= 0 && s.xmax >= 0) {
      stroke('axes', 2, `M0 ${f2(ya)}V${f2(yb + cut)}`, w, 'solid', c, false);
      if (ax.arrows) area('axes', 2, `M0 ${f2(yb)}L${f2(-AW)} ${f2(yb + AL)}L0 ${f2(yb + AL * 0.72)}L${f2(AW)} ${f2(yb + AL)}Z`, c, false);
      label('axes', 'yLabel', 0, yb, ax.yLabel, 'l');
    }
    if (ax.showO && s.xmin <= 0 && s.xmax >= 0 && s.ymin <= 0 && s.ymax >= 0) label('axes', 'oLabel', 0, 0, ax.oLabel, 'lb');
  }

  const sctx: StatsCtx = { out, st, P, label: (id, field, ax, ay, lb, align) => label(id, field, ax, ay, lb, align ?? '') };

  const seedRegions: Extract<Obj, { kind: 'region' }>[] = [];
  for (const o of doc.objects) {
    if (o.hidden) continue;
    if (o.kind === 'region' && o.mode === 'seed') seedRegions.push(o);
    else buildObj(o);
  }

  // ---- 클릭 영역 채우기: 다른 선들을 벽으로 사용 ----
  if (seedRegions.length) {
    const { walls, axisWalls } = wallsOf(out);
    const fr = { x0: X(s.xmin), y0: Y(s.ymax), x1: X(s.xmax), y1: Y(s.ymin) };
    for (const r of seedRegions) {
      const d = floodFillPath(walls, axisWalls, fr, P({ x: r.seedX, y: r.seedY }), r.axisWalls ?? 'auto');
      if (d) area(r.id, 0, d, fillOf(r.fill) ?? st.fillColor, true, true);
    }
  }

  function buildObj(o: Obj) {
    if (buildStats(sctx, o)) return;
    switch (o.kind) {
      case 'region': {
        const up = compileFn(o.upper, 'x').fn;
        const lo = compileFn(o.lower, 'x').fn;
        if (!up || !lo || !(o.xMax > o.xMin)) return;
        const N = 240;
        const top: Vec[] = [];
        const bot: Vec[] = [];
        for (let i = 0; i <= N; i++) {
          const x = o.xMin + ((o.xMax - o.xMin) * i) / N;
          const a = up(x);
          const b = lo(x);
          if (Number.isFinite(a) && Number.isFinite(b)) {
            top.push(P({ x, y: a }));
            bot.push(P({ x, y: b }));
          }
        }
        if (top.length < 2) return;
        area(o.id, 0, polyPath([...top, ...bot.reverse()], true), fillOf(o.fill) ?? st.fillColor);
        return;
      }
      case 'polygon': {
        const pts = o.pts.map((id) => res.pts.get(id)).filter(Boolean) as Vec[];
        if (pts.length < 2) return;
        const d = polyPath(pts.map(P), true);
        const fill = fillOf(o.fill);
        if (fill || !o.showStroke) area(o.id, 1, d, fill ?? 'transparent');
        if (o.showStroke) stroke(o.id, 5, d, st.lineWidth * o.stroke.width, o.stroke.style);
        return;
      }
      case 'circle': {
        const cg = res.circles.get(o.id);
        if (!cg) return;
        const c = cg.c;
        const cc = P(c);
        const rx = cg.r * s.sx;
        const ry = cg.r * s.sy;
        const w = st.curveWidth * o.stroke.width;
        const fill = fillOf(o.fill);
        let d: string;
        let fillD: string | null = null;
        if (!o.arc) {
          d = `M${f2(cc.x + rx)} ${f2(cc.y)}A${f2(rx)} ${f2(ry)} 0 1 0 ${f2(cc.x - rx)} ${f2(cc.y)}A${f2(rx)} ${f2(ry)} 0 1 0 ${f2(cc.x + rx)} ${f2(cc.y)}Z`;
          fillD = d;
        } else {
          const a0 = (o.start * Math.PI) / 180;
          const a1 = (o.end * Math.PI) / 180;
          const p0 = P({ x: c.x + cg.r * Math.cos(a0), y: c.y + cg.r * Math.sin(a0) });
          const p1 = P({ x: c.x + cg.r * Math.cos(a1), y: c.y + cg.r * Math.sin(a1) });
          const span = normDeg(o.end - o.start) || 360;
          const large = span > 180 ? 1 : 0;
          const arc = `A${f2(rx)} ${f2(ry)} 0 ${large} 0 ${f2(p1.x)} ${f2(p1.y)}`;
          d = o.sector ? `M${f2(cc.x)} ${f2(cc.y)}L${f2(p0.x)} ${f2(p0.y)}${arc}Z` : `M${f2(p0.x)} ${f2(p0.y)}${arc}`;
          if (o.sector) fillD = d;
        }
        if (fill && fillD) area(o.id, 1, fillD, fill, false);
        stroke(o.id, 5, d, w, o.stroke.style);
        if (o.label.text) {
          const am = o.arc ? ((o.start + (normDeg(o.end - o.start) || 360) / 2) * Math.PI) / 180 : Math.PI / 4;
          const lp = P({ x: c.x + cg.r * Math.cos(am), y: c.y + cg.r * Math.sin(am) });
          label(o.id, 'label', lp.x, lp.y, o.label, '', { r: cg.r });
        }
        return;
      }
      case 'segment': {
        const a = res.pts.get(o.a);
        const b = res.pts.get(o.b);
        if (!a || !b) return;
        const dvec = { x: b.x - a.x, y: b.y - a.y };
        let p0: Vec = a;
        let p1: Vec = b;
        if (o.mode !== 'segment') {
          const r = clipParam(a, dvec, frame, o.mode === 'ray' ? 0 : -1e9, 1e9);
          if (!r) return;
          p0 = { x: a.x + dvec.x * r[0], y: a.y + dvec.y * r[0] };
          p1 = { x: a.x + dvec.x * r[1], y: a.y + dvec.y * r[1] };
        }
        const w = st.lineWidth * o.stroke.width;
        stroke(o.id, 5, polyPath([P(p0), P(p1)]), w, o.stroke.style);
        const pa = P(a);
        const pb = P(b);
        const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
        if (o.ticks > 0) {
          const u = norm({ x: pb.x - pa.x, y: pb.y - pa.y });
          const n = { x: -u.y, y: u.x };
          let d = '';
          for (let k = 0; k < o.ticks; k++) {
            const off = (k - (o.ticks - 1) / 2) * 2;
            const cx = mid.x + u.x * off;
            const cy = mid.y + u.y * off;
            d += `M${f2(cx - n.x * 3)} ${f2(cy - n.y * 3)}L${f2(cx + n.x * 3)} ${f2(cy + n.y * 3)}`;
          }
          stroke(o.id, 6, d, st.lineWidth * 0.9, 'solid', st.color, false, true);
        }
        label(o.id, 'label', mid.x, mid.y, o.label, '', { len: Math.hypot(dvec.x, dvec.y) });
        return;
      }
      case 'angle': {
        const a = res.pts.get(o.a);
        const c = res.pts.get(o.o);
        const b = res.pts.get(o.b);
        if (!a || !b || !c) return;
        const po = P(c);
        const u = norm({ x: X(a.x) - po.x, y: Y(a.y) - po.y });
        const v = norm({ x: X(b.x) - po.x, y: Y(b.y) - po.y });
        const r = o.radius;
        const w = st.lineWidth * 0.9;
        let bis = norm({ x: u.x + v.x, y: u.y + v.y });
        if (Math.hypot(u.x + v.x, u.y + v.y) < 1e-6) bis = { x: -u.y, y: u.x };
        if (o.right) {
          const p1 = { x: po.x + u.x * r, y: po.y + u.y * r };
          const p2 = { x: po.x + (u.x + v.x) * r, y: po.y + (u.y + v.y) * r };
          const p3 = { x: po.x + v.x * r, y: po.y + v.y * r };
          if (o.fill) area(o.id, 1, polyPath([po, p1, p2, p3], true), st.fillColor, false);
          stroke(o.id, 6, polyPath([p1, p2, p3]), w, 'solid', st.color, true, true);
        } else {
          const sweep = u.x * v.y - u.y * v.x > 0 ? 1 : 0;
          let d = '';
          for (let k = 0; k < Math.max(1, o.count); k++) {
            const rr = r + k * 2.2;
            d += `M${f2(po.x + u.x * rr)} ${f2(po.y + u.y * rr)}A${f2(rr)} ${f2(rr)} 0 0 ${sweep} ${f2(po.x + v.x * rr)} ${f2(po.y + v.y * rr)}`;
          }
          if (o.fill)
            area(
              o.id,
              1,
              `M${f2(po.x)} ${f2(po.y)}L${f2(po.x + u.x * r)} ${f2(po.y + u.y * r)}A${f2(r)} ${f2(r)} 0 0 ${sweep} ${f2(po.x + v.x * r)} ${f2(po.y + v.y * r)}Z`,
              st.fillColor,
              false,
            );
          stroke(o.id, 6, d, w, 'solid', st.color, true, true);
        }
        const ang = Math.acos(Math.max(-1, Math.min(1, ((a.x - c.x) * (b.x - c.x) + (a.y - c.y) * (b.y - c.y)) / (Math.hypot(a.x - c.x, a.y - c.y) * Math.hypot(b.x - c.x, b.y - c.y) || 1))));
        const lr = r + (o.count - 1) * 2.2 + st.fontSize * 0.55;
        label(o.id, 'label', po.x + bis.x * lr, po.y + bis.y * lr, o.label, '', { deg: (ang * 180) / Math.PI, rad: ang });
        return;
      }
      case 'graph': {
        const g = res.graphs.get(o.id);
        if (!g || !g.lines.length) return;
        const d = g.lines.map((ln) => polyPath(ln.map(P))).join('');
        stroke(o.id, 3, d, st.curveWidth * o.stroke.width, o.stroke.style);
        // 정의역 끝의 점
        const first = g.lines[0][0];
        const lastLine = g.lines[g.lines.length - 1];
        const last = lastLine[lastLine.length - 1];
        if (o.startDot !== 'none' && Math.abs(first.t - o.tMin) < 1e-9) dot(o.id, P(first), o.startDot, 9);
        if (o.endDot !== 'none' && Math.abs(last.t - o.tMax) < 1e-9) dot(o.id, P(last), o.endDot, 9);
        const anchor = o.labelT != null ? g.at(o.labelT) : g.end;
        if (anchor) {
          const pa = P(anchor);
          label(o.id, 'label', pa.x, pa.y, o.label, 'r');
        }
        return;
      }
      case 'point':
        buildPoint(o);
        return;
      case 'text': {
        const p = P(o);
        label(o.id, 'label', p.x, p.y, o.label);
        return;
      }
    }
  }

  function buildPoint(o: PointObj) {
    const v = res.pts.get(o.id);
    if (!v) return;
    const p = P(v);
    const aw = st.auxWidth;
    const local = { x: v.x, y: v.y };
    if (o.projX) {
      stroke(o.id, 4, `M${f2(p.x)} ${f2(p.y)}L${f2(p.x)} 0`, aw, 'dotted', st.color, false, true);
      label(o.id, 'projXLabel', p.x, 0, o.projXLabel, v.y >= 0 ? 'b' : 'a', local);
    }
    if (o.projY) {
      stroke(o.id, 4, `M${f2(p.x)} ${f2(p.y)}L0 ${f2(p.y)}`, aw, 'dotted', st.color, false, true);
      label(o.id, 'projYLabel', 0, p.y, o.projYLabel, v.x >= 0 ? 'l' : 'r', local);
    }
    dot(o.id, p, o.dot);
    label(o.id, 'label', p.x, p.y, o.label, '', local);
  }

  return out.sort((a, b) => a.layer - b.layer);
}

function wallsOf(entries: Entry[]): { walls: Wall[]; axisWalls: Wall[] } {
  const we = entries.filter((e) => e.dr.t === 'path' && e.dr.stroke && !e.noWall && e.layer > 0);
  return {
    walls: we.filter((e) => e.id !== 'axes').map((e) => ({ d: (e.dr as { d: string }).d })),
    axisWalls: we.filter((e) => e.id === 'axes').map((e) => ({ d: (e.dr as { d: string }).d })),
  };
}

/** 영역 채우기 도구: 클릭한 위치에서 축 경계 사용 여부를 정해 고정 */
export function axisModeAt(doc: Doc, entries: Entry[], seedWorld: Vec): 'on' | 'off' {
  const s = doc.settings;
  const { walls, axisWalls } = wallsOf(entries);
  const fr = { x0: s.xmin * s.sx, y0: -s.ymax * s.sy, x1: s.xmax * s.sx, y1: -s.ymin * s.sy };
  return detectAxisMode(walls, axisWalls, fr, { x: seedWorld.x * s.sx, y: -seedWorld.y * s.sy });
}

function hasLabelDyn(o: Obj): boolean {
  switch (o.kind) {
    case 'point':
      return hasDyn(o.label.text) || hasDyn(o.projXLabel.text) || hasDyn(o.projYLabel.text);
    case 'region':
      return false;
    case 'polygon':
      return false;
    default:
      return 'label' in o && !!o.label && hasDyn((o.label as Label).text);
  }
}
