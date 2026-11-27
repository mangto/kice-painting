import type {
  AngleObj, CircleObj, Doc, GraphObj, Id, Label, PointDef, PointObj, PolygonObj, RegionObj, SegmentObj, Settings, TextObj,
} from './types';

export const FONT_PRESETS: { name: string; value: string }[] = [
  { name: 'Times New Roman', value: '"Times New Roman", "STIX Two Text", Times, "Batang", "바탕", serif' },
  { name: 'HyhwpEQ (한글 수식 글꼴)', value: '"HyhwpEQ", "Times New Roman", "Batang", "바탕", serif' },
  { name: '함초롬바탕', value: '"HCR Batang", "함초롬바탕", "Times New Roman", serif' },
  { name: 'STIX Two', value: '"STIX Two Text", "STIX Two Math", "Times New Roman", serif' },
  { name: 'Cambria', value: 'Cambria, "Times New Roman", "Batang", serif' },
];

export const uid = (p = 'o') => p + Math.random().toString(36).slice(2, 9);
export const L = (text = '', dx = 0, dy = 0): Label => ({ text, dx, dy });

export function defaultStyle(): Settings['style'] {
  return {
    color: '#000000',
    curveWidth: 0.9,
    lineWidth: 0.8,
    axisWidth: 0.7,
    axisColor: '#3a3a3a',
    auxWidth: 0.75,
    fontSize: 12,
    fontFamily: FONT_PRESETS[0].value,
    fillColor: '#d4d4d4',
    dotRadius: 1.7,
    uprightCaps: true,
  };
}

export function defaultSettings(): Settings {
  return {
    sx: 28,
    sy: 28,
    xmin: -3,
    xmax: 4,
    ymin: -3,
    ymax: 4,
    axes: {
      show: true,
      arrows: true,
      showO: true,
      xLabel: L('x', 0, 1),
      yLabel: L('y', 0, 4),
      oLabel: L('O', 0, 0),
    },
    grid: { show: true, snap: true, step: 0.5 },
    style: defaultStyle(),
  };
}

export function emptyDoc(): Doc {
  return { version: 1, objects: [], settings: defaultSettings() };
}

export function newPoint(x: number, y: number, label = '', def: PointDef = { type: 'free' }): PointObj {
  return {
    id: uid('p'),
    kind: 'point',
    x,
    y,
    def,
    label: L(label, 8, -8),
    dot: 'none',
    projX: false,
    projY: false,
    projXLabel: L('#{x}'),
    projYLabel: L('#{y}'),
  };
}

/** 작도용 보조점 (숨김) */
export function helperPoint(def: PointDef): PointObj {
  const p = newPoint(0, 0, '', def);
  p.hidden = true;
  return p;
}

export function newSegment(a: Id, b: Id, mode: SegmentObj['mode'] = 'segment'): SegmentObj {
  return { id: uid('s'), kind: 'segment', a, b, mode, stroke: { style: 'solid', width: 1 }, label: L('', 0, -9), ticks: 0 };
}

export function newCircle(c: Id, r: number, def: CircleObj['def'] = 'radius', extra: Partial<CircleObj> = {}): CircleObj {
  return {
    id: uid('c'), kind: 'circle', def, c, r, stroke: { style: 'solid', width: 1 }, arc: false, start: 0, end: 180,
    sector: false, fill: 'none', label: L(''), ...extra,
  };
}

export function newPolygon(pts: Id[]): PolygonObj {
  return { id: uid('g'), kind: 'polygon', pts, stroke: { style: 'solid', width: 1 }, showStroke: true, fill: 'none' };
}

export function newAngle(a: Id, o: Id, b: Id, right: boolean): AngleObj {
  return { id: uid('a'), kind: 'angle', a, o, b, right, radius: right ? 6 : 9, count: 1, fill: false, label: L(right ? '' : '\\theta') };
}

export function newGraph(expr: string, tMin: number, tMax: number): GraphObj {
  return {
    id: uid('f'), kind: 'graph', type: 'fx', expr, exprX: 'cos(t)', exprY: 'sin(t)', tMin, tMax,
    stroke: { style: 'solid', width: 1 }, label: L('', 1, 8), labelT: null, startDot: 'none', endDot: 'none',
  };
}

export function newRegion(upper: string, lower: string, xMin: number, xMax: number): RegionObj {
  return { id: uid('r'), kind: 'region', mode: 'between', seedX: 0, seedY: 0, upper, lower, xMin, xMax, fill: 'gray' };
}

export function newSeedRegion(x: number, y: number): RegionObj {
  return { id: uid('r'), kind: 'region', mode: 'seed', seedX: x, seedY: y, upper: 'x^2', lower: '0', xMin: 0, xMax: 1, fill: 'gray' };
}

export function newText(x: number, y: number, text: string): TextObj {
  return { id: uid('t'), kind: 'text', x, y, label: L(text) };
}

const LETTERS = 'ABCDEFGHIJKLMNPQRSTUVWXYZ';
export function nextPointLabel(doc: Doc, prefer?: string): string {
  const used = new Set(doc.objects.filter((o) => o.kind === 'point').map((o) => (o as PointObj).label.text));
  if (prefer && !used.has(prefer)) return prefer;
  for (const c of LETTERS) if (!used.has(c)) return c;
  for (let i = 1; ; i++) if (!used.has('P_' + i)) return 'P_' + i;
}
