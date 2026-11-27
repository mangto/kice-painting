import type { Doc, DotType, FillType, GraphObj, Label, LineStyle, Obj, PointObj } from './types';
import { toPoly } from './curves';
import type { Resolved } from './resolve';
import { compileFn } from './math/expr';
import { clipParam, norm, normDeg, type Vec } from './math/geom';
import { layoutMath, type MBox } from './mathText';
import { buildScope, expandLabel, hasDyn } from './dyn';
import { detectAxisMode, floodFillPath, type Wall } from './fill';
import { buildStats, type StatsCtx } from './stats';
import { innerFrame } from './frame';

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
      /** 자동 배치된 그래프 라벨: 수동 전환 시 쓸 매개변수와 오프셋 */
      auto?: { t: number; dx: number; dy: number };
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
  // 축·곡선은 축 이름이 들어갈 여백을 뺀 안쪽 범위에 그린다
  const frame = innerFrame(s);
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
    const xb = X(frame.xmax);
    const ya = Y(s.ymin);
    const yb = Y(frame.ymax);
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
  const autoQueue: GraphObj[] = [];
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
        if (o.labelAuto !== false && o.label.text.trim()) {
          autoQueue.push(o);
          return;
        }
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

  if (autoQueue.length) placeAutoLabels();

  /**
   * 그래프 라벨 자동 배치: 곡선 끝 부근의 여러 후보 위치 중
   * 표시 영역 안에 있고, 곡선·축·다른 라벨과 겹치지 않으며, 곡선 끝에 가까운 곳을 고른다.
   */
  function placeAutoLabels() {
    // 장애물: 그려진 모든 선(곡선·축·점선·호 등)을 3px 간격 점으로
    const obst: Vec[] = [];
    /** 라벨이 어느 곡선을 가리키는지 헷갈리지 않게 비교할 다른 곡선들의 점 (id 별) */
    const curvePts = new Map<string, Vec[]>();
    for (const e of out) {
      if (e.dr.t !== 'path' || !e.dr.stroke) continue;
      const pts = samplePath(e.dr.d, 3);
      obst.push(...pts);
      const o = doc.objects.find((x) => x.id === e.id);
      if (o && (o.kind === 'graph' || o.kind === 'segment' || o.kind === 'circle')) {
        const arr = curvePts.get(e.id) ?? [];
        arr.push(...pts);
        curvePts.set(e.id, arr);
      }
    }
    for (const e of out) if (e.dr.t === 'dot') obst.push({ x: e.dr.x, y: e.dr.y });
    const distToBox = (pts: Vec[], x0: number, y0: number, x1: number, y1: number) => {
      let m = Infinity;
      for (const q of pts) {
        const dx = Math.max(x0 - q.x, 0, q.x - x1);
        const dy = Math.max(y0 - q.y, 0, q.y - y1);
        const d = dx * dx + dy * dy;
        if (d < m) m = d;
      }
      return Math.sqrt(m);
    };
    // 이미 놓인 라벨 상자
    const boxes = out
      .filter((e) => e.dr.t === 'label')
      .map((e) => {
        const d = e.dr as Extract<Dr, { t: 'label' }>;
        return { x0: d.x0, y0: d.y0 - d.box.asc, x1: d.x0 + d.box.w, y1: d.y0 + d.box.desc };
      });
    const fx0 = X(s.xmin);
    const fx1 = X(s.xmax);
    const fy0 = Y(s.ymax);
    const fy1 = Y(s.ymin);
    const DIRS: [number, number, number][] = [
      [1, -1, 0], [1, 1, 0.3], [1, 0, 0.6], [-1, -1, 0.8], [-1, 1, 1], [0, -1, 1.2], [-1, 0, 1.4], [0, 1, 1.6],
    ];
    for (const o of autoQueue) {
      const g = res.graphs.get(o.id);
      if (!g) continue;
      const text = hasDyn(o.label.text) ? expandLabel(o.label.text, scope) : o.label.text;
      const box = layoutMath(text, st.fontSize, st.fontFamily, st.uprightCaps);
      const w = box.w;
      const h = box.asc + box.desc;
      // 후보 기준점: 곡선 전체 (마지막 조각의 끝에 가까울수록 우선)
      const cands: { p: Vec; t: number; rank: number }[] = [];
      g.lines.forEach((ln, li) => {
        const isLast = li === g.lines.length - 1;
        const step = Math.max(1, Math.floor(ln.length / 18));
        for (let k = ln.length - 1; k >= 0; k -= step) {
          const fromEnd = (ln.length - 1 - k) / Math.max(1, ln.length - 1);
          const fromStart = k / Math.max(1, ln.length - 1);
          const rank = isLast ? fromEnd * 14 : 6 + Math.min(fromStart, fromEnd) * 14 + (g.lines.length - 1 - li);
          cands.push({ p: P(ln[k]), t: ln[k].t, rank });
        }
      });
      let best: { cx: number; cy: number; t: number; ax: number; ay: number } | null = null;
      let bestScore = Infinity;
      for (const c of cands)
        for (const [ux, uy, bias] of DIRS)
          for (const far of [0, 7, 14]) {
          const cx = c.p.x + ux * (w / 2 + 4 + far);
          const cy = c.p.y + uy * (h / 2 + 3 + far * 0.6);
          const x0 = cx - w / 2;
          const x1 = cx + w / 2;
          const y0 = cy - h / 2;
          const y1 = cy + h / 2;
          const area = w * h;
          const ix = Math.max(0, Math.min(x1, fx1) - Math.max(x0, fx0));
          const iy = Math.max(0, Math.min(y1, fy1) - Math.max(y0, fy0));
          const outside = area - ix * iy;
          let hits = 0;
          for (const q of obst) if (q.x > x0 - 1.5 && q.x < x1 + 1.5 && q.y > y0 - 1.5 && q.y < y1 + 1.5) hits++;
          let lap = 0;
          for (const b of boxes) {
            // 다른 라벨과는 2px 이상 띄우기
            const ox = Math.max(0, Math.min(x1 + 2, b.x1) - Math.max(x0 - 2, b.x0));
            const oy = Math.max(0, Math.min(y1 + 2, b.y1) - Math.max(y0 - 2, b.y0));
            lap += ox * oy;
          }
          let score = outside * 4 + hits * 40 + lap * 12 + c.rank + bias * 2 + far * 0.5;
          if (score < bestScore) {
            // 다른 곡선이 자기 곡선보다 더 가까우면 헷갈리므로 감점
            const own = distToBox(curvePts.get(o.id) ?? [], x0, y0, x1, y1);
            let other = Infinity;
            for (const [cid, pts] of curvePts) if (cid !== o.id) other = Math.min(other, distToBox(pts, x0, y0, x1, y1));
            if (other < own + 6) score += (own + 6 - other) * 8;
          }
          if (score < bestScore) {
            bestScore = score;
            best = { cx, cy, t: c.t, ax: c.p.x, ay: c.p.y };
          }
        }
      if (!best) continue;
      const x0 = best.cx - w / 2;
      const y0 = best.cy + (box.asc - box.desc) / 2;
      boxes.push({ x0, y0: best.cy - h / 2, x1: x0 + w, y1: best.cy + h / 2 });
      out.push({
        id: o.id,
        layer: 10,
        dr: {
          t: 'label',
          ref: { id: o.id, field: 'label' },
          box,
          x0,
          y0,
          color: st.color,
          family: st.fontFamily,
          // 수동 배치 형식(align 'r')으로 바꿨을 때 같은 자리가 되도록
          auto: { t: best.t, dx: Math.round((best.cx - (best.ax + 3 + w / 2)) * 4) / 4, dy: Math.round((best.cy - best.ay) * 4) / 4 },
        },
      });
    }
  }

  return out.sort((a, b) => a.layer - b.layer);
}

let samplerSvg: SVGSVGElement | null = null;
let samplerPath: SVGPathElement | null = null;
const sampleCache = new Map<string, Vec[]>();

/** SVG 경로를 일정 간격의 점들로 (라벨 겹침 판정용) */
function samplePath(d: string, step: number): Vec[] {
  const hit = sampleCache.get(d);
  if (hit) return hit;
  const NS = 'http://www.w3.org/2000/svg';
  if (!samplerSvg) {
    samplerSvg = document.createElementNS(NS, 'svg') as SVGSVGElement;
    samplerSvg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;left:-9999px');
    samplerPath = document.createElementNS(NS, 'path') as SVGPathElement;
    samplerSvg.appendChild(samplerPath);
    document.body.appendChild(samplerSvg);
  }
  const pts: Vec[] = [];
  try {
    samplerPath!.setAttribute('d', d);
    const L = samplerPath!.getTotalLength();
    const n = Math.min(4000, Math.max(1, Math.ceil(L / step)));
    for (let i = 0; i <= n; i++) {
      const q = samplerPath!.getPointAtLength((L * i) / n);
      pts.push({ x: q.x, y: q.y });
    }
  } catch {
    /* 잘못된 경로 무시 */
  }
  if (sampleCache.size > 3000) sampleCache.clear();
  sampleCache.set(d, pts);
  return pts;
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
