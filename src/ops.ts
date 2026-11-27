import type { Doc, Id, Label, Obj, PointDef, PointObj } from './types';
import { resolve } from './resolve';
import { uid } from './defaults';

/** 확률·통계 그림처럼 위치(x, y) 하나로 놓이는 객체 */
export const isPlaced = (o: Obj): o is Extract<Obj, { kind: 'bag' | 'cards' | 'dice' | 'roundtable' | 'roads' | 'datatable' }> =>
  o.kind === 'bag' || o.kind === 'cards' || o.kind === 'dice' || o.kind === 'roundtable' || o.kind === 'roads' || o.kind === 'datatable';

export const findObj = (doc: Doc, id: Id) => doc.objects.find((o) => o.id === id);

/** 점 정의가 참조하는 id 들 */
export function defRefs(d: PointDef): Id[] {
  switch (d.type) {
    case 'free':
      return [];
    case 'on':
      return [d.id];
    case 'midpoint':
      return [d.a, d.b];
    case 'intersect':
      return [d.o1, d.o2];
    case 'foot':
      return [d.p, d.line];
    case 'reflect':
      return [d.p, d.over];
    case 'rotate':
      return [d.p, d.c];
    case 'center':
      return [d.circle];
    case 'regcenter':
      return [d.a, d.b];
    case 'perpdir':
    case 'pardir':
      return [d.p, d.line, d.a, d.b].filter(Boolean) as Id[];
    case 'bisdir':
      return [d.a, d.o, d.b];
    case 'tangent':
      return [d.p, d.obj];
  }
}

/** 객체가 참조하는 다른 객체 id 들 */
export function refsOf(o: Obj): Id[] {
  switch (o.kind) {
    case 'segment':
      return [o.a, o.b];
    case 'circle':
      if (o.def === 'radius') return [o.c];
      if (o.def === 'through') return o.p ? [o.c, o.p] : [o.c];
      return o.pts ?? [];
    case 'polygon':
      return o.pts;
    case 'angle':
      return [o.a, o.o, o.b];
    case 'point':
      return defRefs(o.def);
    default:
      return [];
  }
}

/** 원본 id → 새 id 로 참조 바꾸기 */
export function remapRefs(o: Obj, map: Map<Id, Id>) {
  const m = (id: Id) => map.get(id) ?? id;
  switch (o.kind) {
    case 'segment':
      o.a = m(o.a);
      o.b = m(o.b);
      break;
    case 'circle':
      o.c = m(o.c);
      if (o.p) o.p = m(o.p);
      if (o.pts) o.pts = o.pts.map(m);
      break;
    case 'polygon':
      o.pts = o.pts.map(m);
      break;
    case 'angle':
      o.a = m(o.a);
      o.o = m(o.o);
      o.b = m(o.b);
      break;
    case 'point': {
      const d = o.def as Record<string, unknown>;
      for (const k of ['id', 'a', 'b', 'o1', 'o2', 'p', 'line', 'over', 'c', 'circle', 'o', 'obj'])
        if (typeof d[k] === 'string' && k !== 'type') d[k] = m(d[k] as Id);
      break;
    }
  }
}

/**
 * 삭제 + 의존 객체 처리:
 *  - 지운 점을 쓰는 선·원·다각형·각은 함께 삭제
 *  - 의존 대상이 사라진 작도 점은 현재 위치의 자유점으로 바꿈
 *  - 더 이상 쓰이지 않는 숨은 보조점은 삭제
 */
export function deleteIds(doc: Doc, ids: Id[]) {
  const res = resolve(doc);
  const dead = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const o of doc.objects) {
      if (dead.has(o.id)) continue;
      if (o.kind === 'point') {
        if (defRefs(o.def).some((r) => dead.has(r))) {
          if (o.hidden) {
            dead.add(o.id);
            changed = true;
          }
        }
        continue;
      }
      if (refsOf(o).some((r) => dead.has(r))) {
        if (o.kind === 'polygon' && o.pts.filter((p) => !dead.has(p)).length >= 3) continue;
        dead.add(o.id);
        changed = true;
      }
    }
  }
  for (const o of doc.objects) {
    if (dead.has(o.id)) continue;
    if (o.kind === 'polygon') o.pts = o.pts.filter((p) => !dead.has(p));
    if (o.kind === 'point' && defRefs(o.def).some((r) => dead.has(r))) {
      const v = res.pts.get(o.id);
      if (v) {
        o.x = v.x;
        o.y = v.y;
      }
      o.def = { type: 'free' };
    }
  }
  doc.objects = doc.objects.filter((o) => !dead.has(o.id));
  // 고아 보조점 정리
  for (let k = 0; k < 4; k++) {
    const used = new Set<Id>();
    for (const o of doc.objects) refsOf(o).forEach((r) => used.add(r));
    const before = doc.objects.length;
    doc.objects = doc.objects.filter((o) => !(o.kind === 'point' && o.hidden && !used.has(o.id)));
    if (doc.objects.length === before) break;
  }
}

/** 객체를 세계 좌표로 평행이동 (자유점만 이동) */
export function moveObjects(doc: Doc, ids: Id[], dx: number, dy: number) {
  const pts = new Set<Id>();
  for (const id of ids) {
    const o = findObj(doc, id);
    if (!o) continue;
    if (o.kind === 'point') pts.add(o.id);
    else if (o.kind === 'text' || isPlaced(o)) {
      o.x += dx;
      o.y += dy;
    } else if (o.kind === 'region') {
      if (o.mode === 'seed') {
        o.seedX += dx;
        o.seedY += dy;
      }
    } else refsOf(o).forEach((p) => pts.add(p));
  }
  for (const id of pts) {
    const p = findObj(doc, id) as PointObj | undefined;
    if (p && p.kind === 'point' && p.def.type === 'free') {
      p.x += dx;
      p.y += dy;
    }
  }
}

export function getLabel(doc: Doc, id: string, field: string): Label | null {
  if (id === 'axes') {
    const ax = doc.settings.axes as unknown as Record<string, Label>;
    return ax[field] ?? null;
  }
  const o = findObj(doc, id) as unknown as Record<string, Label> | undefined;
  return o?.[field] ?? null;
}

/** 선택 객체 + 의존하는 모든 객체 (복사용) */
export function closure(doc: Doc, ids: Id[]): Obj[] {
  const need = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const o of doc.objects)
      if (need.has(o.id))
        for (const r of refsOf(o))
          if (!need.has(r) && doc.objects.some((x) => x.id === r)) {
            need.add(r);
            changed = true;
          }
  }
  return doc.objects.filter((o) => need.has(o.id));
}

/** 객체들을 새 id 로 복제해 붙여넣기. 반환: 원래 선택에 해당하는 새 id */
export function pasteObjects(doc: Doc, objs: Obj[], selIds: Id[], off: number): Id[] {
  const map = new Map<Id, Id>();
  const copies = objs.map((o) => {
    const c = structuredClone(o);
    c.id = uid(o.id[0]);
    map.set(o.id, c.id);
    return c;
  });
  for (const c of copies) {
    remapRefs(c, map);
    if (c.kind === 'point' && c.def.type === 'free') {
      c.x += off;
      c.y -= off;
    } else if (c.kind === 'text' || isPlaced(c)) {
      c.x += off;
      c.y -= off;
    } else if (c.kind === 'region' && c.mode === 'seed') {
      c.seedX += off;
      c.seedY -= off;
    }
  }
  doc.objects.push(...copies);
  return selIds.map((i) => map.get(i)!).filter(Boolean);
}

export function duplicate(doc: Doc, ids: Id[], off = 0.5): Id[] {
  return pasteObjects(doc, closure(doc, ids), ids, off);
}
