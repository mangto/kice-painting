import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore, type Tool } from '../store';
import { resolve } from '../resolve';
import { axisModeAt, buildScene, HATCH_ID, type LabelRef } from '../scene';
import { buildCurves, findIntersections, nearestT, pickCurve, snapAt, type Snap, type SnapCtx } from '../snap';
import { SceneView } from './SceneView';
import { canvasRefs } from '../export';
import { closure, deleteIds, duplicate, findObj, getLabel, isPlaced, moveObjects, pasteObjects, refsOf } from '../ops';
import {
  helperPoint, newAngle, newBag, newCards, newCircle, newDataTable, newDice, newPoint, newPolygon, newRoads, newRoundTable,
  newSeedRegion, newSegment, newText, nextPointLabel,
} from '../defaults';
import { BALL_GRAD } from '../stats';
import type { Doc, Id, Obj, PointDef, PointObj } from '../types';
import type { Vec } from '../math/geom';
import type { Curve } from '../curves';
import { addGraph, fitFrameToContent, saveProject } from '../actions';

interface Drag {
  kind: 'pan' | 'obj' | 'label' | 'box' | 'frame';
  /** 'frame': 움직이는 테두리 (l r t b 조합) */
  edges?: string;
  sx: number;
  sy: number;
  pan?: { x: number; y: number };
  id?: Id;
  ref?: LabelRef;
  l0?: { dx: number; dy: number };
  w0?: Vec;
  additive?: boolean;
  moved: boolean;
}

/** 작도 도구가 차례로 고르는 대상: P 점, L 직선(선분·축), C 곡선(원·그래프·직선), X 점 또는 직선 */
type Pick = 'P' | 'L' | 'C' | 'X';
const SPECS: Partial<Record<Tool, Pick[]>> = {
  segment: ['P', 'P'],
  line: ['P', 'P'],
  ray: ['P', 'P'],
  circle: ['P', 'P'],
  angle: ['P', 'P', 'P'],
  right: ['P', 'P', 'P'],
  midpoint: ['P', 'P'],
  foot: ['P', 'L'],
  perp: ['P', 'L'],
  parallel: ['P', 'L'],
  perpbis: ['P', 'P'],
  anglebis: ['P', 'P', 'P'],
  tangent: ['P', 'C'],
  circum: ['P', 'P', 'P'],
  incircle: ['P', 'P', 'P'],
  reflect: ['P', 'X'],
  regular: ['P', 'P'],
};

const SEL = '#2f6fed';
const isLine = (c: Curve) => c.k === 'line';
const isTangentable = (c: Curve) => c.k === 'circle' || c.k === 'fx' || c.k === 'poly' || c.k === 'line';

export function Canvas({ onCursor }: { onCursor: (w: Vec | null, snap: Snap['kind'] | null) => void }) {
  const doc = useStore((s) => s.doc);
  const sel = useStore((s) => s.sel);
  const tool = useStore((s) => s.tool);
  const fitSeq = useStore((s) => s.fitSeq);
  const regularN = useStore((s) => s.regularN);

  const res = useMemo(() => resolve(doc), [doc]);
  const entries = useMemo(() => buildScene(doc, res), [doc, res]);
  const curves = useMemo(() => buildCurves(doc, res), [doc, res]);
  const inters = useMemo(() => findIntersections(curves), [curves]);
  const ctxRef = useRef<SnapCtx>({ doc, res, curves, inters });
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  ctxRef.current = { doc, res, curves, inters };

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const contentRef = useRef<SVGGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ z: 2.2, x: 400, y: 300 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [cursor, setCursor] = useState<Snap | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [box, setBox] = useState<{ a: Vec; b: Vec } | null>(null);
  const [pending, setPendingState] = useState<Id[]>([]);
  const pendingRef = useRef<Id[]>([]);
  const setPending = (p: Id[]) => {
    pendingRef.current = p;
    setPendingState(p);
  };
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);
  const [spaceDown, setSpaceDown] = useState(false);

  useLayoutEffect(() => {
    canvasRefs.svg = svgRef.current;
    canvasRefs.content = contentRef.current;
  });

  // ---- 화면 맞춤 ----
  const fit = () => {
    const el = wrapRef.current;
    if (!el) return;
    const s = useStore.getState().doc.settings;
    const W = el.clientWidth;
    const H = el.clientHeight;
    let x0 = s.xmin * s.sx - 30;
    let x1 = s.xmax * s.sx + 30;
    let y0 = -s.ymax * s.sy - 30;
    let y1 = -s.ymin * s.sy + 30;
    // 표시 범위 밖에 놓인 그림(표, 카드 등)도 함께 보이도록
    try {
      const bb = contentRef.current?.getBBox();
      if (bb && bb.width > 0 && bb.height > 0) {
        x0 = Math.min(x0, bb.x - 20);
        x1 = Math.max(x1, bb.x + bb.width + 20);
        y0 = Math.min(y0, bb.y - 20);
        y1 = Math.max(y1, bb.y + bb.height + 20);
      }
    } catch {
      /* 아직 그려지지 않음 */
    }
    const z = Math.max(0.3, Math.min(12, Math.min(W / (x1 - x0), H / (y1 - y0)) * 0.9));
    setView({ z, x: W / 2 - ((x0 + x1) / 2) * z, y: H / 2 - ((y0 + y1) / 2) * z });
  };
  const fitted = useRef(false);
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const onSize = () => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      if (!fitted.current && el.clientWidth > 50 && el.clientHeight > 50) {
        fitted.current = true;
        fit();
      }
    };
    const ro = new ResizeObserver(onSize);
    ro.observe(el);
    onSize();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (fitSeq) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSeq]);

  useEffect(() => {
    if (pendingRef.current.some((id) => !res.pts.has(id) && !res.curves.has(id))) setPending([]);
  }, [res]);
  useEffect(() => {
    setPending([]);
    setHover(null);
  }, [tool]);

  const toWorld = (e: { clientX: number; clientY: number }): Vec => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    const s = useStore.getState().doc.settings;
    const px = (e.clientX - r.left - v.x) / v.z;
    const py = (e.clientY - r.top - v.y) / v.z;
    return { x: px / s.sx, y: -py / s.sy };
  };
  const tol = () => 9 / viewRef.current.z;

  /** 도구용 스냅 (Shift: 직전 점에서 15° 단위로 고정) */
  const doSnap = (e: { clientX: number; clientY: number; altKey: boolean; shiftKey?: boolean }, opts: Parameters<typeof snapAt>[3] = {}): Snap => {
    const w = toWorld(e);
    let s = snapAt(ctxRef.current, w, tol(), { noSnap: e.altKey, ...opts });
    const t = useStore.getState().tool;
    const prevId = pendingRef.current[pendingRef.current.length - 1];
    if (e.shiftKey && prevId && (t === 'segment' || t === 'line' || t === 'ray' || t === 'polygon') && (s.kind === 'free' || s.kind === 'grid')) {
      const p = ctxRef.current.res.pts.get(prevId);
      const st = ctxRef.current.doc.settings;
      if (p) {
        const dx = (w.x - p.x) * st.sx;
        const dy = (w.y - p.y) * st.sy;
        const len = Math.hypot(dx, dy);
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
        s = { x: p.x + (len * Math.cos(ang)) / st.sx, y: p.y + (len * Math.sin(ang)) / st.sy, kind: 'free' };
      }
    }
    return s;
  };

  // ---- 휠 확대/축소 ----
  useEffect(() => {
    const el = svgRef.current!;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      setView((v) => {
        const z = Math.min(40, Math.max(0.2, v.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
        return { z, x: mx - ((mx - v.x) * z) / v.z, y: my - ((my - v.y) * z) / v.z };
      });
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  // ---- 생성 ----
  const add = (...objs: Obj[]) => useStore.getState().update((d) => d.objects.push(...objs));

  /** 스냅 결과로 점 만들기: 교점·곡선 위면 작도된(의존) 점 */
  const createPoint = (s: Snap, prefer?: string): Id => {
    if (s.pointId) return s.pointId;
    const st = useStore.getState();
    const ax = st.doc.settings.axes;
    const atOrigin = ax.show && ax.showO && Math.abs(s.x) < 1e-9 && Math.abs(s.y) < 1e-9;
    let def: PointDef = { type: 'free' };
    if (s.inter) def = { type: 'intersect', o1: s.inter[0], o2: s.inter[1] };
    else if (s.on) def = { type: 'on', id: s.on.id, t: s.on.t };
    const p = newPoint(s.x, s.y, atOrigin ? '' : nextPointLabel(st.doc, prefer), def);
    add(p);
    return p.id;
  };

  const ptLabel = (id: Id) => (findObj(useStore.getState().doc, id) as PointObj | undefined)?.label.text ?? '';

  const finish = (t: Tool, ids: Id[]) => {
    const st = useStore.getState();
    const doc0 = st.doc;
    const select = (id: Id) => st.setSel([id]);
    switch (t) {
      case 'segment':
      case 'line':
      case 'ray': {
        const seg = newSegment(ids[0], ids[1], t);
        add(seg);
        return select(seg.id);
      }
      case 'angle':
      case 'right': {
        if (ids[0] === ids[1] || ids[1] === ids[2]) return;
        const a = newAngle(ids[0], ids[1], ids[2], t === 'right');
        add(a);
        return select(a.id);
      }
      case 'midpoint': {
        const p = newPoint(0, 0, nextPointLabel(doc0, 'M'), { type: 'midpoint', a: ids[0], b: ids[1] });
        add(p);
        return select(p.id);
      }
      case 'foot': {
        const p = newPoint(0, 0, nextPointLabel(doc0, 'H'), { type: 'foot', p: ids[0], line: ids[1] });
        add(p);
        return select(p.id);
      }
      case 'perp':
      case 'parallel': {
        const h = helperPoint({ type: t === 'perp' ? 'perpdir' : 'pardir', p: ids[0], line: ids[1] });
        const seg = newSegment(ids[0], h.id, 'line');
        add(h, seg);
        return select(seg.id);
      }
      case 'perpbis': {
        const m = helperPoint({ type: 'midpoint', a: ids[0], b: ids[1] });
        const h = helperPoint({ type: 'perpdir', p: m.id, a: ids[0], b: ids[1] });
        const seg = newSegment(m.id, h.id, 'line');
        add(m, h, seg);
        return select(seg.id);
      }
      case 'anglebis': {
        const h = helperPoint({ type: 'bisdir', a: ids[0], o: ids[1], b: ids[2] });
        const seg = newSegment(ids[1], h.id, 'ray');
        add(h, seg);
        return select(seg.id);
      }
      case 'tangent': {
        const h = helperPoint({ type: 'tangent', p: ids[0], obj: ids[1] });
        const seg = newSegment(ids[0], h.id, 'line');
        add(h, seg);
        return select(seg.id);
      }
      case 'circum':
      case 'incircle': {
        const c = newCircle(ids[0], 1, t, { pts: [ids[0], ids[1], ids[2]] });
        add(c);
        return select(c.id);
      }
      case 'reflect': {
        const base = ptLabel(ids[0]);
        const p = newPoint(0, 0, base ? base + "'" : nextPointLabel(doc0), { type: 'reflect', p: ids[0], over: ids[1] });
        add(p);
        return select(p.id);
      }
      case 'regular': {
        const n = st.regularN;
        const c = helperPoint({ type: 'regcenter', a: ids[0], b: ids[1], n });
        const objs: Obj[] = [c];
        const vs: Id[] = [ids[0], ids[1]];
        let tmp: Doc = { ...doc0, objects: [...doc0.objects] };
        for (let k = 2; k < n; k++) {
          const v = newPoint(0, 0, nextPointLabel(tmp), { type: 'rotate', p: ids[0], c: c.id, deg: (k * 360) / n });
          objs.push(v);
          vs.push(v.id);
          tmp = { ...tmp, objects: [...tmp.objects, v] };
        }
        const poly = newPolygon(vs);
        objs.push(poly);
        add(...objs);
        return select(poly.id);
      }
    }
  };

  const finishPolygon = () => {
    const pts = pendingRef.current;
    if (pts.length >= 3) {
      const g = newPolygon(pts);
      add(g);
      useStore.getState().setSel([g.id]);
    }
    setPending([]);
  };

  /** 현재 단계에서 고를 대상 */
  const stepPick = (t: Tool, n: number): Pick | null => SPECS[t]?.[n] ?? null;

  const curveFilter = (p: Pick) => (c: Curve) => (p === 'L' || p === 'X' ? isLine(c) : isTangentable(c));

  const toolClick = (e: React.PointerEvent, t: Tool) => {
    const st = useStore.getState();
    const pend = pendingRef.current;
    if (t === 'point') {
      const id = createPoint(doSnap(e));
      st.setSel([id]);
      return;
    }
    if (t === 'text') {
      const s = doSnap(e);
      const tx = newText(s.x, s.y, '텍스트');
      add(tx);
      st.setSel([tx.id]);
      st.setTool('select');
      st.requestFocus();
      return;
    }
    const place: Partial<Record<Tool, (x: number, y: number) => Obj>> = {
      bag: (x, y) => newBag(x, y, 'bag'),
      box: (x, y) => newBag(x, y, 'box'),
      cards: newCards,
      dice: newDice,
      roundtable: newRoundTable,
      roads: newRoads,
      datatable: newDataTable,
    };
    if (place[t]) {
      const w = toWorld(e);
      const o = place[t]!(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
      add(o);
      st.setSel([o.id]);
      st.setTool('select');
      return;
    }
    if (t === 'fill') {
      const w = toWorld(e);
      const r = newSeedRegion(w.x, w.y);
      r.axisWalls = axisModeAt(ctxRef.current.doc, entriesRef.current, w);
      st.update((d) => d.objects.unshift(r));
      st.setSel([r.id]);
      return;
    }
    if (t === 'polygon') {
      const id = createPoint(doSnap(e));
      if (pend.length >= 3 && id === pend[0]) return finishPolygon();
      if (!pend.includes(id)) setPending([...pend, id]);
      return;
    }
    const pick = stepPick(t, pend.length);
    if (!pick) return;
    let id: Id | null = null;
    if (pick === 'P') {
      const s = doSnap(e);
      if (t === 'circle' && pend.length === 1) {
        // 두 번째 클릭: 기존 점이면 그 점을 지나는 원, 아니면 반지름 고정
        const c = ctxRef.current.res.pts.get(pend[0]);
        setPending([]);
        if (!c) return;
        if (s.pointId && s.pointId !== pend[0]) {
          const circ = newCircle(pend[0], 1, 'through', { p: s.pointId });
          add(circ);
          st.setSel([circ.id]);
        } else {
          const r = Math.hypot(s.x - c.x, s.y - c.y);
          if (r > 1e-6) {
            const circ = newCircle(pend[0], Math.round(r * 1e4) / 1e4);
            add(circ);
            st.setSel([circ.id]);
          }
        }
        return;
      }
      id = createPoint(s);
      // 접선: 이미 곡선 위의 점이면 바로 완성
      if (t === 'tangent' && pend.length === 0) {
        const p = findObj(useStore.getState().doc, id) as PointObj | undefined;
        if (p?.def.type === 'on' && p.def.id !== 'axis-x' && p.def.id !== 'axis-y') {
          finish(t, [id, p.def.id]);
          return;
        }
      }
    } else {
      const w = toWorld(e);
      if (pick === 'X') {
        const near = [...ctxRef.current.res.pts].find(
          ([pid, p]) =>
            !findObj(ctxRef.current.doc, pid)?.hidden &&
            Math.hypot((p.x - w.x) * ctxRef.current.doc.settings.sx, (p.y - w.y) * ctxRef.current.doc.settings.sy) < tol(),
        );
        if (near) id = near[0];
      }
      if (!id) id = pickCurve(ctxRef.current, w, tol(), curveFilter(pick));
      if (!id) {
        st.showToast(pick === 'C' ? '원·그래프·직선을 클릭하세요' : pick === 'X' ? '점 또는 직선을 클릭하세요' : '직선(선분·축)을 클릭하세요');
        return;
      }
    }
    const next = [...pend, id];
    if (next.length === SPECS[t]!.length) {
      setPending([]);
      finish(t, next);
    } else setPending(next);
  };

  // ---- 포인터 ----
  const startPan = (e: React.PointerEvent) => {
    svgRef.current!.setPointerCapture(e.pointerId);
    drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, pan: { x: viewRef.current.x, y: viewRef.current.y }, moved: false };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || e.button === 2 || space.current) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
    const st = useStore.getState();
    if (st.tool === 'select') {
      if (!e.shiftKey) st.setSel([]);
      svgRef.current!.setPointerCapture(e.pointerId);
      drag.current = { kind: 'box', sx: e.clientX, sy: e.clientY, w0: toWorld(e), additive: e.shiftKey, moved: false };
      return;
    }
    toolClick(e, st.tool);
  };

  const onFrameDown = (e: React.PointerEvent, edges: string) => {
    if (e.button !== 0 || space.current) return;
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    useStore.getState().begin();
    drag.current = { kind: 'frame', edges, sx: e.clientX, sy: e.clientY, moved: false };
  };

  const draggable = (o: Obj) => o.kind !== 'point' || o.def.type === 'free' || o.def.type === 'on';

  const onHitDown = (e: React.PointerEvent, id: Id, ref?: LabelRef) => {
    if (e.button !== 0 || space.current) return;
    e.stopPropagation();
    const st = useStore.getState();
    if (e.shiftKey && !ref) {
      st.setSel(st.sel.includes(id) ? st.sel.filter((x) => x !== id) : [...st.sel, id]);
      return;
    }
    if (!st.sel.includes(id)) st.setSel(id === 'axes' ? [] : [id]);
    if (id === 'axes') st.setTab('doc');
    if (id === 'axes' && !ref) return;
    // 자동 배치된 그래프 라벨을 끌면: 현재 자리를 그대로 수동 위치로 바꾼 뒤 끌기
    if (ref && ref.field === 'label') {
      const g = findObj(st.doc, id);
      const ent = entriesRef.current.find((en) => en.id === id && en.dr.t === 'label' && en.dr.auto);
      if (g && g.kind === 'graph' && g.labelAuto !== false && ent && ent.dr.t === 'label' && ent.dr.auto) {
        const a = ent.dr.auto;
        st.update((d) => {
          const o = findObj(d, id);
          if (o && o.kind === 'graph') {
            o.labelAuto = false;
            o.labelT = Math.round(a.t * 1e6) / 1e6;
            o.label.dx = a.dx;
            o.label.dy = a.dy;
          }
        });
      }
    }
    const l = ref && ref.field ? getLabel(useStore.getState().doc, ref.id, ref.field) : null;
    if (ref && !l) ref = undefined;
    const obj = findObj(st.doc, id);
    if (!ref && obj && !draggable(obj)) return;
    svgRef.current!.setPointerCapture(e.pointerId);
    st.begin();
    drag.current = {
      kind: ref ? 'label' : 'obj',
      id,
      ref,
      l0: l ? { dx: l.dx, dy: l.dy } : undefined,
      sx: e.clientX,
      sy: e.clientY,
      w0: toWorld(e),
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const st = useStore.getState();
    if (!d) {
      const t = st.tool;
      const pick = stepPick(t, pendingRef.current.length);
      if (pick && pick !== 'P') {
        const w = toWorld(e);
        setHover(pickCurve(ctxRef.current, w, tol(), curveFilter(pick)));
        setCursor({ ...w, kind: 'free' });
        onCursor(w, null);
        return;
      }
      setHover(null);
      const s = t === 'select' || t === 'fill' ? ({ ...toWorld(e), kind: 'free' } as Snap) : doSnap(e);
      setCursor(s);
      onCursor(s, s.kind);
      return;
    }
    const dxc = e.clientX - d.sx;
    const dyc = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dxc, dyc) < 3) return;
    d.moved = true;
    if (d.kind === 'pan') {
      setView((v) => ({ ...v, x: d.pan!.x + dxc, y: d.pan!.y + dyc }));
      return;
    }
    if (d.kind === 'box') {
      setBox({ a: d.w0!, b: toWorld(e) });
      return;
    }
    if (d.kind === 'frame') {
      const w = toWorld(e);
      const base = st.tx!.settings;
      const step = base.grid.step > 0 ? base.grid.step : 0.5;
      const q = (v: number) => (base.grid.snap && !e.altKey ? Math.round(v / step) * step : Math.round(v * 100) / 100);
      const minSpan = Math.max(step, 0.2);
      const ed = d.edges!;
      st.live((doc) => {
        const f = doc.settings;
        if (ed.includes('l')) f.xmin = Math.min(q(w.x), f.xmax - minSpan);
        if (ed.includes('r')) f.xmax = Math.max(q(w.x), f.xmin + minSpan);
        if (ed.includes('b')) f.ymin = Math.min(q(w.y), f.ymax - minSpan);
        if (ed.includes('t')) f.ymax = Math.max(q(w.y), f.ymin + minSpan);
        f.xmin = Math.round(f.xmin * 1e6) / 1e6;
        f.xmax = Math.round(f.xmax * 1e6) / 1e6;
        f.ymin = Math.round(f.ymin * 1e6) / 1e6;
        f.ymax = Math.round(f.ymax * 1e6) / 1e6;
      });
      return;
    }
    const z = viewRef.current.z;
    if (d.kind === 'label' && d.ref && d.l0) {
      const ref = d.ref;
      const l0 = d.l0;
      st.live((doc) => {
        const lb = getLabel(doc, ref.id, ref.field);
        if (lb) {
          lb.dx = Math.round((l0.dx + dxc / z) * 4) / 4;
          lb.dy = Math.round((l0.dy + dyc / z) * 4) / 4;
        }
      });
      return;
    }
    const base = st.tx!;
    const obj = findObj(base, d.id!);
    if (!obj) return;
    if (obj.kind === 'point') {
      if (obj.def.type === 'on') {
        const cid = obj.def.id;
        let t = nearestT(ctxRef.current, cid, toWorld(e));
        if (t == null) return;
        // 그래프·축 위의 점: 격자 값 근처면 딱 맞춤, 아니면 0.01 단위
        const cv = ctxRef.current.res.curves.get(cid);
        const g = base.settings.grid;
        if (cv && (cv.k === 'fx' || cid.startsWith('axis')) && !e.altKey) {
          const scale = cid === 'axis-y' ? base.settings.sy : base.settings.sx;
          const tg = g.step > 0 ? Math.round(t / g.step) * g.step : t;
          t = g.snap && Math.abs(tg - t) * scale * viewRef.current.z < 6 ? tg : Math.round(t * 100) / 100;
        }
        st.live((doc) => {
          const p = findObj(doc, obj.id) as PointObj;
          if (p.def.type === 'on') p.def.t = Math.round(t * 1e6) / 1e6;
        });
      } else {
        const exclude = new Set(base.objects.filter((o) => refsOf(o).includes(obj.id)).map((o) => o.id));
        const s = doSnap(e, { excludePoint: obj.id, excludeCurves: exclude });
        st.live((doc) => {
          const p = findObj(doc, obj.id) as PointObj;
          p.x = s.kind === 'free' ? Math.round(s.x * 1000) / 1000 : s.x;
          p.y = s.kind === 'free' ? Math.round(s.y * 1000) / 1000 : s.y;
        });
      }
      return;
    }
    const w = toWorld(e);
    let ddx = w.x - d.w0!.x;
    let ddy = w.y - d.w0!.y;
    const g = base.settings.grid;
    if (g.snap && g.step > 0 && !e.altKey) {
      ddx = Math.round(ddx / g.step) * g.step;
      ddy = Math.round(ddy / g.step) * g.step;
    }
    const ids = st.sel.includes(d.id!) ? st.sel : [d.id!];
    st.live((doc) => moveObjects(doc, ids, ddx, ddy));
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'box') {
      if (box && d.moved) selectBox(box, d.additive ?? false);
      setBox(null);
      return;
    }
    if (d.kind !== 'pan') useStore.getState().end();
  };

  const selectBox = (b: { a: Vec; b: Vec }, additive: boolean) => {
    const st = useStore.getState();
    const { doc: dd } = ctxRef.current;
    const r = ctxRef.current.res;
    const x0 = Math.min(b.a.x, b.b.x);
    const x1 = Math.max(b.a.x, b.b.x);
    const y0 = Math.min(b.a.y, b.b.y);
    const y1 = Math.max(b.a.y, b.b.y);
    const inside = (v?: Vec) => !!v && v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1;
    const ids: Id[] = [];
    for (const o of dd.objects) {
      if (o.hidden) continue;
      let ok = false;
      if (o.kind === 'point') ok = inside(r.pts.get(o.id));
      else if (o.kind === 'text' || isPlaced(o)) ok = inside(o);
      else if (o.kind === 'graph') ok = !!r.graphs.get(o.id)?.lines.some((l) => l.some(inside));
      else if (o.kind === 'region') ok = o.mode === 'seed' && inside({ x: o.seedX, y: o.seedY });
      else if (o.kind === 'circle') {
        const c = r.circles.get(o.id);
        ok = !!c && inside({ x: c.c.x - c.r, y: c.c.y - c.r }) && inside({ x: c.c.x + c.r, y: c.c.y + c.r });
      } else {
        const refs = refsOf(o).map((id) => r.pts.get(id));
        ok = refs.length > 0 && refs.every((v) => !v || inside(v)) && refs.some(Boolean);
      }
      if (ok) ids.push(o.id);
    }
    st.setSel(additive ? [...new Set([...st.sel, ...ids])] : ids);
  };

  // ---- 키보드 ----
  useEffect(() => {
    const keymap: Record<string, Tool> = {
      v: 'select', p: 'point', s: 'segment', l: 'line', r: 'ray', c: 'circle', g: 'polygon', a: 'angle', q: 'right',
      t: 'text', h: 'fill', m: 'midpoint', k: 'perp', o: 'circum',
    };
    const kd = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === ' ') {
        space.current = true;
        setSpaceDown(true);
        e.preventDefault();
        return;
      }
      if (mod) {
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) st.redo();
          else st.undo();
        } else if (k === 'y') {
          e.preventDefault();
          st.redo();
        } else if (k === 's') {
          e.preventDefault();
          saveProject();
        } else if (k === 'c' || k === 'x') {
          if (!st.sel.length) return;
          e.preventDefault();
          st.setClipboard({ objs: structuredClone(closure(st.doc, st.sel)), sel: [...st.sel] });
          if (k === 'x') {
            st.update((d) => deleteIds(d, st.sel));
            st.setSel([]);
          }
          st.showToast(k === 'x' ? '잘라냈습니다' : `${st.sel.length}개 복사`);
        } else if (k === 'v') {
          const clip = st.clipboard;
          if (!clip) return;
          e.preventDefault();
          let ids: Id[] = [];
          st.update((d) => {
            ids = pasteObjects(d, clip.objs, clip.sel, d.settings.grid.step || 0.5);
          });
          st.setSel(ids);
        } else if (k === 'd') {
          e.preventDefault();
          if (!st.sel.length) return;
          let ids: Id[] = [];
          st.update((d) => {
            ids = duplicate(d, st.sel, d.settings.grid.step || 0.5);
          });
          st.setSel(ids);
        } else if (k === 'a') {
          e.preventDefault();
          st.setSel(st.doc.objects.filter((o) => !o.hidden).map((o) => o.id));
        }
        return;
      }
      if (e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.sel.length) {
          st.update((d) => deleteIds(d, st.sel));
          st.setSel([]);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (pendingRef.current.length) setPending([]);
        else if (st.tool !== 'select') st.setTool('select');
        else st.setSel([]);
        return;
      }
      if (e.key === 'Enter') {
        if (st.tool === 'polygon') finishPolygon();
        return;
      }
      if (e.key.startsWith('Arrow') && st.sel.length) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
        st.update((d) => moveObjects(d, st.sel, dx, dy), 'nudge');
        return;
      }
      if (k === 'f') return addGraph();
      if (keymap[k]) st.setTool(keymap[k]);
    };
    const ku = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        space.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 렌더 ----
  const s = doc.settings;
  const z = view.z;
  const selSet = new Set(sel);
  if (hover) selSet.add(hover);
  const P = (v: Vec) => ({ x: v.x * s.sx, y: -v.y * s.sy });
  const hiddenIds = useMemo(() => new Set(doc.objects.filter((o) => o.hidden).map((o) => o.id)), [doc]);

  const grid = useMemo(() => {
    if (!s.grid.show || !(s.grid.step > 0)) return null;
    const st = s.grid.step;
    const lines: JSX.Element[] = [];
    const n = ((s.xmax - s.xmin) / st) * ((s.ymax - s.ymin) / st);
    if (n > 40000) return null;
    for (let x = Math.ceil(s.xmin / st) * st; x <= s.xmax + 1e-9; x += st)
      lines.push(<line key={'x' + x} x1={x * s.sx} x2={x * s.sx} y1={-s.ymin * s.sy} y2={-s.ymax * s.sy} />);
    for (let y = Math.ceil(s.ymin / st) * st; y <= s.ymax + 1e-9; y += st)
      lines.push(<line key={'y' + y} y1={-y * s.sy} y2={-y * s.sy} x1={s.xmin * s.sx} x2={s.xmax * s.sx} />);
    return lines;
  }, [s.grid.show, s.grid.step, s.xmin, s.xmax, s.ymin, s.ymax, s.sx, s.sy]);

  const preview = (() => {
    if (!cursor || tool === 'select') return null;
    const cp = P(cursor);
    const pts = pending.map((id) => res.pts.get(id)).filter(Boolean).map((v) => P(v!));
    const els: JSX.Element[] = [];
    const sw = 1 / z;
    const dash = `${4 / z} ${3 / z}`;
    const twoPt = ['segment', 'line', 'ray', 'midpoint', 'perpbis', 'regular'].includes(tool);
    if (pts.length && twoPt) els.push(<line key="pl" x1={pts[0].x} y1={pts[0].y} x2={cp.x} y2={cp.y} stroke={SEL} strokeWidth={sw} strokeDasharray={dash} />);
    if (pts.length && tool === 'circle') {
      const c = res.pts.get(pending[0])!;
      const rr = Math.hypot(cursor.x - c.x, cursor.y - c.y);
      els.push(<ellipse key="pc" cx={pts[0].x} cy={pts[0].y} rx={rr * s.sx} ry={rr * s.sy} fill="none" stroke={SEL} strokeWidth={sw} strokeDasharray={dash} />);
    }
    if (pts.length && ['polygon', 'angle', 'right', 'anglebis', 'circum', 'incircle'].includes(tool))
      els.push(<polyline key="pp" points={[...pts, cp].map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={SEL} strokeWidth={sw} strokeDasharray={dash} />);
    pts.forEach((p, i) => els.push(<circle key={'pd' + i} cx={p.x} cy={p.y} r={3.5 / z} fill={SEL} />));
    const pick = stepPick(tool, pending.length);
    if (tool !== 'fill' && (!pick || pick === 'P')) {
      const colors: Record<string, string> = { point: SEL, intersection: '#e5484d', graph: '#12a150', curve: '#12a150', grid: '#8a8f98', free: '#8a8f98' };
      const c = colors[cursor.kind];
      if (cursor.kind === 'intersection')
        els.push(
          <path key="snap" d={`M${cp.x - 4 / z} ${cp.y - 4 / z}L${cp.x + 4 / z} ${cp.y + 4 / z}M${cp.x - 4 / z} ${cp.y + 4 / z}L${cp.x + 4 / z} ${cp.y - 4 / z}`} stroke={c} strokeWidth={1.6 / z} />,
        );
      else els.push(<circle key="snap" cx={cp.x} cy={cp.y} r={(cursor.kind === 'free' ? 2 : 4) / z} fill={cursor.kind === 'point' ? 'none' : c} stroke={c} strokeWidth={1.4 / z} />);
    }
    return els;
  })();

  const isSelect = tool === 'select';
  const cursorStyle = spaceDown ? 'grab' : isSelect ? 'default' : tool === 'fill' ? 'cell' : 'crosshair';

  return (
    <div ref={wrapRef} className="canvas-wrap">
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        style={{ cursor: cursorStyle, display: 'block' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          setCursor(null);
          onCursor(null, null);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <radialGradient id={BALL_GRAD.gray} cx="0.38" cy="0.32" r="0.78">
            <stop offset="0" stopColor="#fafafa" />
            <stop offset="0.5" stopColor="#d4d4d4" />
            <stop offset="1" stopColor="#a2a2a2" />
          </radialGradient>
          <radialGradient id={BALL_GRAD.black} cx="0.38" cy="0.32" r="0.78">
            <stop offset="0" stopColor="#8c8c8c" />
            <stop offset="0.45" stopColor="#3c3c3c" />
            <stop offset="1" stopColor="#111111" />
          </radialGradient>
          <pattern id={HATCH_ID} patternUnits="userSpaceOnUse" width="3.2" height="3.2" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="3.2" stroke={s.style.color} strokeWidth="0.6" />
          </pattern>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${z})`}>
          <g className="ui grid" stroke="#e4e9f0" strokeWidth={0.6 / z}>
            {grid}
          </g>
          <rect
            className="ui"
            x={s.xmin * s.sx}
            y={-s.ymax * s.sy}
            width={(s.xmax - s.xmin) * s.sx}
            height={(s.ymax - s.ymin) * s.sy}
            fill="none"
            stroke="#c9d3e0"
            strokeWidth={0.8 / z}
            strokeDasharray={`${3 / z} ${3 / z}`}
          />
          <g ref={contentRef} className="content">
            <SceneView entries={entries} />
          </g>
          {/* 선택·강조 */}
          <g className="ui" pointerEvents="none">
            {entries.map((e, i) => {
              if (!selSet.has(e.id)) return null;
              const col = e.id === hover && !sel.includes(e.id) ? '#f08c00' : SEL;
              if (e.dr.t === 'path')
                return (
                  <path
                    key={i}
                    d={e.dr.d}
                    fill={e.hit === 'area' ? 'rgba(47,111,237,0.10)' : 'none'}
                    fillRule={e.dr.evenodd ? 'evenodd' : undefined}
                    stroke={col}
                    strokeOpacity={0.45}
                    strokeWidth={3.5 / z}
                    strokeLinejoin="round"
                  />
                );
              if (e.dr.t === 'label')
                return (
                  <rect
                    key={i}
                    x={e.dr.x0 - 1.5}
                    y={e.dr.y0 - e.dr.box.asc - 1.5}
                    width={e.dr.box.w + 3}
                    height={e.dr.box.asc + e.dr.box.desc + 3}
                    fill="none"
                    stroke={col}
                    strokeWidth={0.8 / z}
                    strokeDasharray={`${2 / z} ${2 / z}`}
                  />
                );
              return null;
            })}
            {[...res.pts].map(([id, v]) =>
              selSet.has(id) ? <circle key={id} cx={P(v).x} cy={P(v).y} r={5 / z} fill="none" stroke={SEL} strokeWidth={1.5 / z} /> : null,
            )}
            {(hover === 'axis-x' || hover === 'axis-y') && (
              <line
                x1={hover === 'axis-x' ? s.xmin * s.sx : 0}
                x2={hover === 'axis-x' ? s.xmax * s.sx : 0}
                y1={hover === 'axis-y' ? -s.ymin * s.sy : 0}
                y2={hover === 'axis-y' ? -s.ymax * s.sy : 0}
                stroke="#f08c00"
                strokeOpacity={0.5}
                strokeWidth={3.5 / z}
              />
            )}
            {box && (
              <rect
                x={Math.min(P(box.a).x, P(box.b).x)}
                y={Math.min(P(box.a).y, P(box.b).y)}
                width={Math.abs(P(box.a).x - P(box.b).x)}
                height={Math.abs(P(box.a).y - P(box.b).y)}
                fill="rgba(47,111,237,0.08)"
                stroke={SEL}
                strokeWidth={1 / z}
                strokeDasharray={`${3 / z} ${2 / z}`}
              />
            )}
          </g>
          {/* 표시 영역 크기 조절 핸들 */}
          {isSelect && !spaceDown && (
            <g className="ui frame-handles">
              {(() => {
                const fx0 = s.xmin * s.sx;
                const fx1 = s.xmax * s.sx;
                const fy0 = -s.ymax * s.sy;
                const fy1 = -s.ymin * s.sy;
                const hw = 8 / z;
                const edge = (key: string, x1: number, y1: number, x2: number, y2: number, cur: string) => (
                  <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={hw} style={{ cursor: cur }} onPointerDown={(ev) => onFrameDown(ev, key)} />
                );
                const hs = 6 / z;
                const knob = (key: string, x: number, y: number, cur: string) => (
                  <rect
                    key={'k' + key}
                    x={x - hs / 2}
                    y={y - hs / 2}
                    width={hs}
                    height={hs}
                    fill="#ffffff"
                    stroke="#7b8ba3"
                    strokeWidth={1 / z}
                    style={{ cursor: cur }}
                    onPointerDown={(ev) => onFrameDown(ev, key)}
                  />
                );
                const mx = (fx0 + fx1) / 2;
                const my = (fy0 + fy1) / 2;
                return (
                  <>
                    {edge('l', fx0, fy0, fx0, fy1, 'ew-resize')}
                    {edge('r', fx1, fy0, fx1, fy1, 'ew-resize')}
                    {edge('t', fx0, fy0, fx1, fy0, 'ns-resize')}
                    {edge('b', fx0, fy1, fx1, fy1, 'ns-resize')}
                    {knob('l', fx0, my, 'ew-resize')}
                    {knob('r', fx1, my, 'ew-resize')}
                    {knob('t', mx, fy0, 'ns-resize')}
                    {knob('b', mx, fy1, 'ns-resize')}
                    {knob('lt', fx0, fy0, 'nwse-resize')}
                    {knob('rb', fx1, fy1, 'nwse-resize')}
                    {knob('rt', fx1, fy0, 'nesw-resize')}
                    {knob('lb', fx0, fy1, 'nesw-resize')}
                  </>
                );
              })()}
            </g>
          )}
          {/* 클릭 영역 */}
          <g className="ui hits" pointerEvents={isSelect && !spaceDown ? 'auto' : 'none'}>
            {entries.map((e, i) =>
              e.hit === 'area' && e.dr.t === 'path' ? (
                <path key={'a' + i} d={e.dr.d} fillRule={e.dr.evenodd ? 'evenodd' : undefined} fill="transparent" onPointerDown={(ev) => onHitDown(ev, e.id)} />
              ) : null,
            )}
            {entries.map((e, i) =>
              e.hit === 'stroke' && e.dr.t === 'path' ? (
                <path key={'s' + i} d={e.dr.d} fill="none" stroke="transparent" strokeWidth={10 / z} onPointerDown={(ev) => onHitDown(ev, e.id)} />
              ) : null,
            )}
            {[...res.pts].map(([id, v]) =>
              hiddenIds.has(id) ? null : (
                <circle key={'p' + id} cx={P(v).x} cy={P(v).y} r={7 / z} fill="transparent" onPointerDown={(ev) => onHitDown(ev, id)} />
              ),
            )}
            {entries.map((e, i) =>
              e.dr.t === 'label' ? (
                <rect
                  key={'l' + i}
                  className="label-hit"
                  x={e.dr.x0 - 1}
                  y={e.dr.y0 - e.dr.box.asc - 1}
                  width={e.dr.box.w + 2}
                  height={e.dr.box.asc + e.dr.box.desc + 2}
                  fill="transparent"
                  onPointerDown={(ev) => onHitDown(ev, e.id, (e.dr as { ref: LabelRef }).ref)}
                  onDoubleClick={() => useStore.getState().requestFocus()}
                />
              ) : null,
            )}
          </g>
          <g className="ui" pointerEvents="none">
            {preview}
          </g>
        </g>
      </svg>
      <div className="canvas-hint">{hintFor(tool, pending.length)}</div>
      {tool === 'regular' && (
        <div className="tool-opt">
          변의 개수
          <input
            type="number"
            min={3}
            max={12}
            value={regularN}
            onChange={(e) => useStore.getState().setRegularN(Number(e.target.value))}
          />
        </div>
      )}
      <div className="zoom-box">
        <button onClick={() => setView((v) => zoomAt(v, size, 1 / 1.25))} title="축소">
          −
        </button>
        <span>{Math.round(z * 100)}%</span>
        <button onClick={() => setView((v) => zoomAt(v, size, 1.25))} title="확대">
          +
        </button>
        <button onClick={fit} title="화면 맞춤">
          맞춤
        </button>
        <button
          onClick={() => {
            if (!fitFrameToContent()) useStore.getState().showToast('맞출 내용이 없습니다');
          }}
          title="표시 범위(점선 테두리)를 그린 내용에 맞추기"
        >
          범위 자동
        </button>
      </div>
    </div>
  );
}

function zoomAt(v: { z: number; x: number; y: number }, size: { w: number; h: number }, k: number) {
  const z = Math.min(40, Math.max(0.2, v.z * k));
  const mx = size.w / 2;
  const my = size.h / 2;
  return { z, x: mx - ((mx - v.x) * z) / v.z, y: my - ((my - v.y) * z) / v.z };
}

function hintFor(tool: Tool, n: number): string {
  const steps = (arr: string[]) => arr[n] ?? '';
  switch (tool) {
    case 'select':
      return '클릭: 선택 · 드래그: 이동/상자 선택 · 점선 테두리 드래그: 표시 범위 조절 · 스페이스/휠 클릭 드래그: 화면 이동';
    case 'point':
      return '클릭하여 점 찍기 — 교점·곡선 위에 찍으면 따라 움직이는 점 · Alt: 스냅 끄기';
    case 'segment':
    case 'line':
    case 'ray':
      return n ? '두 번째 점을 클릭 (Shift: 15° 단위)' : '첫 번째 점을 클릭';
    case 'circle':
      return n ? '반지름 위치 클릭 — 기존 점을 고르면 그 점을 지나는 원' : '중심을 클릭';
    case 'polygon':
      return n >= 3 ? '첫 점을 다시 클릭하거나 Enter로 완성' : '꼭짓점을 차례로 클릭 (Shift: 15° 단위)';
    case 'angle':
      return steps(['각의 한쪽 점 클릭', '꼭짓점 클릭', '다른 쪽 점 클릭']);
    case 'right':
      return steps(['직각의 한쪽 점 클릭', '꼭짓점 클릭', '다른 쪽 점 클릭']);
    case 'text':
      return '글자를 넣을 곳을 클릭';
    case 'fill':
      return '칠할 닫힌 영역 안을 클릭 — 도형이 바뀌면 칠도 따라 바뀝니다';
    case 'midpoint':
      return steps(['첫 번째 점 클릭', '두 번째 점 클릭 → 중점']);
    case 'foot':
      return steps(['점 클릭', '직선(선분·축) 클릭 → 수선의 발']);
    case 'perp':
      return steps(['지나는 점 클릭', '수직일 직선 클릭']);
    case 'parallel':
      return steps(['지나는 점 클릭', '평행할 직선 클릭']);
    case 'perpbis':
      return steps(['첫 번째 점 클릭', '두 번째 점 클릭 → 수직이등분선']);
    case 'anglebis':
      return steps(['한쪽 점 클릭', '꼭짓점 클릭', '다른 쪽 점 클릭 → 각의 이등분선']);
    case 'tangent':
      return steps(['접점 클릭 (곡선 위의 점이면 바로 완성)', '원 또는 그래프 클릭']);
    case 'circum':
      return steps(['첫 번째 점', '두 번째 점', '세 번째 점 → 외접원']);
    case 'incircle':
      return steps(['첫 번째 점', '두 번째 점', '세 번째 점 → 내접원']);
    case 'reflect':
      return steps(['옮길 점 클릭', '대칭의 기준 (직선 또는 점) 클릭']);
    case 'regular':
      return steps(['한 변의 첫 점 클릭', '한 변의 끝점 클릭 (반시계 방향으로 생성)']);
    case 'bag':
    case 'box':
    case 'cards':
    case 'dice':
    case 'roundtable':
    case 'roads':
    case 'datatable':
      return '놓을 곳을 클릭 — 오른쪽 속성 패널에서 내용을 고치세요';
  }
}
