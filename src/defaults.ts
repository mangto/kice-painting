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
    stroke: { style: 'solid', width: 1 }, label: L('', 1, 8), labelT: null, labelAuto: true, startDot: 'none', endDot: 'none',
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

// ---------------- 확률과 통계 그림 ----------------
import type { BagObj, BallSpec, CardsObj, DataTableObj, DiceObj, RoadsObj, RoundTableObj } from './types';

export const numberedBalls = (n: number, color: BallSpec['color'] = 'gray'): BallSpec[] =>
  Array.from({ length: n }, (_, i) => ({ text: String(i + 1), color }));

export function newBag(x: number, y: number, shape: BagObj['shape'] = 'bag'): BagObj {
  return { id: uid('b'), kind: 'bag', x, y, shape, scale: 1, ballSize: 1, balls: numberedBalls(3), label: L(shape === 'none' ? '' : 'A') };
}

export function newCards(x: number, y: number): CardsObj {
  return {
    id: uid('k'), kind: 'cards', x, y, rows: 1, cols: 5, w: 24, h: 32, gap: 9, texts: ['1', '2', '3', '4', '5'],
    frame: 'double', colLabels: [], rowLabels: [], arrows: true,
  };
}

export function newDice(x: number, y: number): DiceObj {
  return { id: uid('d'), kind: 'dice', x, y, value: 5, size: 28, view: 'face' };
}

export function newRoundTable(x: number, y: number): RoundTableObj {
  return {
    id: uid('t'), kind: 'roundtable', x, y, r: 34, n: 6, seat: 'circle', seatSize: 16, rotate: 90,
    labels: [], center: '',
  };
}

export function newRoads(x: number, y: number): RoadsObj {
  return { id: uid('w'), kind: 'roads', x, y, cols: 4, rows: 3, cell: 20, points: 'A(0,0), B(4,3)', remove: '' };
}

export function newDataTable(x: number, y: number): DataTableObj {
  return {
    id: uid('m'), kind: 'datatable', x, y, headerCol: false,
    text: 'X & 0 & 1 & 2 & \\text{합계}\nP(X=x) & \\frac{1}{4} & a & \\frac{1}{4} & 1',
  };
}
