/**
 * 닫힌 영역 자동 채우기 (페인트 통).
 * 모든 선을 래스터에 벽으로 그린 뒤 클릭한 점에서 flood fill → 경계 추적 → 벡터 경로.
 * 결과는 종이 좌표계 SVG path (fill-rule: evenodd).
 */
import type { Vec } from './math/geom';

export interface Wall {
  d: string;
}

const cache = new Map<string, string | null>();
let canvas: HTMLCanvasElement | null = null;

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

type Frame = { x0: number; y0: number; x1: number; y1: number };
export type AxisWalls = 'auto' | 'on' | 'off';

/**
 * axisMode 'auto': 먼저 좌표축을 무시하고 채워 보고, 영역이 밖으로 새면 축을 경계로 다시 시도,
 * 그래도 새면 표시 범위(프레임)까지 채운다.
 */
export function floodFillPath(walls: Wall[], axisWalls: Wall[], frame: Frame, seed: Vec, axisMode: AxisWalls = 'auto'): string | null {
  const key =
    axisMode + '|' + frame.x0 + ',' + frame.y0 + ',' + frame.x1 + ',' + frame.y1 + '|' + f2(seed.x) + ',' + f2(seed.y) + '|' +
    walls.map((w) => w.d).join(';') + '|' + axisWalls.map((w) => w.d).join(';');
  if (cache.has(key)) return cache.get(key)!;
  let out: string | null = null;
  const tries: [Wall[], boolean][] =
    axisMode === 'on'
      ? [[[...walls, ...axisWalls], false], [[...walls, ...axisWalls], true]]
      : axisMode === 'off'
        ? [[walls, false], [walls, true]]
        : [[walls, false], [[...walls, ...axisWalls], false], [[...walls, ...axisWalls], true]];
  for (const [w, useFrame] of tries) {
    const r = compute(w, frame, seed, useFrame);
    if (r === 'leak') continue;
    out = r;
    break;
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** 클릭 시점에 축을 경계로 써야 하는지 판단 ('off': 축 없이 닫힘, 'on': 축이 필요) */
export function detectAxisMode(walls: Wall[], axisWalls: Wall[], frame: Frame, seed: Vec): 'on' | 'off' {
  if (!axisWalls.length) return 'off';
  return compute(walls, frame, seed, false) === 'leak' ? 'on' : 'off';
}

function compute(walls: Wall[], frame: Frame, seed: Vec, useFrame: boolean): string | null | 'leak' {
  const fw = frame.x1 - frame.x0;
  const fh = frame.y1 - frame.y0;
  if (!(fw > 0 && fh > 0)) return null;
  const pad = 2;
  const K = Math.max(1.5, Math.min(6, 1100 / Math.max(fw, fh)));
  const W = Math.ceil((fw + pad * 2) * K);
  const H = Math.ceil((fh + pad * 2) * K);
  if (!canvas) canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(K, 0, 0, K, (pad - frame.x0) * K, (pad - frame.y0) * K);
  ctx.lineWidth = 1.6 / K;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000';
  for (const w of walls) {
    try {
      ctx.stroke(new Path2D(w.d));
    } catch {
      /* 잘못된 경로 무시 */
    }
  }
  if (useFrame) ctx.strokeRect(frame.x0, frame.y0, fw, fh);
  const data = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;
  const wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = data[i * 4 + 3] > 10 ? 1 : 0;

  // 시작점
  let sx = Math.floor((seed.x - frame.x0 + pad) * K);
  let sy = Math.floor((seed.y - frame.y0 + pad) * K);
  if (sx < 0 || sy < 0 || sx >= W || sy >= H) return null;
  if (wall[sy * W + sx]) {
    let found = false;
    for (let r = 1; r <= 6 && !found; r++)
      for (let dy = -r; dy <= r && !found; dy++)
        for (let dx = -r; dx <= r && !found; dx++) {
          const x = sx + dx;
          const y = sy + dy;
          if (x >= 0 && y >= 0 && x < W && y < H && !wall[y * W + x]) {
            sx = x;
            sy = y;
            found = true;
          }
        }
    if (!found) return null;
  }

  // flood fill (4방향)
  const mask = new Uint8Array(N);
  const stack = [sy * W + sx];
  mask[sy * W + sx] = 1;
  let count = 0;
  let leaked = false;
  while (stack.length) {
    const p = stack.pop()!;
    count++;
    const x = p % W;
    const y = (p - x) / W;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) leaked = true;
    if (x > 0 && !mask[p - 1] && !wall[p - 1]) {
      mask[p - 1] = 1;
      stack.push(p - 1);
    }
    if (x < W - 1 && !mask[p + 1] && !wall[p + 1]) {
      mask[p + 1] = 1;
      stack.push(p + 1);
    }
    if (y > 0 && !mask[p - W] && !wall[p - W]) {
      mask[p - W] = 1;
      stack.push(p - W);
    }
    if (y < H - 1 && !mask[p + W] && !wall[p + W]) {
      mask[p + W] = 1;
      stack.push(p + W);
    }
  }
  if (count < 4) return null;
  if (leaked && !useFrame) return 'leak';

  // 벽 쪽으로 2픽셀 팽창 (선의 중심선까지 채워 틈이 없게)
  for (let it = 0; it < 2; it++) {
    const add: number[] = [];
    for (let p = 0; p < N; p++) {
      if (mask[p] || !wall[p]) continue;
      const x = p % W;
      if ((x > 0 && mask[p - 1]) || (x < W - 1 && mask[p + 1]) || (p >= W && mask[p - W]) || (p < N - W && mask[p + W])) add.push(p);
    }
    for (const p of add) mask[p] = 1;
  }

  // 경계 추적: 픽셀 가장자리를 방향 있는 변으로 모아 고리로 연결
  const V = W + 1;
  const next = new Map<number, number[]>();
  const addEdge = (a: number, b: number) => {
    const l = next.get(a);
    if (l) l.push(b);
    else next.set(a, [b]);
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!mask[p]) continue;
      if (y === 0 || !mask[p - W]) addEdge(y * V + x, y * V + x + 1);
      if (x === W - 1 || !mask[p + 1]) addEdge(y * V + x + 1, (y + 1) * V + x + 1);
      if (y === H - 1 || !mask[p + W]) addEdge((y + 1) * V + x + 1, (y + 1) * V + x);
      if (x === 0 || !mask[p - 1]) addEdge((y + 1) * V + x, y * V + x);
    }
  const loops: Vec[][] = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const loop: Vec[] = [];
      let v = start;
      for (let guard = 0; guard < 2_000_000; guard++) {
        const l = next.get(v);
        if (!l || !l.length) break;
        const w = l.pop()!;
        loop.push({ x: v % V, y: Math.floor(v / V) });
        v = w;
        if (v === start) break;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  if (!loops.length) return null;

  const toPaper = (p: Vec) => ({ x: p.x / K + frame.x0 - pad, y: p.y / K + frame.y0 - pad });
  let d = '';
  for (const loop of loops) {
    const simp = simplifyClosed(loop, 0.75);
    if (simp.length < 3) continue;
    const pts = simp.map(toPaper);
    d += 'M' + f2(pts[0].x) + ' ' + f2(pts[0].y);
    for (let i = 1; i < pts.length; i++) d += 'L' + f2(pts[i].x) + ' ' + f2(pts[i].y);
    d += 'Z';
  }
  return d || null;
}

/** 닫힌 다각형 Douglas–Peucker 단순화 */
function simplifyClosed(pts: Vec[], eps: number): Vec[] {
  if (pts.length < 8) return pts;
  // 가장 먼 두 점으로 나눠 각각 단순화
  let far = 0;
  let fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const a = dp(pts.slice(0, far + 1), eps);
  const b = dp([...pts.slice(far), pts[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function dp(pts: Vec[], eps: number): Vec[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const A = pts[s];
    const B = pts[e];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const L = Math.hypot(dx, dy) || 1;
    let md = 0;
    let mi = -1;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((pts[i].x - A.x) * dy - (pts[i].y - A.y) * dx) / L;
      if (d > md) {
        md = d;
        mi = i;
      }
    }
    if (mi >= 0 && md > eps) {
      keep[mi] = 1;
      stack.push([s, mi], [mi, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
