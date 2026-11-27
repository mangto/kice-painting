import { useStore } from './store';
import { newGraph, newRegion } from './defaults';
import type { GraphObj } from './types';
import { download, exportSizeMm } from './export';
import { compileFn } from './math/expr';
import { rootsOf } from './curves';

export function addGraph() {
  const st = useStore.getState();
  const s = st.doc.settings;
  const g = newGraph('x^2 - 1', s.xmin + 0.3, s.xmax - 0.3);
  st.update((d) => d.objects.push(g));
  st.setSel([g.id]);
  st.setTool('select');
  st.requestFocus();
}

/** 두 곡선 사이 칠하기 (식으로 지정) */
export function addBetweenRegion() {
  const st = useStore.getState();
  const s = st.doc.settings;
  const graphs = st.doc.objects.filter((o) => o.kind === 'graph' && o.type === 'fx') as GraphObj[];
  const upper = graphs[0]?.expr ?? 'x^2';
  const lower = graphs[1]?.expr ?? '0';
  const r = newRegion(upper, lower, Math.max(s.xmin, 0), Math.min(s.xmax, 1));
  st.update((d) => d.objects.unshift(r));
  autoRange(r.id);
  st.setSel([r.id]);
  st.setTool('select');
}

/** 두 곡선의 교점으로 x 범위 자동 설정. 성공 여부 반환 */
export function autoRange(regionId: string): boolean {
  const st = useStore.getState();
  const r = st.doc.objects.find((o) => o.id === regionId);
  if (!r || r.kind !== 'region') return false;
  const f = compileFn(r.upper, 'x').fn;
  const g = compileFn(r.lower, 'x').fn;
  if (!f || !g) return false;
  const s = st.doc.settings;
  const xs = rootsOf((x) => f(x) - g(x), s.xmin, s.xmax);
  if (xs.length < 2) return false;
  // 현재 범위 중심에 가장 가까운 구간
  const mid = (r.xMin + r.xMax) / 2;
  let best: [number, number] = [xs[0], xs[1]];
  let bd = Infinity;
  for (let i = 0; i + 1 < xs.length; i++) {
    const c = (xs[i] + xs[i + 1]) / 2;
    const d = mid >= xs[i] && mid <= xs[i + 1] ? -1 : Math.abs(c - mid);
    if (d < bd) {
      bd = d;
      best = [xs[i], xs[i + 1]];
    }
  }
  const [a, b] = best;
  // 위·아래가 바뀌어 있으면 교환
  const m = (a + b) / 2;
  const swap = f(m) < g(m);
  st.update((d) => {
    const o = d.objects.find((x) => x.id === regionId);
    if (o && o.kind === 'region') {
      o.xMin = Math.round(a * 1e9) / 1e9;
      o.xMax = Math.round(b * 1e9) / 1e9;
      if (swap) [o.upper, o.lower] = [o.lower, o.upper];
    }
  });
  return true;
}

export function saveProject() {
  const st = useStore.getState();
  download(new Blob([JSON.stringify(st.doc, null, 1)], { type: 'application/json' }), st.fileName + '.kice.json');
  st.showToast('프로젝트 저장 (.kice.json)');
}

/** 일반 식 → LaTeX 라벨 (간단 변환) */
export function exprToLatex(expr: string): string {
  let s = expr.trim().replace(/^\s*y\s*=\s*/, '');
  if (s.includes('\\')) return s;
  // 괄호 짝 찾기
  const matchParen = (str: string, open: number) => {
    let d = 0;
    for (let i = open; i < str.length; i++) {
      if (str[i] === '(') d++;
      else if (str[i] === ')') {
        d--;
        if (d === 0) return i;
      }
    }
    return -1;
  };
  const fnBrace = (name: string, tex: (arg: string) => string) => {
    for (let k = 0; k < 20; k++) {
      const i = s.indexOf(name + '(');
      if (i < 0) break;
      const o = i + name.length;
      const c = matchParen(s, o);
      if (c < 0) break;
      s = s.slice(0, i) + tex(s.slice(o + 1, c)) + s.slice(c + 1);
    }
  };
  fnBrace('sqrt', (a) => `\\sqrt{${a}}`);
  fnBrace('abs', (a) => `\\left|${a}\\right|`);
  s = s.replace(/log_(\d+|\{[^}]*\}|[a-z])/g, (_m, b: string) => `\\log_{${b.replace(/[{}]/g, '')}}`);
  s = s.replace(/\b(sin|cos|tan|ln|exp)\b/g, '\\$1');
  s = s.replace(/(^|[^\\_])\blog\b/g, '$1\\log');
  s = s.replace(/\bpi\b/g, '\\pi');
  // ^(…) → ^{…}
  for (let k = 0; k < 20; k++) {
    const i = s.indexOf('^(');
    if (i < 0) break;
    const c = matchParen(s, i + 1);
    if (c < 0) break;
    s = s.slice(0, i) + '^{' + s.slice(i + 2, c) + '}' + s.slice(c + 1);
  }
  s = s.replace(/\^(-?[\w.]+)/g, (_m, e: string) => (e.length > 1 ? `^{${e}}` : `^${e}`));
  s = s.replace(/(\d+)\s*\/\s*(\d+)/g, '\\frac{$1}{$2}');
  s = s.replace(/\*/g, '');
  s = s.replace(/\s+/g, '');
  return 'y=' + s;
}

/** 내보낼 그림의 가로 폭을 mm 로 맞춘다 (눈금 간격 조절, 글자 크기는 유지) */
export function fitWidthMm(target: number): boolean {
  const st = useStore.getState();
  for (let k = 0; k < 3; k++) {
    const cur = exportSizeMm();
    if (!cur || cur.w <= 0) return false;
    const s = useStore.getState().doc.settings;
    // 라벨 여백(고정 크기)을 빼고 비율 계산
    const span = (s.xmax - s.xmin) * s.sx;
    const curPx = cur.w * (96 / 25.4);
    const fixed = Math.max(0, curPx - span);
    const want = target * (96 / 25.4) - fixed;
    if (want <= 10) return false;
    const factor = want / span;
    if (Math.abs(factor - 1) < 0.002) break;
    st.update((d) => {
      d.settings.sx = Math.round(d.settings.sx * factor * 100) / 100;
      d.settings.sy = Math.round(d.settings.sy * factor * 100) / 100;
    }, 'fit-width');
    // 다음 반복은 다시 그려진 뒤 측정해야 하므로 한 번만 수행
    break;
  }
  return true;
}
