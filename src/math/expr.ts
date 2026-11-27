import { create, all, type MathNode } from 'mathjs';

const math = create(all, { predictable: true });
math.import(
  {
    ln: (x: number) => Math.log(x),
  },
  { override: true },
);

/**
 * 고등학교 표기에 맞춰 식을 mathjs 문법으로 바꾼다.
 *  - "y=", "f(x)=" 접두어 제거
 *  - log x → 상용로그(log10), ln x → 자연로그, log_2 x → 밑이 2인 로그
 *  - |x| → abs(x), π → pi
 */
/** LaTeX 식 → mathjs 식. \frac{1}{2}x^{2}, \sqrt[3]{x}, \log_{2}(x), \left| x \right|, e^{-x} … */
export function latexToExpr(src: string): string {
  const s = src;
  let i = 0;
  const skip = () => {
    while (s[i] === ' ') i++;
  };
  const group = (): string => {
    skip();
    if (s[i] === '{') {
      i++;
      return '(' + seq('}') + ')';
    }
    if (s[i] === '\\') return '(' + command() + ')';
    return s[i++] ?? '';
  };
  const seq = (close?: string): string => {
    let out = '';
    while (i < s.length) {
      const c = s[i];
      if (close && c === close) {
        i++;
        return out;
      }
      if (c === '\\') {
        out += command();
        continue;
      }
      if (c === '{') {
        i++;
        out += '(' + seq('}') + ')';
        continue;
      }
      if (c === '^') {
        i++;
        out += '^' + group();
        continue;
      }
      out += c;
      i++;
    }
    return out;
  };
  const delim = (): string => {
    skip();
    if (s[i] === '.') {
      i++;
      return '';
    }
    if (s[i] === '\\') {
      i++;
      let n = '';
      while (/[a-zA-Z]/.test(s[i] ?? '')) n += s[i++];
      if (!n) n = s[i++] ?? '';
      if (n === '{' || n === 'lbrace') return '(';
      if (n === '}' || n === 'rbrace') return ')';
      if (n === 'langle') return '(';
      if (n === 'rangle') return ')';
      return '|';
    }
    const c = s[i++] ?? '';
    return c === '[' ? '(' : c === ']' ? ')' : c;
  };
  const command = (): string => {
    i++;
    let name = '';
    while (/[a-zA-Z]/.test(s[i] ?? '')) name += s[i++];
    if (!name) name = s[i++] ?? '';
    switch (name) {
      case 'frac':
      case 'dfrac':
      case 'tfrac':
      case 'cfrac': {
        const a = group();
        const b = group();
        return `(${a}/${b})`;
      }
      case 'sqrt': {
        skip();
        if (s[i] === '[') {
          i++;
          const n = seq(']');
          return `nthRoot(${group()},(${n}))`;
        }
        return `sqrt(${group()})`;
      }
      case 'left':
      case 'right':
      case 'bigl':
      case 'bigr':
      case 'Bigl':
      case 'Bigr':
      case 'big':
      case 'Big':
        return delim();
      case 'cdot':
      case 'times':
        return '*';
      case 'div':
        return '/';
      case 'log': {
        skip();
        if (s[i] === '_') {
          i++;
          const b = group();
          return ` (1/ln(${b}))*ln `;
        }
        return ' log10 ';
      }
      case 'mathrm':
      case 'operatorname':
      case 'text':
      case 'mathit':
        return group().replace(/^\((.*)\)$/, '$1');
      case 'infty':
        return 'Infinity';
      case ',':
      case ';':
      case ':':
      case '!':
      case ' ':
      case 'quad':
      case 'qquad':
      case 'displaystyle':
        return ' ';
      case '{':
        return '(';
      case '}':
        return ')';
      case 'lvert':
      case 'rvert':
      case 'vert':
      case '|':
        return '|';
      default:
        return ' ' + name + ' ';
    }
  };
  return seq();
}

export function preprocess(src: string): string {
  let s = src.trim();
  s = s.replace(/^\s*[a-zA-Z]\s*(\(\s*[a-z]\s*\))?\s*=/, '');
  if (s.includes('\\') || s.includes('{')) s = latexToExpr(s);
  s = s
    .replace(/[−–]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/·/g, '*')
    .replace(/π/g, 'pi')
    .replace(/θ/g, 'theta');
  // |...| → abs(...)
  for (let k = 0; k < 10 && /\|[^|]*\|/.test(s); k++) s = s.replace(/\|([^|]*)\|/, 'abs($1)');
  // log_a(x), log_{a}(x), log_a x
  s = s.replace(/log_\{([^}]*)\}\s*\(/g, '(1/ln($1))*ln(');
  s = s.replace(/log_([0-9.]+|[a-z])\s*\(/g, '(1/ln($1))*ln(');
  s = s.replace(/log_\{([^}]*)\}\s*([0-9.]*[a-z]?)/g, '(1/ln($1))*ln($2)');
  s = s.replace(/log_([0-9.]+|[a-z])\s+([0-9.]*[a-z]?)/g, '(1/ln($1))*ln($2)');
  // log → log10 (고교 교과서의 상용로그)
  s = s.replace(/\blog\b/g, 'log10');
  // sin x → sin(x)
  s = s.replace(/\b(sin|cos|tan|ln|log10|sqrt|exp|abs)\s+((?:[0-9.]+[a-z]?|[a-z])(?:\^[0-9.]+)?)(?![a-z(])/g, '$1($2)');
  return s;
}

export interface Compiled {
  fn: ((v: number) => number) | null;
  err: string | null;
}

const cache = new Map<string, Compiled>();

function toNum(out: unknown): number {
  if (typeof out === 'number') return out;
  if (out && typeof (out as { toNumber?: () => number }).toNumber === 'function') {
    return (out as { toNumber: () => number }).toNumber();
  }
  return NaN;
}

/** 한 변수 함수로 컴파일. 실패하면 fn=null, err=메시지 */
export function compileFn(src: string, v = 'x'): Compiled {
  const key = v + '\u0000' + src;
  const hit = cache.get(key);
  if (hit) return hit;
  let result: Compiled;
  try {
    if (!src.trim()) throw new Error('식이 비어 있습니다');
    const node: MathNode = math.parse(preprocess(src));
    const unknown = new Set<string>();
    node.traverse((n: MathNode, _path: string, parent: MathNode | null) => {
      if ((n as { isSymbolNode?: boolean }).isSymbolNode) {
        const name = (n as unknown as { name: string }).name;
        const isFnName =
          parent && (parent as { isFunctionNode?: boolean }).isFunctionNode && (parent as unknown as { fn: MathNode }).fn === n;
        if (name !== v && !isFnName && !(name in math)) unknown.add(name);
        if (isFnName && !(name in math)) unknown.add(name + '()');
      }
    });
    if (unknown.size) throw new Error('알 수 없는 기호: ' + [...unknown].join(', '));
    const code = node.compile();
    const scope: Record<string, number> = {};
    const fn = (val: number) => {
      scope[v] = val;
      try {
        return toNum(code.evaluate(scope));
      } catch {
        return NaN;
      }
    };
    result = { fn, err: null };
  } catch (e) {
    result = { fn: null, err: (e as Error).message };
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, result);
  return result;
}

const scopeCache = new Map<string, { evaluate: (scope: Record<string, unknown>) => unknown } | null>();

/** 변수·함수가 들어 있는 scope 로 식 계산 (동적 라벨용). 실패 시 NaN */
export function evalWithScope(src: string, scope: Record<string, unknown>): number {
  let code = scopeCache.get(src);
  if (code === undefined) {
    try {
      code = math.compile(preprocess(src));
    } catch {
      code = null;
    }
    if (scopeCache.size > 1000) scopeCache.clear();
    scopeCache.set(src, code);
  }
  if (!code) return NaN;
  try {
    return toNum(code.evaluate({ ...scope }));
  } catch {
    return NaN;
  }
}

/** 상수식 계산 ("sqrt(3)/2", "pi/3" 등). 실패 시 null */
export function evalNum(src: string): number | null {
  const s = src.trim();
  if (!s) return null;
  const n = Number(s);
  if (Number.isFinite(n)) return n;
  const c = compileFn(s, '__none__');
  if (!c.fn) return null;
  const v = c.fn(0);
  return Number.isFinite(v) ? v : null;
}
