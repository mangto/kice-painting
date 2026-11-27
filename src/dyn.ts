/**
 * 동적 라벨: 라벨 안의 #{식} 을 계산값(LaTeX)으로 바꾼다.
 *   #{x}, #{y}         — 점 라벨/축 눈금: 그 점의 좌표
 *   #{len}             — 선분 라벨: 길이
 *   #{deg}             — 각 표시 라벨: 각의 크기(도)
 *   #{r}               — 원 라벨: 반지름
 *   #{A.x}, #{B.y}     — 이름이 A, B 인 점의 좌표
 *   #{dist(A,B)}, #{slope(A,B)}, #{angle(A,B,C)}, #{area(A,B,C)}, #{mid(A,B).x}
 *   #{f(2)}            — 라벨이 y=f(x) 인 그래프의 함숫값
 *   #{식:2}            — 소수 둘째 자리까지 (기본은 정수·분수·근호·π 꼴 자동 인식)
 */
import type { Doc, GraphObj, Label, PointObj } from './types';
import type { Resolved } from './resolve';
import { evalWithScope } from './math/expr';
import type { Vec } from './math/geom';

const EPS = 1e-8;

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

function asRational(v: number, maxQ = 12): [number, number] | null {
  for (let q = 1; q <= maxQ; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v - p / q) < EPS * Math.max(1, Math.abs(v))) {
      const g = gcd(p, q) || 1;
      return [p / g, q / g];
    }
  }
  return null;
}

const fracTex = (p: number, q: number, tail = '') => {
  const sign = p < 0 ? '-' : '';
  const ap = Math.abs(p);
  const num = tail && ap === 1 ? tail : String(ap) + tail;
  return q === 1 ? sign + num : `${sign}\\frac{${num}}{${q}}`;
};

/** 수를 평가원 표기 LaTeX 로: 정수, 분수, a√b/c, kπ/q, 아니면 소수 */
export function niceTex(v: number, digits?: number): string {
  if (!Number.isFinite(v)) return '?';
  if (digits != null) {
    const s = Number(v.toFixed(digits)).toString();
    return s;
  }
  if (Math.abs(v) < 1e-12) return '0';
  const r = asRational(v);
  if (r) return fracTex(r[0], r[1]);
  // 근호: v = k√m / q
  const v2 = v * v;
  for (let q = 1; q <= 12; q++) {
    const n = v2 * q * q;
    const ni = Math.round(n);
    if (ni > 0 && ni < 10000 && Math.abs(n - ni) < 1e-6 * Math.max(1, n)) {
      let k = 1;
      let m = ni;
      for (let f = 2; f * f <= m; f++)
        while (m % (f * f) === 0) {
          m /= f * f;
          k *= f;
        }
      if (m === 1) continue;
      const g = gcd(k, q);
      const kk = k / g;
      const qq = q / g;
      const sign = v < 0 ? '-' : '';
      const num = (kk === 1 ? '' : String(kk)) + `\\sqrt{${m}}`;
      return qq === 1 ? sign + num : `${sign}\\frac{${num}}{${qq}}`;
    }
  }
  // π 배수
  const rp = asRational(v / Math.PI);
  if (rp) return fracTex(rp[0], rp[1], '\\pi');
  return Number(v.toFixed(2)).toString();
}

/** 점 라벨 텍스트에서 변수 이름 추출: "P_1" → P_1, "\mathrm{H}" → H */
export function pointVarName(text: string): string | null {
  const t = text
    .replace(/\\(mathrm|rm|text|mathit|it)\s*/g, '')
    .replace(/[{}\s$]/g, '');
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(t) ? t : null;
}

const RESERVED = new Set(['e', 'pi', 'i', 'x', 'y', 'len', 'deg', 'r', 'E', 'PI', 'Infinity', 'NaN']);

export function buildScope(doc: Doc, res: Resolved): Record<string, unknown> {
  const scope: Record<string, unknown> = {};
  const P = (v: unknown): Vec => (v && typeof v === 'object' ? (v as Vec) : { x: NaN, y: NaN });
  scope.dist = (a: unknown, b: unknown) => {
    const p = P(a);
    const q = P(b);
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  scope.slope = (a: unknown, b: unknown) => {
    const p = P(a);
    const q = P(b);
    return (q.y - p.y) / (q.x - p.x);
  };
  scope.mid = (a: unknown, b: unknown) => {
    const p = P(a);
    const q = P(b);
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  };
  scope.angle = (a: unknown, o: unknown, b: unknown) => {
    const A = P(a);
    const O = P(o);
    const B = P(b);
    const u = Math.atan2(A.y - O.y, A.x - O.x);
    const v = Math.atan2(B.y - O.y, B.x - O.x);
    let d = Math.abs(((v - u) * 180) / Math.PI) % 360;
    if (d > 180) d = 360 - d;
    return d;
  };
  scope.area = (...ps: unknown[]) => {
    const v = ps.map(P);
    let s = 0;
    for (let i = 0; i < v.length; i++) {
      const a = v[i];
      const b = v[(i + 1) % v.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  };
  for (const o of doc.objects) {
    if (o.kind === 'point') {
      const name = pointVarName((o as PointObj).label.text);
      const v = res.pts.get(o.id);
      if (name && v && !RESERVED.has(name)) scope[name] = { x: v.x, y: v.y };
    } else if (o.kind === 'graph' && o.type === 'fx') {
      const m = /([a-zA-Z])\s*\(\s*x\s*\)/.exec((o as GraphObj).label.text);
      const f = res.graphs.get(o.id)?.f;
      if (m && f && !RESERVED.has(m[1])) scope[m[1]] = f;
    }
  }
  return scope;
}

export const hasDyn = (text: string) => text.includes('#{');

/** #{식[:자릿수]} 를 계산 결과로 치환 */
export function expandLabel(text: string, scope: Record<string, unknown>, local: Record<string, unknown> = {}): string {
  if (!hasDyn(text)) return text;
  const sc = { ...scope, ...local };
  let out = '';
  let i = 0;
  while (i < text.length) {
    const j = text.indexOf('#{', i);
    if (j < 0) {
      out += text.slice(i);
      break;
    }
    out += text.slice(i, j);
    // 짝 맞는 } 찾기
    let depth = 1;
    let k = j + 2;
    for (; k < text.length && depth; k++) {
      if (text[k] === '{') depth++;
      else if (text[k] === '}') depth--;
    }
    const body = text.slice(j + 2, k - 1);
    const m = /^(.*?)(?::(\d))?$/.exec(body)!;
    const v = evalWithScope(m[1], sc);
    out += `{${niceTex(v, m[2] != null ? Number(m[2]) : undefined)}}`;
    i = k;
  }
  return out;
}

export type { Label };
