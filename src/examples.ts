import type { Doc, PointObj } from './types';
import {
  defaultSettings, L, newAngle, newBag, newCards, newCircle, newDataTable, newGraph, newPoint, newPolygon, newRegion, newSeedRegion,
  newSegment, newText,
} from './defaults';

const onCurve = (p: PointObj, id: string, t: number) => {
  p.def = { type: 'on', id, t };
  return p;
};

/** 삼차함수 그래프 + 극값의 점선 표시 (눈금은 점 위치를 따라 자동) */
export function exampleCubic(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -2.6, xmax: 3, ymin: -2.8, ymax: 3.2, sx: 30, sy: 30 });
  const g = newGraph('x^3 - 3x', -2.15, 2.25);
  g.label = L('y=f(x)', 1, 8);
  const a = onCurve(newPoint(-1, 2, 'A'), g.id, -1);
  a.projX = true;
  a.projY = true;
  a.label = L('A', 0, -10);
  const b = onCurve(newPoint(1, -2, 'B'), g.id, 1);
  b.projX = true;
  b.projY = true;
  b.label = L('B', 0, 10);
  return { version: 1, settings: s, objects: [g, a, b] };
}

/** 원에 내접하는 직각삼각형 + 각 표시 */
export function exampleCircle(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -3, xmax: 3, ymin: -3, ymax: 3, sx: 30, sy: 30 });
  s.axes.show = false;
  const o = newPoint(0, 0, 'O');
  o.dot = 'filled';
  o.label = L('O', 0, 10);
  const B = newPoint(-2, 0, 'B');
  B.label = L('B', -10, 0);
  const C = newPoint(2, 0, 'C');
  C.label = L('C', 10, 0);
  const circ = newCircle(o.id, 2, 'through', { p: C.id });
  const A = onCurve(newPoint(0, 2, 'A'), circ.id, (115 * Math.PI) / 180);
  A.label = L('A', -3, -10);
  const tri = newPolygon([A.id, B.id, C.id]);
  const right = newAngle(B.id, A.id, C.id, true);
  const theta = newAngle(A.id, B.id, C.id, false);
  theta.radius = 11;
  const oa = newSegment(o.id, A.id);
  oa.stroke.style = 'dotted';
  return { version: 1, settings: s, objects: [circ, tri, oa, right, theta, o, A, B, C] };
}

/** 두 곡선으로 둘러싸인 영역 (클릭 채우기) */
export function exampleRegion(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -2.4, xmax: 3, ymin: -0.9, ymax: 5.4, sx: 26, sy: 26 });
  const g1 = newGraph('x^2', -2.2, 2.3);
  g1.label = L('y=x^2', -44, 2);
  const g2 = newGraph('x + 2', -2.3, 2.9);
  g2.label = L('y=x+2', 1, 12);
  const r = newSeedRegion(0.5, 1.5);
  r.axisWalls = 'off';
  const p = newPoint(-1, 1, 'P', { type: 'intersect', o1: g1.id, o2: g2.id });
  p.label = L('P', -10, -4);
  p.projX = true;
  const q = newPoint(2, 4, 'Q', { type: 'intersect', o1: g1.id, o2: g2.id });
  q.label = L('Q', -10, -4);
  q.projX = true;
  return { version: 1, settings: s, objects: [r, g1, g2, p, q] };
}

/** 로그함수와 점근선 */
export function exampleLog(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -1.6, xmax: 5, ymin: -2.6, ymax: 2.8, sx: 30, sy: 30 });
  const g = newGraph('\\log_{2}(x+1)', -0.98, 4.6);
  g.label = L('y=\\log_{2}(x+1)', -40, -12);
  const a = newPoint(-1, -2.6, '');
  a.hidden = true;
  const b = newPoint(-1, 2.8, '');
  b.hidden = true;
  const asym = newSegment(a.id, b.id);
  asym.stroke.style = 'dashed';
  const lbl = newText(-1, 0, '-1');
  lbl.label = L('-1', -9, 9);
  const p = onCurve(newPoint(3, 2, 'P'), g.id, 3);
  p.dot = 'filled';
  p.projX = true;
  p.projY = true;
  p.label = L('P', 0, -10);
  return { version: 1, settings: s, objects: [g, asym, a, b, lbl, p] };
}

/** 외접원·수선의 발 (점을 움직이면 모두 따라 움직임) */
export function exampleConstruct(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -3.2, xmax: 3.6, ymin: -2.6, ymax: 3.4, sx: 30, sy: 30 });
  s.axes.show = false;
  s.grid.step = 0.25;
  const A = newPoint(-0.6, 2.2, 'A');
  A.label = L('A', 0, -10);
  const B = newPoint(-2, -1, 'B');
  B.label = L('B', -10, 3);
  const C = newPoint(2.4, -1, 'C');
  C.label = L('C', 10, 3);
  const tri = newPolygon([A.id, B.id, C.id]);
  const bc = newSegment(B.id, C.id);
  bc.hidden = true;
  const circ = newCircle(A.id, 1, 'circum', { pts: [A.id, B.id, C.id] });
  const O = newPoint(0, 0, 'O', { type: 'center', circle: circ.id });
  O.dot = 'filled';
  O.label = L('O', 8, 6);
  const H = newPoint(0, 0, 'H', { type: 'foot', p: A.id, line: bc.id });
  H.label = L('H', 0, 10);
  const AH = newSegment(A.id, H.id);
  AH.stroke.style = 'dashed';
  const right = newAngle(A.id, H.id, C.id, true);
  right.radius = 5;
  const info = newText(1.6, 2.8, '\\overline{AH}=#{dist(A,H)}');
  return { version: 1, settings: s, objects: [circ, tri, bc, AH, right, A, B, C, O, H, info] };
}

/** 확통: 두 주머니와 카드 배열 */
export function exampleBags(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -4, xmax: 4, ymin: -3, ymax: 3 });
  s.axes.show = false;
  s.grid.show = false;
  const a = newBag(-1.6, 1.3);
  a.label = L('A');
  const b = newBag(1.6, 1.3);
  b.label = L('B');
  b.balls = [
    { text: '1', color: 'white' },
    { text: '2', color: 'white' },
    { text: '3', color: 'black' },
    { text: '4', color: 'black' },
    { text: '5', color: 'black' },
  ];
  const cards = newCards(0, -1.6);
  cards.cols = 6;
  cards.texts = [];
  cards.colLabels = Array.from({ length: 6 }, (_, i) => `${i + 1}번째\\\\자리`);
  return { version: 1, settings: s, objects: [a, b, cards] };
}

/** 확통: 정규분포 곡선의 꼬리 넓이와 표준정규분포표 */
export function exampleNormal(): Doc {
  const s = defaultSettings();
  Object.assign(s, { xmin: -3.4, xmax: 3.6, ymin: -0.12, ymax: 1.2, sx: 26, sy: 90 });
  s.axes.showO = false;
  s.axes.yLabel = L('');
  s.grid.show = false;
  s.grid.step = 0.1;
  const g = newGraph('exp(-x^2/2)', -3.2, 3.2);
  g.label = L('');
  const z = newPoint(1, 0, '', { type: 'on', id: g.id, t: 1 });
  const foot = newPoint(1, 0, 'z', { type: 'foot', p: z.id, line: 'axis-x' });
  foot.label = L('z', 0, 10);
  const vline = newSegment(z.id, foot.id);
  const mean = newText(0, 0, '0');
  mean.label = L('0', 0, 10);
  // 꼬리 넓이: 곡선과 x축 사이, x = 1 부터 오른쪽
  const r = newRegion('exp(-x^2/2)', '0', 1, 3.2);
  const t = newDataTable(0.1, -1.05);
  t.text = 'z & P(0\\le Z\\le z)\n0.5 & 0.1915\n1.0 & 0.3413\n1.5 & 0.4332\n2.0 & 0.4772';
  return { version: 1, settings: s, objects: [r, g, vline, z, foot, mean, t] };
}

export const EXAMPLES: { name: string; make: () => Doc }[] = [
  { name: '삼차함수와 극값', make: exampleCubic },
  { name: '원과 내접삼각형', make: exampleCircle },
  { name: '두 곡선 사이의 넓이', make: exampleRegion },
  { name: '로그함수와 점근선', make: exampleLog },
  { name: '외접원과 수선의 발 (작도)', make: exampleConstruct },
  { name: '주머니와 카드 (확통)', make: exampleBags },
  { name: '정규분포와 표 (확통)', make: exampleNormal },
];


