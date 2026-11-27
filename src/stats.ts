/**
 * 확률과 통계 그림: 주머니·상자의 공, 카드 배열, 주사위, 원탁, 도로망, 표.
 * 평가원 그림 관례 — 공은 회색 입체 음영 + 가운데 숫자, 카드는 회색 테두리가 있는 이중 테두리,
 * 자리 표시는 화살표와 글자.
 */
import type { BagObj, BallSpec, CardsObj, DataTableObj, DiceObj, Label, Obj, RoadsObj, RoundTableObj, Style } from './types';
import type { Vec } from './math/geom';
import { layoutMath } from './mathText';
import type { Entry } from './scene';

export const BALL_GRAD = { gray: 'kice-ball-gray', black: 'kice-ball-black' };

export interface StatsCtx {
  out: Entry[];
  st: Style;
  P: (v: Vec) => Vec;
  /** scene 의 라벨 함수 (끌어서 옮길 수 있는 라벨) */
  label: (id: string, field: string, ax: number, ay: number, lb: Label, align?: string) => void;
}

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

function path(c: StatsCtx, id: string, d: string, o: { stroke?: string | null; width?: number; fill?: string | null; layer?: number; round?: boolean } = {}) {
  c.out.push({
    id,
    layer: o.layer ?? 5,
    dr: {
      t: 'path',
      d,
      stroke: o.stroke === undefined ? c.st.color : o.stroke,
      width: o.width ?? c.st.lineWidth,
      dash: null,
      fill: o.fill ?? null,
      round: o.round,
    },
  });
}

/** 가운데 정렬 글자 (끌 수 없는 내부 글자) */
function text(c: StatsCtx, id: string, x: number, y: number, s: string, o: { size?: number; color?: string; align?: string; gap?: number } = {}) {
  if (!s.trim()) return;
  const size = o.size ?? c.st.fontSize;
  const box = layoutMath(s, size, c.st.fontFamily, c.st.uprightCaps);
  const h = box.asc + box.desc;
  const g = o.gap ?? 3;
  const al = o.align ?? '';
  let cx = x;
  let cy = y;
  if (al.includes('l')) cx = x - g - box.w / 2;
  if (al.includes('r')) cx = x + g + box.w / 2;
  if (al.includes('a')) cy = y - g - h / 2;
  if (al.includes('b')) cy = y + g + h / 2;
  c.out.push({
    id,
    layer: 10,
    dr: { t: 'label', ref: { id, field: '' }, box, x0: cx - box.w / 2, y0: cy + (box.asc - box.desc) / 2, color: o.color ?? c.st.color, family: c.st.fontFamily },
  });
}

function hitRect(c: StatsCtx, id: string, x0: number, y0: number, x1: number, y1: number) {
  c.out.push({
    id,
    layer: 1,
    dr: { t: 'path', d: `M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(x0)}Z`, stroke: null, width: 0, dash: null, fill: 'transparent' },
    hit: 'area',
    noWall: true,
  });
}

const circlePath = (x: number, y: number, r: number) =>
  `M${f2(x - r)} ${f2(y)}A${f2(r)} ${f2(r)} 0 1 0 ${f2(x + r)} ${f2(y)}A${f2(r)} ${f2(r)} 0 1 0 ${f2(x - r)} ${f2(y)}Z`;

const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
  const q = Math.min(r, w / 2, h / 2);
  return (
    `M${f2(x + q)} ${f2(y)}H${f2(x + w - q)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(x + w)} ${f2(y + q)}V${f2(y + h - q)}` +
    `A${f2(q)} ${f2(q)} 0 0 1 ${f2(x + w - q)} ${f2(y + h)}H${f2(x + q)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(x)} ${f2(y + h - q)}` +
    `V${f2(y + q)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(x + q)} ${f2(y)}Z`
  );
};

/** 끝에 작은 채운 화살촉이 있는 화살표 (x2,y2 쪽) */
function arrow(c: StatsCtx, id: string, x1: number, y1: number, x2: number, y2: number) {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  const AL = 3.6;
  const AW = 1.3;
  const bx = x2 - ux * AL;
  const by = y2 - uy * AL;
  path(c, id, `M${f2(x1)} ${f2(y1)}L${f2(x2 - ux * AL * 0.7)} ${f2(y2 - uy * AL * 0.7)}`, { width: c.st.lineWidth * 0.8 });
  path(c, id, `M${f2(x2)} ${f2(y2)}L${f2(bx - uy * AW)} ${f2(by + ux * AW)}L${f2(bx + uy * AW)} ${f2(by - ux * AW)}Z`, { stroke: null, fill: c.st.color });
}

// ---------------------------------------------------------------- 공
function ball(c: StatsCtx, id: string, x: number, y: number, r: number, b: BallSpec, ballSize: number) {
  const fill = b.color === 'white' ? '#ffffff' : b.color === 'black' ? `url(#${BALL_GRAD.black})` : `url(#${BALL_GRAD.gray})`;
  path(c, id, circlePath(x, y, r), { fill, stroke: '#4a4a4a', width: 0.6, layer: 6 });
  text(c, id, x, y + 0.02 * r, b.text, { size: c.st.fontSize * 0.86 * ballSize, color: b.color === 'black' ? '#ffffff' : c.st.color });
}

export function rowsFor(n: number): number[] {
  const table: Record<number, number[]> = {
    0: [], 1: [1], 2: [2], 3: [2, 1], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [2, 3, 2], 8: [3, 2, 3], 9: [3, 3, 3], 10: [3, 4, 3],
    11: [4, 3, 4], 12: [4, 4, 4],
  };
  if (table[n]) return table[n];
  const rows: number[] = [];
  for (let k = n; k > 0; k -= 4) rows.push(Math.min(4, k));
  return rows;
}

function buildBag(c: StatsCtx, o: BagObj) {
  const p = c.P(o);
  const r = c.st.fontSize * 0.72 * o.ballSize;
  const d = 2 * r;
  const n = o.balls.length;
  const rows = o.shape === 'none' ? (n ? [n] : []) : rowsFor(n);
  const maxRow = Math.max(1, ...rows);
  const gapX = d * 1.28;
  const gapY = d * 1.12;
  let W = 0;
  let H = 0;
  let cy = p.y;
  const gray = '#8f8f8f';
  if (o.shape === 'bag') {
    W = Math.max(30 * o.scale, ((maxRow - 1) * gapX + d) / 2 / 0.72);
    H = Math.max(W * 0.82, ((rows.length - 1) * gapY + d) / 2 / 0.62);
    cy = p.y + 0.1 * H;
    const X = (u: number) => f2(p.x + u * W);
    const Y = (v: number) => f2(p.y + v * H);
    const pt = (u: number, v: number) => `${X(u)} ${Y(v)}`;
    // 몸통
    path(
      c,
      o.id,
      `M${pt(-0.3, -0.98)}C${pt(-0.62, -0.8)} ${pt(-1.0, -0.52)} ${pt(-1.0, 0.08)}C${pt(-1.0, 0.68)} ${pt(-0.55, 0.97)} ${pt(0, 0.97)}` +
        `C${pt(0.55, 0.97)} ${pt(1.0, 0.68)} ${pt(1.0, 0.08)}C${pt(1.0, -0.52)} ${pt(0.62, -0.8)} ${pt(0.3, -0.98)}`,
      { fill: '#ffffff', width: c.st.lineWidth * 0.85 },
    );
    // 주름진 입구
    let rim = `M${pt(-0.3, -0.98)}C${pt(-0.36, -1.08)} ${pt(-0.47, -1.2)} ${pt(-0.5, -1.3)}`;
    const waves = 6;
    for (let k = 0; k < waves; k++) {
      const u0 = -0.5 + k / waves;
      const u1 = u0 + 1 / waves;
      rim += `Q${pt((u0 + u1) / 2, k % 2 ? -1.27 : -1.35)} ${pt(u1, -1.3)}`;
    }
    rim += `C${pt(0.47, -1.2)} ${pt(0.36, -1.08)} ${pt(0.3, -0.98)}`;
    path(c, o.id, rim, { fill: '#ffffff', width: c.st.lineWidth * 0.75 });
    path(c, o.id, `M${pt(-0.5, -1.3)}Q${pt(0, -1.16)} ${pt(0.5, -1.3)}`, { stroke: gray, width: 0.5 });
    // 주름
    let folds = '';
    for (const u of [-0.28, -0.1, 0.1, 0.28]) folds += `M${pt(u * 1.25, -1.24)}L${pt(u * 0.85, -1.02)}`;
    path(c, o.id, folds, { stroke: '#b0b0b0', width: 0.45 });
    // 묶은 끈
    path(c, o.id, `M${pt(-0.31, -0.98)}L${pt(0.31, -0.98)}`, { stroke: gray, width: 1.1 });
    path(
      c,
      o.id,
      `M${pt(-0.27, -0.96)}C${pt(-0.4, -0.8)} ${pt(-0.6, -0.65)} ${pt(-0.72, -0.42)}M${pt(-0.2, -0.95)}C${pt(-0.34, -0.78)} ${pt(-0.52, -0.62)} ${pt(-0.64, -0.4)}`,
      { stroke: gray, width: 0.6, round: true },
    );
    path(c, o.id, `M${pt(-0.72, -0.42)}L${pt(-0.75, -0.34)}M${pt(-0.64, -0.4)}L${pt(-0.66, -0.32)}`, { stroke: gray, width: 0.6, round: true });
    c.label(o.id, 'label', p.x, p.y + 0.97 * H, o.label, 'b');
    hitRect(c, o.id, p.x - W, p.y - 1.35 * H, p.x + W, p.y + 0.97 * H);
  } else if (o.shape === 'box') {
    W = Math.max(30 * o.scale, ((maxRow - 1) * gapX + d) / 2 + 6);
    H = Math.max(W * 0.55, ((rows.length - 1) * gapY + d) / 2 + 5);
    const vx = 0.32 * W;
    const vy = -0.32 * H;
    const x0 = p.x - W;
    const x1 = p.x + W;
    const y0 = p.y - H;
    const y1 = p.y + H;
    const w = c.st.lineWidth * 0.85;
    // 안쪽 (뒷면·옆면)
    path(c, o.id, `M${f2(x0)} ${f2(y0)}L${f2(x0 + vx)} ${f2(y0 + vy)}H${f2(x1 + vx)}L${f2(x1)} ${f2(y0)}Z`, { fill: '#f1f1f1', width: w });
    path(c, o.id, `M${f2(x1)} ${f2(y0)}L${f2(x1 + vx)} ${f2(y0 + vy)}V${f2(y1 + vy)}L${f2(x1)} ${f2(y1)}Z`, { fill: '#e2e2e2', width: w });
    path(c, o.id, `M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(x0)}Z`, { fill: '#ffffff', width: w });
    cy = p.y + 0.05 * H;
    c.label(o.id, 'label', p.x, y1, o.label, 'b');
    hitRect(c, o.id, x0, y0 + vy, x1 + vx, y1);
  } else {
    W = ((maxRow - 1) * gapX + d) / 2;
    H = r;
    c.label(o.id, 'label', p.x, p.y + r, o.label, 'b');
    hitRect(c, o.id, p.x - W - 2, p.y - r - 2, p.x + W + 2, p.y + r + 2);
  }
  // 공 배치
  const totalH = (rows.length - 1) * gapY;
  let k = 0;
  rows.forEach((cnt, ri) => {
    const tw = (cnt - 1) * gapX;
    for (let j = 0; j < cnt; j++, k++) {
      const x = p.x - tw / 2 + j * gapX;
      const y = cy - totalH / 2 + ri * gapY;
      ball(c, o.id, x, y, r, o.balls[k], o.ballSize);
    }
  });
}

// ---------------------------------------------------------------- 카드
function buildCards(c: StatsCtx, o: CardsObj) {
  const p = c.P(o);
  const TW = o.cols * o.w + (o.cols - 1) * o.gap;
  const TH = o.rows * o.h + (o.rows - 1) * o.gap;
  const left = p.x - TW / 2;
  const top = p.y - TH / 2;
  for (let i = 0; i < o.rows; i++)
    for (let j = 0; j < o.cols; j++) {
      const x = left + j * (o.w + o.gap);
      const y = top + i * (o.h + o.gap);
      if (o.frame === 'double') {
        path(c, o.id, roundRect(x, y, o.w, o.h, 1.6), { fill: '#d2d2d2', width: c.st.lineWidth * 0.75, stroke: '#3c3c3c' });
        const ins = Math.max(1.6, Math.min(o.w, o.h) * 0.09);
        path(c, o.id, roundRect(x + ins, y + ins, o.w - 2 * ins, o.h - 2 * ins, 0.6), { fill: '#ffffff', width: 0.4, stroke: '#8a8a8a' });
      } else path(c, o.id, roundRect(x, y, o.w, o.h, 2), { fill: '#ffffff', width: c.st.lineWidth * 0.85 });
      text(c, o.id, x + o.w / 2, y + o.h / 2, o.texts[i * o.cols + j] ?? '', { size: c.st.fontSize * 1.05 });
    }
  const gap = 2.5;
  const alen = 10;
  o.colLabels.forEach((lb, j) => {
    if (!lb.trim() || j >= o.cols) return;
    const cx = left + j * (o.w + o.gap) + o.w / 2;
    const yb = top + TH;
    if (o.arrows) {
      arrow(c, o.id, cx, yb + gap + alen, cx, yb + gap);
      text(c, o.id, cx, yb + gap + alen, lb, { align: 'b', gap: 2, size: c.st.fontSize * 0.85 });
    } else text(c, o.id, cx, yb, lb, { align: 'b', size: c.st.fontSize * 0.85 });
  });
  o.rowLabels.forEach((lb, i) => {
    if (!lb.trim() || i >= o.rows) return;
    const cy = top + i * (o.h + o.gap) + o.h / 2;
    if (o.arrows) {
      arrow(c, o.id, left - gap - alen - 2, cy, left - gap, cy);
      text(c, o.id, left - gap - alen - 2, cy, lb, { align: 'l', gap: 3, size: c.st.fontSize * 0.85 });
    } else text(c, o.id, left, cy, lb, { align: 'l', gap: 4, size: c.st.fontSize * 0.85 });
  });
  hitRect(c, o.id, left, top, left + TW, top + TH);
}

// ---------------------------------------------------------------- 주사위
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function buildDice(c: StatsCtx, o: DiceObj) {
  const p = c.P(o);
  const s = o.size;
  const x0 = p.x - s / 2;
  const y0 = p.y - s / 2;
  const w = c.st.lineWidth * 0.9;
  if (o.view === 'cube') {
    const vx = 0.32 * s;
    const vy = -0.28 * s;
    path(c, o.id, `M${f2(x0)} ${f2(y0)}L${f2(x0 + vx)} ${f2(y0 + vy)}H${f2(x0 + s + vx)}L${f2(x0 + s)} ${f2(y0)}Z`, { fill: '#f4f4f4', width: w });
    path(c, o.id, `M${f2(x0 + s)} ${f2(y0)}L${f2(x0 + s + vx)} ${f2(y0 + vy)}V${f2(y0 + s + vy)}L${f2(x0 + s)} ${f2(y0 + s)}Z`, { fill: '#e4e4e4', width: w });
    path(c, o.id, `M${f2(x0)} ${f2(y0)}H${f2(x0 + s)}V${f2(y0 + s)}H${f2(x0)}Z`, { fill: '#ffffff', width: w });
  } else path(c, o.id, roundRect(x0, y0, s, s, s * 0.14), { fill: '#ffffff', width: w });
  const v = Math.max(1, Math.min(6, Math.round(o.value)));
  const q = s * 0.27;
  const pr = v === 1 ? s * 0.13 : s * 0.085;
  let d = '';
  for (const [a, b] of PIPS[v]) d += circlePath(p.x + a * q, p.y + b * q, pr);
  path(c, o.id, d, { stroke: null, fill: c.st.color, layer: 6 });
  hitRect(c, o.id, x0, y0 - (o.view === 'cube' ? 0.28 * s : 0), x0 + s + (o.view === 'cube' ? 0.32 * s : 0), y0 + s);
}

// ---------------------------------------------------------------- 원탁
function buildRoundTable(c: StatsCtx, o: RoundTableObj) {
  const p = c.P(o);
  path(c, o.id, circlePath(p.x, p.y, o.r), { fill: '#ffffff', width: c.st.curveWidth });
  text(c, o.id, p.x, p.y, o.center);
  const n = Math.max(1, Math.round(o.n));
  const ss = o.seatSize;
  const dist = o.r + ss / 2 + 3;
  for (let k = 0; k < n; k++) {
    const a = ((o.rotate + (k * 360) / n) * Math.PI) / 180;
    const cx = p.x + Math.cos(a) * dist;
    const cy = p.y - Math.sin(a) * dist;
    if (o.seat === 'circle') path(c, o.id, circlePath(cx, cy, ss / 2), { fill: '#ffffff' });
    else {
      // 탁자 쪽을 향하도록 회전한 정사각형
      const ux = Math.cos(a);
      const uy = -Math.sin(a);
      const tx = -uy;
      const ty = ux;
      const h = ss / 2;
      const pts = [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ].map(([s1, s2]) => [cx + (s1 * ux + s2 * tx) * h, cy + (s1 * uy + s2 * ty) * h]);
      path(c, o.id, 'M' + pts.map((q) => `${f2(q[0])} ${f2(q[1])}`).join('L') + 'Z', { fill: '#ffffff' });
    }
    text(c, o.id, cx, cy, o.labels[k] ?? '', { size: c.st.fontSize * Math.min(1, ss / (c.st.fontSize * 1.4)) });
  }
  const R = dist + ss / 2;
  hitRect(c, o.id, p.x - R, p.y - R, p.x + R, p.y + R);
}

// ---------------------------------------------------------------- 도로망
function buildRoads(c: StatsCtx, o: RoadsObj) {
  const p = c.P(o);
  const W = o.cols * o.cell;
  const H = o.rows * o.cell;
  const left = p.x - W / 2;
  const bottom = p.y + H / 2;
  const N = (i: number, j: number) => ({ x: left + i * o.cell, y: bottom - j * o.cell });
  const removed = new Set<string>();
  for (const m of o.remove.matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*-\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/g)) {
    const a = `${m[1]},${m[2]}`;
    const b = `${m[3]},${m[4]}`;
    removed.add(a + '|' + b);
    removed.add(b + '|' + a);
  }
  let d = '';
  const edge = (i1: number, j1: number, i2: number, j2: number) => {
    if (removed.has(`${i1},${j1}|${i2},${j2}`)) return;
    const a = N(i1, j1);
    const b = N(i2, j2);
    d += `M${f2(a.x)} ${f2(a.y)}L${f2(b.x)} ${f2(b.y)}`;
  };
  for (let j = 0; j <= o.rows; j++) for (let i = 0; i < o.cols; i++) edge(i, j, i + 1, j);
  for (let i = 0; i <= o.cols; i++) for (let j = 0; j < o.rows; j++) edge(i, j, i, j + 1);
  path(c, o.id, d, { width: c.st.lineWidth });
  for (const m of o.points.matchAll(/([^,()\s][^,()]*?)\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g)) {
    const name = m[1].trim();
    const i = Number(m[2]);
    const j = Number(m[3]);
    const q = N(i, j);
    path(c, o.id, circlePath(q.x, q.y, c.st.dotRadius), { stroke: null, fill: c.st.color, layer: 8 });
    let al = '';
    al += i <= 0 ? 'l' : i >= o.cols ? 'r' : 'r';
    al += j <= 0 ? 'b' : j >= o.rows ? 'a' : 'a';
    text(c, o.id, q.x, q.y, name, { align: al, gap: 2 });
  }
  hitRect(c, o.id, left, bottom - H, left + W, bottom);
}

// ---------------------------------------------------------------- 표
export function parseTable(src: string): string[][] {
  return src
    .split(/\n|\\\\/)
    .map((r) => r.trim())
    .filter((r) => r.length)
    .map((r) => r.split('&').map((x) => x.trim()));
}

function buildTable(c: StatsCtx, o: DataTableObj) {
  const p = c.P(o);
  const rows = parseTable(o.text);
  if (!rows.length) return;
  const fs = c.st.fontSize;
  const ncol = Math.max(...rows.map((r) => r.length));
  const boxes = rows.map((r) => r.map((t) => layoutMath(t, fs, c.st.fontFamily, c.st.uprightCaps)));
  const padX = fs * 0.7;
  const padY = fs * 0.42;
  const colW = Array.from({ length: ncol }, (_, j) => Math.max(fs * 1.6, ...boxes.map((r) => (r[j] ? r[j].w : 0))) + padX * 2);
  const rowH = boxes.map((r) => Math.max(fs * 1.0, ...r.map((b) => b.asc + b.desc)) + padY * 2);
  const TW = colW.reduce((a, b) => a + b, 0);
  const TH = rowH.reduce((a, b) => a + b, 0);
  const left = p.x - TW / 2;
  const top = p.y - TH / 2;
  const w = c.st.lineWidth * 0.85;
  let d = `M${f2(left)} ${f2(top)}H${f2(left + TW)}V${f2(top + TH)}H${f2(left)}Z`;
  let y = top;
  rowH.forEach((h, i) => {
    if (i > 0) d += `M${f2(left)} ${f2(y)}H${f2(left + TW)}`;
    y += h;
  });
  let x = left;
  colW.forEach((cw, j) => {
    if (j > 0 && !(o.headerCol && j === 1)) d += `M${f2(x)} ${f2(top)}V${f2(top + TH)}`;
    x += cw;
  });
  path(c, o.id, d, { width: w });
  if (o.headerCol && ncol > 1) {
    const x1 = left + colW[0];
    path(c, o.id, `M${f2(x1 - 0.8)} ${f2(top)}V${f2(top + TH)}M${f2(x1 + 0.8)} ${f2(top)}V${f2(top + TH)}`, { width: w * 0.8 });
  }
  y = top;
  rows.forEach((r, i) => {
    let xx = left;
    for (let j = 0; j < ncol; j++) {
      text(c, o.id, xx + colW[j] / 2, y + rowH[i] / 2, r[j] ?? '');
      xx += colW[j];
    }
    y += rowH[i];
  });
  hitRect(c, o.id, left, top, left + TW, top + TH);
}

export function buildStats(c: StatsCtx, o: Obj): boolean {
  switch (o.kind) {
    case 'bag':
      buildBag(c, o);
      return true;
    case 'cards':
      buildCards(c, o);
      return true;
    case 'dice':
      buildDice(c, o);
      return true;
    case 'roundtable':
      buildRoundTable(c, o);
      return true;
    case 'roads':
      buildRoads(c, o);
      return true;
    case 'datatable':
      buildTable(c, o);
      return true;
    default:
      return false;
  }
}

export const isStatsKind = (k: Obj['kind']) => k === 'bag' || k === 'cards' || k === 'dice' || k === 'roundtable' || k === 'roads' || k === 'datatable';
