import { create } from 'zustand';
import type { Doc, Id, Obj } from './types';
import { defaultSettings } from './defaults';
import { exampleCubic } from './examples';
import { syncDerived } from './resolve';

export type Tool =
  | 'select'
  | 'point'
  | 'segment'
  | 'line'
  | 'ray'
  | 'circle'
  | 'polygon'
  | 'angle'
  | 'right'
  | 'text'
  | 'fill'
  | 'midpoint'
  | 'foot'
  | 'perp'
  | 'parallel'
  | 'perpbis'
  | 'anglebis'
  | 'tangent'
  | 'circum'
  | 'incircle'
  | 'reflect'
  | 'regular'
  | 'bag'
  | 'box'
  | 'cards'
  | 'dice'
  | 'roundtable'
  | 'roads'
  | 'datatable';

export type Tab = 'props' | 'doc' | 'help';

const STORAGE_KEY = 'kice-painting-doc-v1';

/** 이전 버전 파일을 현재 구조로 */
function migrate(raw: unknown): Doc | null {
  const d = raw as Doc;
  if (!d || d.version !== 1 || !Array.isArray(d.objects) || !d.settings) return null;
  const def = defaultSettings();
  d.settings = {
    ...def,
    ...d.settings,
    axes: { ...def.axes, ...d.settings.axes },
    grid: { ...def.grid, ...d.settings.grid },
    style: { ...def.style, ...d.settings.style },
  };
  for (const obj of d.objects) {
    const o = obj as Obj;
    if (o.kind === 'point') {
      const old = o as unknown as { on?: { graphId: string; t: number } | null; def?: unknown };
      if (!old.def) o.def = old.on ? { type: 'on', id: old.on.graphId, t: old.on.t } : { type: 'free' };
      delete old.on;
    } else if (o.kind === 'circle') {
      o.def ??= 'radius';
    } else if (o.kind === 'graph') {
      o.startDot ??= 'none';
      o.endDot ??= 'none';
      // 예전 파일: 라벨을 직접 옮긴 적이 있으면 수동, 아니면 자동 배치
      if (o.labelAuto === undefined) o.labelAuto = o.labelT == null && o.label.dx === 1 && o.label.dy === 8;
    } else if (o.kind === 'region') {
      o.mode ??= 'between';
      o.seedX ??= 0;
      o.seedY ??= 0;
    }
  }
  return d;
}

export function parseDoc(text: string): Doc | null {
  try {
    return migrate(JSON.parse(text));
  } catch {
    return null;
  }
}

function initialDoc(): Doc {
  try {
    const t = localStorage.getItem(STORAGE_KEY);
    if (t) {
      const d = parseDoc(t);
      if (d) return d;
    }
  } catch {
    /* 저장소 접근 불가 */
  }
  return exampleCubic();
}

interface State {
  doc: Doc;
  past: Doc[];
  future: Doc[];
  sel: Id[];
  tool: Tool;
  tab: Tab;
  key: string | null;
  keyTime: number;
  tx: Doc | null;
  toast: { msg: string; id: number } | null;
  fitSeq: number;
  focusSeq: number;
  fileName: string;
  /** 정다각형 도구의 변의 개수 */
  regularN: number;
  clipboard: { objs: Obj[]; sel: Id[] } | null;
  update: (fn: (d: Doc) => void, key?: string) => void;
  begin: () => void;
  live: (fn: (d: Doc) => void) => void;
  end: () => void;
  undo: () => void;
  redo: () => void;
  setSel: (ids: Id[]) => void;
  setTool: (t: Tool) => void;
  setTab: (t: Tab) => void;
  load: (d: Doc) => void;
  showToast: (msg: string) => void;
  requestFit: () => void;
  requestFocus: () => void;
  setFileName: (n: string) => void;
  setRegularN: (n: number) => void;
  setClipboard: (c: State['clipboard']) => void;
}

const clone = <T,>(x: T): T => structuredClone(x);
const LIMIT = 200;

export const useStore = create<State>((set, get) => ({
  doc: initialDoc(),
  past: [],
  future: [],
  sel: [],
  tool: 'select',
  tab: 'props',
  key: null,
  keyTime: 0,
  tx: null,
  toast: null,
  fitSeq: 0,
  focusSeq: 0,
  fileName: 'kice-figure',
  regularN: 3,
  clipboard: null,

  update(fn, key) {
    const s = get();
    const next = clone(s.doc);
    fn(next);
    syncDerived(next, s.doc);
    const now = Date.now();
    const coalesce = !!key && s.key === key && now - s.keyTime < 1200;
    set({
      doc: next,
      past: coalesce ? s.past : [...s.past.slice(-LIMIT), s.doc],
      future: [],
      key: key ?? null,
      keyTime: now,
    });
  },
  begin() {
    set({ tx: get().doc });
  },
  live(fn) {
    const s = get();
    if (!s.tx) return;
    const next = clone(s.tx);
    fn(next);
    syncDerived(next, s.doc);
    set({ doc: next });
  },
  end() {
    const s = get();
    if (!s.tx) return;
    if (s.doc !== s.tx) set({ past: [...s.past.slice(-LIMIT), s.tx], future: [], key: null });
    set({ tx: null });
  },
  undo() {
    const s = get();
    if (!s.past.length) return;
    const prev = s.past[s.past.length - 1];
    set({
      doc: prev,
      past: s.past.slice(0, -1),
      future: [s.doc, ...s.future],
      key: null,
      sel: s.sel.filter((id) => prev.objects.some((o) => o.id === id)),
    });
  },
  redo() {
    const s = get();
    if (!s.future.length) return;
    const next = s.future[0];
    set({
      doc: next,
      past: [...s.past, s.doc],
      future: s.future.slice(1),
      key: null,
      sel: s.sel.filter((id) => next.objects.some((o) => o.id === id)),
    });
  },
  setSel(ids) {
    set({ sel: ids });
    if (ids.length) set({ tab: 'props' });
  },
  setTool(t) {
    set({ tool: t });
  },
  setTab(t) {
    set({ tab: t });
  },
  load(d) {
    const s = get();
    syncDerived(d);
    set({ doc: d, past: [...s.past.slice(-LIMIT), s.doc], future: [], sel: [], key: null, fitSeq: s.fitSeq + 1 });
  },
  showToast(msg) {
    set({ toast: { msg, id: Date.now() } });
  },
  requestFit() {
    set({ fitSeq: get().fitSeq + 1 });
  },
  requestFocus() {
    set({ focusSeq: get().focusSeq + 1 });
  },
  setFileName(n) {
    set({ fileName: n || 'kice-figure' });
  },
  setRegularN(n) {
    set({ regularN: Math.max(3, Math.min(12, Math.round(n) || 3)) });
  },
  setClipboard(c) {
    set({ clipboard: c });
  },
}));

// 자동 저장
let saveTimer: number | undefined;
useStore.subscribe((s, prev) => {
  if (s.doc === prev.doc) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(useStore.getState().doc));
    } catch {
      /* 무시 */
    }
  }, 400);
});

// 개발 모드 디버깅용
if (import.meta.env.DEV) (window as unknown as { __kice: typeof useStore }).__kice = useStore;
