/**
 * LaTeX 수식 조판기 (SVG 출력용).
 *
 *  - 라벨 전체가 수식 모드. `$...$` 가 있으면 LaTeX 문서처럼 $ 밖은 일반 글자, 안은 수식.
 *  - 수식 모드: 소문자·그리스 소문자는 이탤릭, 숫자는 정체, 공백은 무시(한글 옆 공백은 유지).
 *  - upright=true (평가원 관례): 대문자(점 이름 A, B, P …)를 정체로. false 면 LaTeX 그대로 이탤릭.
 *  - 지원: ^ _ ' \frac \dfrac \binom \sqrt[n]{} \left \right \big… \overline \underline \vec \hat
 *    \bar \dot \ddot \tilde \overrightarrow \overset \underset \stackrel \boxed \phantom
 *    \text \mathrm \mathit \mathbf \mathbb \operatorname \lim \sum \int (\limits)
 *    \begin{cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|array|aligned} … \\ &
 *    그리스 문자, 관계·화살표·논리 기호, 간격(\, \: \; \! \quad \qquad), 여러 줄(\\)
 *  - 한글 수식 편집기의 {a} over {b} 도 허용.
 */

export interface TNode {
  t: 'text';
  x: number;
  y: number;
  s: string;
  size: number;
  it: boolean;
  b?: boolean;
}
export interface LNode {
  t: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
}
export interface PNode {
  t: 'path';
  x: number;
  y: number;
  d: string;
  /** 선 굵기, 0이면 채우기 */
  w: number;
}
export type MNode = TNode | LNode | PNode;
export interface MBox {
  w: number;
  asc: number;
  desc: number;
  nodes: MNode[];
}

type Cls = 'ord' | 'bin' | 'rel' | 'open' | 'close' | 'punct' | 'op' | 'inner' | 'space';
type Font = 'auto' | 'rm' | 'it' | 'bf' | 'bfit';

interface Atom {
  k:
    | 'ch'
    | 'group'
    | 'frac'
    | 'sqrt'
    | 'accent'
    | 'space'
    | 'lr'
    | 'op'
    | 'array'
    | 'over'
    | 'box'
    | 'phantom'
    | 'amp'
    | 'nl';
  cls: Cls;
  s?: string;
  it?: boolean;
  b?: boolean;
  a?: Atom[];
  d?: Atom[];
  idx?: Atom[];
  acc?: string;
  w?: number;
  l?: string;
  r?: string;
  /** \big 등 고정 크기 구분자 (em) */
  fixed?: number;
  limits?: boolean;
  bigop?: boolean;
  rows?: Atom[][][];
  align?: string;
  noBar?: boolean;
  under?: boolean;
  sub?: Atom[];
  sup?: Atom[];
}

// ---------------------------------------------------------------- 기호표
const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο',
  pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
};
const GREEK_UP: Record<string, string> = {
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ',
  Psi: 'Ψ', Omega: 'Ω',
};

const SYM: Record<string, [string, Cls]> = {
  // 이항 연산
  cdot: ['·', 'bin'], times: ['×', 'bin'], div: ['÷', 'bin'], pm: ['±', 'bin'], mp: ['∓', 'bin'],
  ast: ['∗', 'bin'], star: ['⋆', 'bin'], circ: ['∘', 'bin'], bullet: ['•', 'bin'], cup: ['∪', 'bin'],
  cap: ['∩', 'bin'], setminus: ['∖', 'bin'], oplus: ['⊕', 'bin'], otimes: ['⊗', 'bin'], wedge: ['∧', 'bin'],
  vee: ['∨', 'bin'], land: ['∧', 'bin'], lor: ['∨', 'bin'], cdotp: ['·', 'punct'],
  // 관계
  le: ['≤', 'rel'], leq: ['≤', 'rel'], leqq: ['≦', 'rel'], leqslant: ['⩽', 'rel'], ge: ['≥', 'rel'],
  geq: ['≥', 'rel'], geqq: ['≧', 'rel'], geqslant: ['⩾', 'rel'], ne: ['≠', 'rel'], neq: ['≠', 'rel'],
  approx: ['≈', 'rel'], sim: ['∼', 'rel'], simeq: ['≃', 'rel'], cong: ['≅', 'rel'], equiv: ['≡', 'rel'],
  propto: ['∝', 'rel'], ll: ['≪', 'rel'], gg: ['≫', 'rel'], in: ['∈', 'rel'], notin: ['∉', 'rel'],
  ni: ['∋', 'rel'], subset: ['⊂', 'rel'], subseteq: ['⊆', 'rel'], supset: ['⊃', 'rel'],
  supseteq: ['⊇', 'rel'], perp: ['⊥', 'rel'], parallel: ['∥', 'rel'], mid: ['|', 'rel'],
  to: ['→', 'rel'], rightarrow: ['→', 'rel'], leftarrow: ['←', 'rel'], gets: ['←', 'rel'],
  leftrightarrow: ['↔', 'rel'], Rightarrow: ['⇒', 'rel'], Leftarrow: ['⇐', 'rel'],
  Leftrightarrow: ['⇔', 'rel'], implies: ['⟹', 'rel'], impliedby: ['⟸', 'rel'], iff: ['⟺', 'rel'],
  longrightarrow: ['⟶', 'rel'], longleftarrow: ['⟵', 'rel'], Longrightarrow: ['⟹', 'rel'],
  mapsto: ['↦', 'rel'], uparrow: ['↑', 'rel'], downarrow: ['↓', 'rel'], nearrow: ['↗', 'rel'],
  searrow: ['↘', 'rel'], colon: [':', 'punct'], coloneqq: ['≔', 'rel'],
  // 일반 기호
  infty: ['∞', 'ord'], partial: ['∂', 'ord'], nabla: ['∇', 'ord'], angle: ['∠', 'ord'],
  measuredangle: ['∡', 'ord'], triangle: ['△', 'ord'], square: ['□', 'ord'], degree: ['°', 'ord'],
  prime: ['′', 'ord'], emptyset: ['∅', 'ord'], varnothing: ['∅', 'ord'], forall: ['∀', 'ord'],
  exists: ['∃', 'ord'], neg: ['¬', 'ord'], lnot: ['¬', 'ord'], therefore: ['∴', 'rel'],
  because: ['∵', 'rel'], cdots: ['⋯', 'inner'], ldots: ['…', 'inner'], dots: ['…', 'inner'],
  vdots: ['⋮', 'ord'], ddots: ['⋱', 'ord'], ell: ['ℓ', 'ord'], hbar: ['ℏ', 'ord'], Re: ['ℜ', 'ord'],
  Im: ['ℑ', 'ord'], aleph: ['ℵ', 'ord'], backslash: ['\\', 'ord'], vert: ['|', 'ord'],
  Vert: ['‖', 'ord'], '|': ['‖', 'ord'], lvert: ['|', 'open'], rvert: ['|', 'close'],
  lVert: ['‖', 'open'], rVert: ['‖', 'close'], langle: ['⟨', 'open'], rangle: ['⟩', 'close'],
  lfloor: ['⌊', 'open'], rfloor: ['⌋', 'close'], lceil: ['⌈', 'open'], rceil: ['⌉', 'close'],
  lbrace: ['{', 'open'], rbrace: ['}', 'close'], '{': ['{', 'open'], '}': ['}', 'close'],
  lbrack: ['[', 'open'], rbrack: [']', 'close'], '_': ['_', 'ord'], '%': ['%', 'ord'], '$': ['$', 'ord'],
  '#': ['#', 'ord'], '&': ['&', 'ord'], clubsuit: ['♣', 'ord'], heartsuit: ['♡', 'ord'],
};

const BIGOPS: Record<string, [string, boolean]> = {
  sum: ['∑', false], prod: ['∏', false], coprod: ['∐', false], int: ['∫', false], iint: ['∬', false],
  iiint: ['∭', false], oint: ['∮', false], bigcup: ['⋃', false], bigcap: ['⋂', false],
};
const NAMEDOPS: Record<string, boolean> = {
  lim: true, limsup: true, liminf: true, max: true, min: true, sup: true, inf: true, det: true, gcd: true,
  Pr: true, sin: false, cos: false, tan: false, sec: false, csc: false, cot: false, arcsin: false,
  arccos: false, arctan: false, sinh: false, cosh: false, tanh: false, log: false, ln: false, lg: false,
  exp: false, deg: false, dim: false, ker: false, arg: false,
};
const OPNAME_TEXT: Record<string, string> = { limsup: 'lim sup', liminf: 'lim inf' };

const BB: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', H: 'ℍ' };
const NOT: Record<string, string> = { '=': '≠', '\\in': '∉', '<': '≮', '>': '≯', '\\subset': '⊄', '\\equiv': '≢', '\\le': '≰', '\\ge': '≱' };

const ACCENTS = new Set([
  'hat', 'widehat', 'check', 'tilde', 'widetilde', 'bar', 'overline', 'underline', 'vec', 'overrightarrow',
  'overleftarrow', 'overleftrightarrow', 'dot', 'ddot', 'acute', 'grave', 'breve',
]);

const BIG: Record<string, number> = {
  big: 1.2, bigl: 1.2, bigr: 1.2, bigm: 1.2, Big: 1.8, Bigl: 1.8, Bigr: 1.8, Bigm: 1.8, bigg: 2.4, biggl: 2.4,
  biggr: 2.4, Bigg: 3, Biggl: 3, Biggr: 3,
};

const isHangul = (c: string | undefined) => !!c && /[ᄀ-ᇿ㄰-㆏가-힯]/.test(c);

// ---------------------------------------------------------------- 파서
interface PState {
  font: Font;
  text: boolean;
}

class Parser {
  i = 0;
  constructor(private s: string, private upright: boolean) {}

  private charAtom(c: string, st: PState): Atom {
    const rm = (cls: Cls, s = c): Atom => ({ k: 'ch', cls, s, it: false, b: st.font === 'bf' || st.font === 'bfit' });
    if (st.text) {
      return { k: 'ch', cls: 'ord', s: c, it: st.font === 'it' || st.font === 'bfit', b: st.font === 'bf' || st.font === 'bfit' };
    }
    switch (c) {
      case '-':
      case '−':
        return rm('bin', '−');
      case '+':
      case '±':
      case '×':
      case '÷':
      case '·':
        return rm('bin');
      case '*':
        return rm('bin', '∗');
      case '=':
      case '<':
      case '>':
      case '≤':
      case '≥':
      case '≠':
      case '→':
      case ':':
        return rm('rel');
      case '(':
      case '[':
        return rm('open');
      case ')':
      case ']':
        return rm('close');
      case ',':
      case ';':
        return rm('punct');
      case '|':
        return rm('ord');
    }
    const latin = /[a-zA-Z]/.test(c);
    if (latin) {
      const lower = c >= 'a' && c <= 'z';
      let it: boolean;
      if (st.font === 'it' || st.font === 'bfit') it = true;
      else if (st.font === 'rm' || st.font === 'bf') it = false;
      else it = lower || !this.upright;
      return { k: 'ch', cls: 'ord', s: c, it, b: st.font === 'bf' || st.font === 'bfit' };
    }
    return rm('ord');
  }

  parseAll(text: boolean): Atom[] {
    return this.list({ font: 'auto', text }, null);
  }

  /** close: '}' 그룹 끝, ']' 선택 인자 끝, 'right' \right 까지, 'end' \end 까지 */
  list(st: PState, close: string | null): Atom[] {
    const out: Atom[] = [];
    const s = this.s;
    const state = { ...st };
    while (this.i < s.length) {
      const c = s[this.i];
      if (c === '}') {
        if (close === '}') {
          this.i++;
          return out;
        }
        this.i++;
        continue;
      }
      if (c === ']' && close === ']') {
        this.i++;
        return out;
      }
      if (c === '\\') {
        const m = /^\\([a-zA-Z]+)/.exec(s.slice(this.i));
        if (m && (m[1] === 'right' || m[1] === 'middle') && close === 'right') return out;
        if (m && m[1] === 'end' && close === 'end') return out;
        // 글꼴 전환 명령 (\rm, \bf, \it …) — 인자 없이 쓰면 그룹 끝까지
        if (m && ['rm', 'bf', 'it', 'mit'].includes(m[1]) && s[this.i + m[0].length] !== '{') {
          this.i += m[0].length;
          state.font = m[1] === 'rm' ? 'rm' : m[1] === 'bf' ? 'bf' : 'it';
          continue;
        }
      }
      if (!state.text && (c === '_' || c === '^')) {
        this.i++;
        const arg = this.arg(state);
        let last = out[out.length - 1];
        if (!last || last.k === 'space' || last.k === 'amp' || last.k === 'nl' || (c === '_' ? last.sub : last.sup)) {
          last = { k: 'group', cls: 'ord', a: [] };
          out.push(last);
        }
        if (c === '_') last.sub = arg;
        else last.sup = arg;
        continue;
      }
      if (!state.text && c === "'") {
        let n = 0;
        while (s[this.i] === "'") {
          n++;
          this.i++;
        }
        let last = out[out.length - 1];
        if (!last || last.k === 'space') {
          last = { k: 'group', cls: 'ord', a: [] };
          out.push(last);
        }
        const primes: Atom[] = Array.from({ length: n }, () => ({ k: 'ch', cls: 'ord', s: '′', it: false }) as Atom);
        last.sup = [...primes, ...(last.sup ?? [])];
        continue;
      }
      if (c === '&') {
        this.i++;
        out.push({ k: 'amp', cls: 'space' });
        continue;
      }
      const a = this.atom(state);
      // \limits / \nolimits
      if (a.length === 1 && a[0].k === 'space' && a[0].w === -999) {
        const last = out[out.length - 1];
        if (last && last.k === 'op') last.limits = a[0].s === 'limits';
        continue;
      }
      out.push(...a);
    }
    return out;
  }

  arg(st: PState): Atom[] {
    while (this.s[this.i] === ' ') this.i++;
    if (this.i >= this.s.length) return [];
    if (this.s[this.i] === '{') {
      this.i++;
      return this.list(st, '}');
    }
    return this.atom(st);
  }

  /** 중괄호 안의 원문 문자열 (색 이름, 환경 이름 등) */
  rawArg(): string {
    while (this.s[this.i] === ' ') this.i++;
    if (this.s[this.i] !== '{') return '';
    let depth = 0;
    const start = this.i + 1;
    for (; this.i < this.s.length; this.i++) {
      if (this.s[this.i] === '{') depth++;
      else if (this.s[this.i] === '}') {
        depth--;
        if (depth === 0) {
          this.i++;
          return this.s.slice(start, this.i - 1);
        }
      }
    }
    return this.s.slice(start);
  }

  optArg(st: PState): Atom[] | null {
    while (this.s[this.i] === ' ') this.i++;
    if (this.s[this.i] !== '[') return null;
    this.i++;
    return this.list(st, ']');
  }

  /** 구분자 하나 읽기: ( ) [ ] | . \{ \} \langle … */
  delim(): string {
    while (this.s[this.i] === ' ') this.i++;
    const s = this.s;
    if (s[this.i] === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(this.i));
      if (!m) return '.';
      this.i += m[0].length;
      const n = m[1];
      const map: Record<string, string> = {
        '{': '{', '}': '}', lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', vert: '|', Vert: '‖', '|': '‖',
        lvert: '|', rvert: '|', lVert: '‖', rVert: '‖', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
        lbrack: '[', rbrack: ']', uparrow: '↑', downarrow: '↓',
      };
      return map[n] ?? '.';
    }
    const c = s[this.i++] ?? '.';
    if (c === '<') return '⟨';
    if (c === '>') return '⟩';
    return c;
  }

  atom(st: PState): Atom[] {
    const s = this.s;
    const c = s[this.i];
    if (c === '{') {
      this.i++;
      return [{ k: 'group', cls: 'ord', a: this.list(st, '}') }];
    }
    if (c === '\\') {
      this.i++;
      let name = '';
      while (this.i < s.length && /[a-zA-Z]/.test(s[this.i])) name += s[this.i++];
      if (!name && this.i < s.length) name = s[this.i++];
      return this.cmd(name, st);
    }
    if (c === ' ' || c === '\n' || c === '\t') {
      this.i++;
      if (st.text) return [{ k: 'space', cls: 'ord', w: 0.27 }];
      // 수식 모드에서는 공백 무시 — 단, 한글 옆 공백은 유지
      let j = this.i;
      while (s[j] === ' ') j++;
      if (isHangul(s[this.i - 2]) || isHangul(s[j])) return [{ k: 'space', cls: 'ord', w: 0.27 }];
      return [];
    }
    const ch = String.fromCodePoint(s.codePointAt(this.i)!);
    this.i += ch.length;
    return [this.charAtom(ch, st)];
  }

  private sym(s: string, cls: Cls, st: PState, it = false): Atom {
    return { k: 'ch', cls, s, it, b: st.font === 'bf' || st.font === 'bfit' };
  }

  cmd(name: string, st: PState): Atom[] {
    const font = (f: Font, text = st.text): Atom[] => [{ k: 'group', cls: 'ord', a: this.arg({ font: f, text }) }];
    switch (name) {
      case 'frac':
      case 'dfrac':
      case 'tfrac':
      case 'cfrac': {
        const n = this.arg(st);
        const d = this.arg(st);
        return [{ k: 'frac', cls: 'inner', a: n, d }];
      }
      case 'binom':
      case 'dbinom':
      case 'tbinom': {
        const n = this.arg(st);
        const d = this.arg(st);
        return [{ k: 'lr', cls: 'inner', l: '(', r: ')', a: [{ k: 'frac', cls: 'ord', a: n, d, noBar: true }] }];
      }
      case 'sqrt': {
        const idx = this.optArg(st);
        return [{ k: 'sqrt', cls: 'ord', a: this.arg(st), idx: idx ?? undefined }];
      }
      case 'overset':
      case 'stackrel':
      case 'underset': {
        const top = this.arg(st);
        const base = this.arg(st);
        return [{ k: 'over', cls: name === 'stackrel' ? 'rel' : 'ord', a: base, d: top, under: name === 'underset' }];
      }
      case 'boxed':
      case 'fbox':
        return [{ k: 'box', cls: 'ord', a: this.arg(name === 'fbox' ? { font: 'rm', text: true } : st) }];
      case 'phantom':
      case 'hphantom':
      case 'vphantom':
        return [{ k: 'phantom', cls: 'ord', a: this.arg(st), acc: name }];
      case 'text':
      case 'textrm':
      case 'textnormal':
      case 'mbox':
      case 'hbox':
        return font('rm', true);
      case 'textit':
      case 'emph':
        return font('it', true);
      case 'textbf':
        return font('bf', true);
      case 'mathrm':
      case 'mathsf':
      case 'mathtt':
      case 'textsf':
      case 'texttt':
      case 'rm':
        return font('rm');
      case 'mathit':
      case 'mathcal':
      case 'mathscr':
      case 'it':
        return font('it');
      case 'mathbf':
      case 'bf':
        return font('bf');
      case 'boldsymbol':
      case 'bm':
        return font('bfit');
      case 'mathbb': {
        const raw = this.rawArg();
        return [...raw].map((ch) => this.sym(BB[ch] ?? ch, 'ord', st));
      }
      case 'operatorname': {
        const raw = this.rawArg().replace(/\\/g, '');
        return [{ k: 'op', cls: 'op', s: raw, limits: false }];
      }
      case 'color':
        this.rawArg();
        return [];
      case 'textcolor':
        this.rawArg();
        return [{ k: 'group', cls: 'ord', a: this.arg(st) }];
      case 'hspace':
      case 'hspace*': {
        const raw = this.rawArg();
        const m = /(-?[\d.]+)\s*(em|ex|pt|mm|px)?/.exec(raw);
        const v = m ? parseFloat(m[1]) : 0;
        const unit = m?.[2] ?? 'em';
        const em = unit === 'em' ? v : unit === 'ex' ? v * 0.45 : unit === 'mm' ? v * 0.24 : v * 0.1;
        return [{ k: 'space', cls: 'ord', w: em }];
      }
      case 'left': {
        const l = this.delim();
        const inner = this.list(st, 'right');
        let r = '.';
        const m = /^\\(right|middle)/.exec(this.s.slice(this.i));
        if (m) {
          this.i += m[0].length;
          r = this.delim();
        }
        return [{ k: 'lr', cls: 'inner', l, r, a: inner }];
      }
      case 'right':
      case 'middle':
        this.delim();
        return [];
      case 'begin': {
        const env = this.rawArg().replace('*', '');
        if (env === 'array') this.rawArg();
        const body = this.list(st, 'end');
        if (/^\\end/.test(this.s.slice(this.i))) {
          this.i += 4;
          this.rawArg();
        }
        return [this.env(env, body)];
      }
      case 'end':
        this.rawArg();
        return [];
      case '\\':
      case 'newline':
      case 'cr':
        this.optArg(st);
        return [{ k: 'nl', cls: 'space' }];
      case 'not': {
        while (this.s[this.i] === ' ') this.i++;
        for (const [k, v] of Object.entries(NOT))
          if (this.s.startsWith(k, this.i) && !/[a-zA-Z]/.test(this.s[this.i + k.length] ?? '')) {
            this.i += k.length;
            return [this.sym(v, 'rel', st)];
          }
        return [];
      }
      case 'limits':
      case 'nolimits':
        return [{ k: 'space', cls: 'space', w: -999, s: name }];
      case ',':
      case 'thinspace':
        return [{ k: 'space', cls: 'ord', w: 0.17 }];
      case ':':
      case '>':
      case 'medspace':
        return [{ k: 'space', cls: 'ord', w: 0.22 }];
      case ';':
      case 'thickspace':
        return [{ k: 'space', cls: 'ord', w: 0.28 }];
      case '!':
      case 'negthinspace':
        return [{ k: 'space', cls: 'ord', w: -0.17 }];
      case ' ':
      case 'space':
      case 'enspace':
        return [{ k: 'space', cls: 'ord', w: name === 'enspace' ? 0.5 : 0.27 }];
      case 'quad':
        return [{ k: 'space', cls: 'ord', w: 1 }];
      case 'qquad':
        return [{ k: 'space', cls: 'ord', w: 2 }];
      case 'displaystyle':
      case 'textstyle':
      case 'scriptstyle':
      case 'nonumber':
      case 'notag':
      case 'label':
        if (name === 'label') this.rawArg();
        return [];
    }
    if (ACCENTS.has(name)) return [{ k: 'accent', cls: 'ord', acc: name, a: this.arg(st) }];
    if (BIG[name]) {
      const d = this.delim();
      const cls: Cls = name.endsWith('l') ? 'open' : name.endsWith('r') ? 'close' : 'ord';
      return [{ k: 'lr', cls, l: d, r: '', a: [], fixed: BIG[name] }];
    }
    if (GREEK[name]) return [this.sym(GREEK[name], 'ord', st, st.font === 'rm' || st.font === 'bf' ? false : !st.text)];
    if (GREEK_UP[name]) return [this.sym(GREEK_UP[name], 'ord', st, st.font === 'it' || st.font === 'bfit')];
    if (SYM[name]) return [this.sym(SYM[name][0], SYM[name][1], st)];
    if (BIGOPS[name]) return [{ k: 'op', cls: 'op', s: BIGOPS[name][0], limits: BIGOPS[name][1], bigop: true }];
    if (name in NAMEDOPS) return [{ k: 'op', cls: 'op', s: OPNAME_TEXT[name] ?? name, limits: NAMEDOPS[name] }];
    return [this.sym('\\' + name, 'ord', st)];
  }

  env(env: string, body: Atom[]): Atom {
    // 행/열 분리
    const rows: Atom[][][] = [[[]]];
    for (const a of body) {
      if (a.k === 'nl') rows.push([[]]);
      else if (a.k === 'amp') rows[rows.length - 1].push([]);
      else {
        const row = rows[rows.length - 1];
        row[row.length - 1].push(a);
      }
    }
    while (rows.length > 1 && rows[rows.length - 1].every((c) => c.length === 0)) rows.pop();
    const arr = (align: string): Atom => ({ k: 'array', cls: 'ord', rows, align });
    const wrap = (l: string, r: string, align = 'c'): Atom => ({ k: 'lr', cls: 'inner', l, r, a: [arr(align)] });
    switch (env) {
      case 'cases':
        return wrap('{', '.', 'l');
      case 'rcases':
        return wrap('.', '}', 'l');
      case 'pmatrix':
        return wrap('(', ')');
      case 'bmatrix':
        return wrap('[', ']');
      case 'Bmatrix':
        return wrap('{', '}');
      case 'vmatrix':
        return wrap('|', '|');
      case 'Vmatrix':
        return wrap('‖', '‖');
      case 'aligned':
      case 'align':
      case 'split':
      case 'alignedat':
        return arr('rl');
      case 'gathered':
      case 'gather':
        return arr('c');
      default:
        return arr('c');
    }
  }
}

// ---------------------------------------------------------------- 측정
let ctx: CanvasRenderingContext2D | null = null;
const mcache = new Map<string, number>();
export function measure(s: string, it: boolean, size: number, fam: string, bold = false): number {
  const key = (it ? 'i' : 'r') + (bold ? 'b' : '') + fam + '\u0000' + s;
  let w = mcache.get(key);
  if (w === undefined) {
    if (!ctx) ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${it ? 'italic ' : ''}${bold ? 'bold ' : ''}100px ${fam}`;
    w = ctx.measureText(s).width / 100;
    mcache.set(key, w);
  }
  return w * size;
}

const ASC = 0.7;
const DESC = 0.2;
const AXIS = 0.25;
const r2 = (v: number) => Math.round(v * 100) / 100;

function shift(nodes: MNode[], dx: number, dy: number): MNode[] {
  return nodes.map((n) => {
    if (n.t === 'text' || n.t === 'path') return { ...n, x: n.x + dx, y: n.y + dy };
    return { ...n, x1: n.x1 + dx, x2: n.x2 + dx, y1: n.y1 + dy, y2: n.y2 + dy };
  });
}

function gap(a: Cls, b: Cls): number {
  if (a === 'rel' || b === 'rel') return a === 'open' || b === 'close' || (a === 'rel' && b === 'rel') ? 0 : 0.24;
  if (a === 'bin' || b === 'bin') return 0.18;
  if (a === 'punct') return 0.15;
  if (a === 'op' && (b === 'ord' || b === 'inner')) return 0.14;
  if ((a === 'ord' && b === 'op') || (a === 'close' && b === 'op')) return 0.14;
  if ((a === 'inner' && b !== 'close' && b !== 'punct') || (b === 'inner' && a !== 'open')) return 0.08;
  return 0;
}

const isRunAtom = (a: Atom) => a.k === 'ch' && a.cls === 'ord' && !a.sub && !a.sup;

function mergeRuns(atoms: Atom[]): Atom[] {
  const out: Atom[] = [];
  for (const a of atoms) {
    const last = out[out.length - 1];
    if (last && isRunAtom(last) && isRunAtom(a) && last.it === a.it && last.b === a.b && !last.s!.startsWith('\\'))
      out[out.length - 1] = { ...last, s: last.s! + a.s! };
    else out.push(a);
  }
  return out;
}

const SHORT = /^[acemnorsuvwxzıȷαγεικνοπρστυχω]$/;

class Layout {
  constructor(private fam: string) {}

  list(atomsIn: Atom[], size: number): MBox {
    const atoms = mergeRuns(atomsIn.filter((a) => a.k !== 'amp' && a.k !== 'nl'));
    const eff: Cls[] = [];
    for (let j = 0; j < atoms.length; j++) {
      let c = atoms[j].cls;
      if (c === 'bin') {
        let p: Cls | undefined;
        for (let q = j - 1; q >= 0; q--) if (atoms[q].k !== 'space') { p = eff[q]; break; }
        let nx: Cls | undefined;
        for (let q = j + 1; q < atoms.length; q++) if (atoms[q].k !== 'space') { nx = atoms[q].cls; break; }
        if (!p || p === 'bin' || p === 'rel' || p === 'open' || p === 'punct' || p === 'op' || !nx || nx === 'close' || nx === 'rel' || nx === 'punct')
          c = 'ord';
      }
      eff.push(c);
    }
    let x = 0;
    let asc = ASC * size;
    let desc = DESC * size;
    const nodes: MNode[] = [];
    let prev: Cls | null = null;
    let prevIt = false;
    for (let j = 0; j < atoms.length; j++) {
      const a = atoms[j];
      const cls = eff[j];
      if (a.k === 'space') {
        x += a.w! * size;
        prevIt = false;
        continue;
      }
      if (prev !== null) x += gap(prev, cls) * size;
      if (prevIt && !(a.k === 'ch' && a.it) && cls !== 'punct') x += 0.05 * size;
      const b = this.atom(a, size);
      nodes.push(...shift(b.nodes, x, 0));
      x += b.w;
      asc = Math.max(asc, b.asc);
      desc = Math.max(desc, b.desc);
      prev = cls;
      prevIt = a.k === 'ch' && !!a.it && !a.sub && !a.sup;
    }
    return { w: x, asc, desc, nodes };
  }

  private text(s: string, size: number, it: boolean, b = false): MBox {
    return { w: measure(s, it, size, this.fam, b), asc: ASC * size, desc: DESC * size, nodes: [{ t: 'text', x: 0, y: 0, s, size, it, b }] };
  }

  private atom(a: Atom, size: number): MBox {
    let base: MBox;
    let limitsOp = false;
    switch (a.k) {
      case 'ch':
        base = this.text(a.s!, size, !!a.it, a.b);
        break;
      case 'op': {
        if (a.bigop) {
          const bs = size * (a.s === '∫' || a.s === '∬' || a.s === '∮' ? 1.45 : 1.3);
          const bx = this.text(a.s!, bs, false);
          // 수학 축에 맞춰 수직 중앙 정렬
          const dy = -(AXIS * size) + 0.27 * bs;
          base = { w: bx.w + 0.04 * size, asc: 0.75 * bs - dy + 0.05 * size, desc: 0.25 * bs + dy, nodes: shift(bx.nodes, 0.02 * size, dy) };
        } else base = this.text(a.s!, size, false);
        limitsOp = !!a.limits;
        break;
      }
      case 'group':
        base = this.list(a.a!, size);
        break;
      case 'space':
        base = { w: a.w! * size, asc: 0, desc: 0, nodes: [] };
        break;
      case 'frac':
        base = this.frac(a, size);
        break;
      case 'sqrt':
        base = this.sqrt(a, size);
        break;
      case 'accent':
        base = this.accent(a, size);
        break;
      case 'lr':
        base = this.lr(a, size);
        break;
      case 'array':
        base = this.array(a, size);
        break;
      case 'over': {
        const b = this.list(a.a!, size);
        const t = this.list(a.d!, Math.max(size * 0.7, 5));
        const w = Math.max(b.w, t.w);
        const g = 0.12 * size;
        const nodes = [...shift(b.nodes, (w - b.w) / 2, 0)];
        if (a.under) {
          const y = b.desc + g + t.asc * 0.85;
          nodes.push(...shift(t.nodes, (w - t.w) / 2, y));
          base = { w, asc: b.asc, desc: y + t.desc, nodes };
        } else {
          const y = -(b.asc + g + t.desc);
          nodes.push(...shift(t.nodes, (w - t.w) / 2, y));
          base = { w, asc: -y + t.asc * 0.85, desc: b.desc, nodes };
        }
        break;
      }
      case 'box': {
        const b = this.list(a.a!, size);
        const p = 0.18 * size;
        const th = Math.max(0.05 * size, 0.55);
        const top = -(b.asc + p);
        const bot = b.desc + p;
        base = {
          w: b.w + 2 * p,
          asc: -top + th,
          desc: bot + th,
          nodes: [
            ...shift(b.nodes, p, 0),
            { t: 'path', x: 0, y: 0, d: `M0 ${r2(top)}H${r2(b.w + 2 * p)}V${r2(bot)}H0Z`, w: th },
          ],
        };
        break;
      }
      case 'phantom': {
        const b = this.list(a.a!, size);
        base = { w: a.acc === 'vphantom' ? 0 : b.w, asc: a.acc === 'hphantom' ? 0 : b.asc, desc: a.acc === 'hphantom' ? 0 : b.desc, nodes: [] };
        break;
      }
      default:
        base = { w: 0, asc: 0, desc: 0, nodes: [] };
    }
    if (!a.sub && !a.sup) return base;
    const ss = Math.max(size * 0.7, 5);
    const sup = a.sup ? this.list(a.sup, ss) : null;
    const sub = a.sub ? this.list(a.sub, ss) : null;
    if (limitsOp) {
      // \lim_{x\to0}: 아래/위에 배치
      const w = Math.max(base.w, sup?.w ?? 0, sub?.w ?? 0);
      const nodes = [...shift(base.nodes, (w - base.w) / 2, 0)];
      let asc = base.asc;
      let desc = base.desc;
      if (sub) {
        const y = base.desc + 0.1 * size + sub.asc * 0.8;
        nodes.push(...shift(sub.nodes, (w - sub.w) / 2, y));
        desc = y + sub.desc;
      }
      if (sup) {
        const y = -(base.asc + 0.1 * size + sup.desc);
        nodes.push(...shift(sup.nodes, (w - sup.w) / 2, y));
        asc = -y + sup.asc * 0.85;
      }
      return { w, asc, desc, nodes };
    }
    const itc = a.k === 'ch' && a.it ? 0.06 * size : 0;
    const isPrime = !!a.sup && a.sup.every((p) => p.s === '′');
    const tall = base.asc > ASC * size * 1.05;
    const u = isPrime && !tall ? 0.36 * size : Math.max(0.4 * size, base.asc - 0.3 * size);
    let v = Math.max(0.18 * size, base.desc * 0.8);
    if (sup && sub) v = Math.max(v, 0.24 * size);
    const nodes = [...base.nodes];
    if (sup) nodes.push(...shift(sup.nodes, base.w + itc, -u));
    if (sub) nodes.push(...shift(sub.nodes, base.w + 0.01 * size, v));
    return {
      w: base.w + Math.max(sup ? sup.w + itc : 0, sub ? sub.w : 0) + 0.03 * size,
      asc: Math.max(base.asc, sup ? u + sup.asc * 0.9 : 0),
      desc: Math.max(base.desc, sub ? v + sub.desc : 0),
      nodes,
    };
  }

  private frac(a: Atom, size: number): MBox {
    const fs = Math.max(size * 0.82, 6);
    const n = this.list(a.a!, fs);
    const d = this.list(a.d!, fs);
    const axis = AXIS * size;
    const th = a.noBar ? 0 : Math.max(0.05 * size, 0.55);
    const g = (a.noBar ? 0.2 : 0.1) * size;
    const pad = 0.06 * size;
    const w = Math.max(n.w, d.w) + 0.14 * size;
    const nb = -axis - th / 2 - g - n.desc * 0.6;
    const db = -axis + th / 2 + g + d.asc;
    const nodes: MNode[] = [...shift(n.nodes, pad + (w - n.w) / 2, nb), ...shift(d.nodes, pad + (w - d.w) / 2, db)];
    if (!a.noBar) nodes.push({ t: 'line', x1: pad, y1: -axis, x2: pad + w, y2: -axis, w: th });
    return { w: w + pad * 2, asc: -nb + n.asc, desc: db + d.desc, nodes };
  }

  private sqrt(a: Atom, size: number): MBox {
    const b = this.list(a.a!, size);
    const th = Math.max(0.05 * size, 0.55);
    const top = b.asc + 0.1 * size;
    const bottom = Math.max(b.desc * 0.5, 0.08 * size);
    let rw = 0.5 * size;
    const nodes: MNode[] = [];
    let ix = 0;
    let asc = top + th;
    if (a.idx) {
      const ib = this.list(a.idx, Math.max(size * 0.55, 5));
      ix = Math.max(0, ib.w - 0.2 * size);
      const iy = -(top * 0.55);
      nodes.push(...shift(ib.nodes, 0, iy));
      asc = Math.max(asc, -iy + ib.asc);
    }
    const tall = top > 0.95 * size;
    if (tall) rw = 0.6 * size;
    const d =
      `M${r2(0.02 * size)} ${r2(-0.3 * size)}L${r2(0.12 * size)} ${r2(-0.36 * size)}` +
      `L${r2(0.26 * size)} ${r2(bottom)}L${r2(rw - 0.02 * size)} ${r2(-top)}H${r2(rw + b.w + 0.08 * size)}`;
    nodes.push({ t: 'path', x: ix, y: 0, d, w: th });
    nodes.push(...shift(b.nodes, ix + rw + 0.02 * size, 0));
    return { w: ix + rw + b.w + 0.12 * size, asc, desc: Math.max(b.desc, bottom + th), nodes };
  }

  private accent(a: Atom, size: number): MBox {
    const b = this.list(a.a!, size);
    const th = Math.max(0.05 * size, 0.55);
    const acc = a.acc!;
    const single = a.a!.length === 1 && a.a![0].k === 'ch' && a.a![0].s!.length === 1;
    const shortCh = single && SHORT.test(a.a![0].s!);
    const skew = single && a.a![0].it ? 0.08 * size : 0;
    const h = shortCh ? 0.46 * size : b.asc;
    const nodes = [...b.nodes];
    const cx = b.w / 2 + skew;
    let asc = b.asc;
    let desc = b.desc;
    const top = -(h + 0.08 * size);
    const arrow = (x1: number, x2: number, y: number, left: boolean, right: boolean) => {
      nodes.push({ t: 'line', x1, y1: y, x2, y2: y, w: th });
      const ah = 0.14 * size;
      if (right) nodes.push({ t: 'path', x: 0, y: 0, d: `M${r2(x2 - ah)} ${r2(y - ah * 0.6)}L${r2(x2)} ${r2(y)}L${r2(x2 - ah)} ${r2(y + ah * 0.6)}`, w: th });
      if (left) nodes.push({ t: 'path', x: 0, y: 0, d: `M${r2(x1 + ah)} ${r2(y - ah * 0.6)}L${r2(x1)} ${r2(y)}L${r2(x1 + ah)} ${r2(y + ah * 0.6)}`, w: th });
    };
    switch (acc) {
      case 'overline':
      case 'bar': {
        const y = -(b.asc + 0.06 * size);
        const yy = acc === 'bar' && shortCh ? top : y;
        const x1 = acc === 'bar' ? cx - Math.max(b.w * 0.4, 0.22 * size) : 0.02 * size;
        const x2 = acc === 'bar' ? cx + Math.max(b.w * 0.4, 0.22 * size) : b.w - 0.02 * size;
        nodes.push({ t: 'line', x1, y1: yy, x2, y2: yy, w: th });
        asc = Math.max(asc, -yy + th);
        break;
      }
      case 'underline': {
        const y = b.desc + 0.06 * size;
        nodes.push({ t: 'line', x1: 0, y1: y, x2: b.w, y2: y, w: th });
        desc = y + th;
        break;
      }
      case 'vec': {
        const len = Math.max(b.w * 0.9, 0.45 * size);
        const y = top - 0.04 * size;
        arrow(cx - len / 2, cx + len / 2, y, false, true);
        asc = Math.max(asc, -y + 0.12 * size);
        break;
      }
      case 'overrightarrow':
      case 'overleftarrow':
      case 'overleftrightarrow': {
        const y = -(b.asc + 0.14 * size);
        arrow(0, b.w, y, acc !== 'overrightarrow', acc !== 'overleftarrow');
        asc = Math.max(asc, -y + 0.12 * size);
        break;
      }
      case 'hat':
      case 'widehat':
      case 'check': {
        const wdt = acc === 'widehat' ? b.w : Math.min(Math.max(b.w * 0.7, 0.3 * size), 0.5 * size);
        const hh = 0.13 * size;
        const y0 = top;
        const d =
          acc === 'check'
            ? `M${r2(cx - wdt / 2)} ${r2(y0 - hh)}L${r2(cx)} ${r2(y0)}L${r2(cx + wdt / 2)} ${r2(y0 - hh)}`
            : `M${r2(cx - wdt / 2)} ${r2(y0)}L${r2(cx)} ${r2(y0 - hh)}L${r2(cx + wdt / 2)} ${r2(y0)}`;
        nodes.push({ t: 'path', x: 0, y: 0, d, w: th });
        asc = Math.max(asc, -(y0 - hh) + th);
        break;
      }
      case 'tilde':
      case 'widetilde': {
        const wdt = acc === 'widetilde' ? b.w : Math.max(b.w * 0.7, 0.35 * size);
        const y0 = top - 0.04 * size;
        const q = wdt / 4;
        const hh = 0.06 * size;
        const d = `M${r2(cx - wdt / 2)} ${r2(y0 + hh)}Q${r2(cx - wdt / 2 + q)} ${r2(y0 - hh * 2)} ${r2(cx)} ${r2(y0)}T${r2(cx + wdt / 2)} ${r2(y0 - hh)}`;
        nodes.push({ t: 'path', x: 0, y: 0, d, w: th });
        asc = Math.max(asc, -y0 + 0.15 * size);
        break;
      }
      case 'dot':
      case 'ddot': {
        const rr = 0.055 * size;
        const y0 = top - 0.02 * size;
        const xs = acc === 'dot' ? [cx] : [cx - 0.12 * size, cx + 0.12 * size];
        for (const x of xs)
          nodes.push({ t: 'path', x: 0, y: 0, d: `M${r2(x - rr)} ${r2(y0)}a${r2(rr)} ${r2(rr)} 0 1 0 ${r2(rr * 2)} 0a${r2(rr)} ${r2(rr)} 0 1 0 ${r2(-rr * 2)} 0Z`, w: 0 });
        asc = Math.max(asc, -y0 + rr * 2);
        break;
      }
      case 'acute':
      case 'grave': {
        const y0 = top;
        const d =
          acc === 'acute'
            ? `M${r2(cx - 0.05 * size)} ${r2(y0)}L${r2(cx + 0.1 * size)} ${r2(y0 - 0.16 * size)}`
            : `M${r2(cx + 0.05 * size)} ${r2(y0)}L${r2(cx - 0.1 * size)} ${r2(y0 - 0.16 * size)}`;
        nodes.push({ t: 'path', x: 0, y: 0, d, w: th * 1.3 });
        asc = Math.max(asc, -y0 + 0.18 * size);
        break;
      }
      case 'breve': {
        const y0 = top - 0.12 * size;
        const wdt = 0.3 * size;
        nodes.push({ t: 'path', x: 0, y: 0, d: `M${r2(cx - wdt / 2)} ${r2(y0)}Q${r2(cx)} ${r2(y0 + 0.2 * size)} ${r2(cx + wdt / 2)} ${r2(y0)}`, w: th });
        asc = Math.max(asc, -y0 + th);
        break;
      }
    }
    return { w: b.w, asc, desc, nodes };
  }

  /** 늘어나는 구분자 */
  private delimBox(c: string, size: number, h: number): MBox {
    if (c === '.' || c === '') return { w: 0.04 * size, asc: 0, desc: 0, nodes: [] };
    const axis = AXIS * size;
    const normal = h <= 0.62 * size;
    if (normal) {
      const t = this.text(c, size, false);
      return { ...t, w: t.w };
    }
    const top = -(axis + h);
    const bot = -(axis - h);
    const mid = -axis;
    const th = Math.max(0.055 * size, 0.6);
    const H = bot - top;
    const nodes: MNode[] = [];
    let w = 0.36 * size;
    const P = (d: string, sw: number) => nodes.push({ t: 'path', x: 0, y: 0, d, w: sw });
    const grow = Math.min(0.25 * size, H * 0.06);
    switch (c) {
      case '(':
      case ')': {
        w = 0.34 * size + grow;
        const ex = w - 0.06 * size;
        const co = 0.02 * size;
        const ci = co + 0.16 * size + grow * 0.3;
        let d = `M${r2(ex)} ${r2(top)}Q${r2(co)} ${r2(mid)} ${r2(ex)} ${r2(bot)}L${r2(ex + 0.03 * size)} ${r2(bot)}Q${r2(ci)} ${r2(mid)} ${r2(ex + 0.03 * size)} ${r2(top)}Z`;
        if (c === ')') d = mirror(d, w);
        P(d, 0);
        break;
      }
      case '[':
      case ']':
      case '⌊':
      case '⌋':
      case '⌈':
      case '⌉': {
        w = 0.3 * size;
        const a = 0.08 * size;
        const b = w - 0.04 * size;
        const left = c === '[' || c === '⌊' || c === '⌈';
        const hasTop = c === '[' || c === ']' || c === '⌈' || c === '⌉';
        const hasBot = c === '[' || c === ']' || c === '⌊' || c === '⌋';
        const vx = left ? a : b;
        const hx = left ? b : a;
        let d = `M${r2(vx)} ${r2(top)}V${r2(bot)}`;
        if (hasTop) d += `M${r2(vx)} ${r2(top)}H${r2(hx)}`;
        if (hasBot) d += `M${r2(vx)} ${r2(bot)}H${r2(hx)}`;
        P(d, th * 1.1);
        break;
      }
      case '{':
      case '}': {
        w = 0.42 * size + grow * 0.5;
        const x0 = w - 0.06 * size;
        const xm = w * 0.5;
        const xt = 0.06 * size;
        let d = `M${r2(x0)} ${r2(top)}C${r2(xm - 0.04 * size)} ${r2(top)} ${r2(xm + 0.02 * size)} ${r2(top + H * 0.1)} ${r2(xm)} ${r2(mid - H * 0.12)}` +
          `C${r2(xm)} ${r2(mid - 0.02 * size)} ${r2(xm - 0.08 * size)} ${r2(mid)} ${r2(xt)} ${r2(mid)}` +
          `C${r2(xm - 0.08 * size)} ${r2(mid)} ${r2(xm)} ${r2(mid + 0.02 * size)} ${r2(xm)} ${r2(mid + H * 0.12)}` +
          `C${r2(xm + 0.02 * size)} ${r2(bot - H * 0.1)} ${r2(xm - 0.04 * size)} ${r2(bot)} ${r2(x0)} ${r2(bot)}`;
        if (c === '}') d = mirror(d, w);
        P(d, th);
        break;
      }
      case '|':
      case '‖': {
        w = c === '|' ? 0.24 * size : 0.36 * size;
        const xs = c === '|' ? [w / 2] : [w / 2 - 0.07 * size, w / 2 + 0.07 * size];
        P(xs.map((x) => `M${r2(x)} ${r2(top)}V${r2(bot)}`).join(''), th);
        break;
      }
      case '⟨':
      case '⟩': {
        w = 0.36 * size;
        let d = `M${r2(w - 0.06 * size)} ${r2(top)}L${r2(0.06 * size)} ${r2(mid)}L${r2(w - 0.06 * size)} ${r2(bot)}`;
        if (c === '⟩') d = mirror(d, w);
        P(d, th);
        break;
      }
      default: {
        const t = this.text(c, size, false);
        return t;
      }
    }
    return { w, asc: -top + 0.02 * size, desc: bot + 0.02 * size, nodes };
  }

  private lr(a: Atom, size: number): MBox {
    const inner = this.list(a.a!, size);
    const axis = AXIS * size;
    let h: number;
    if (a.fixed) h = (a.fixed * size) / 2;
    else h = Math.max(inner.asc - axis, inner.desc + axis) + 0.06 * size;
    if (!a.a!.length && !a.fixed) h = 0.5 * size;
    const L = this.delimBox(a.l!, size, h);
    const R = this.delimBox(a.r!, size, h);
    const nodes = [...L.nodes, ...shift(inner.nodes, L.w + (a.fixed ? 0 : 0.03 * size), 0)];
    const ix = L.w + inner.w + (a.fixed ? 0 : 0.06 * size);
    nodes.push(...shift(R.nodes, ix, 0));
    return {
      w: ix + R.w,
      asc: Math.max(inner.asc, L.asc, R.asc),
      desc: Math.max(inner.desc, L.desc, R.desc),
      nodes,
    };
  }

  private array(a: Atom, size: number): MBox {
    const rows = a.rows!;
    const cells = rows.map((r) => r.map((c) => this.list(c, size)));
    const ncol = Math.max(...cells.map((r) => r.length));
    const colW = Array.from({ length: ncol }, (_, j) => Math.max(0, ...cells.map((r) => r[j]?.w ?? 0)));
    const align = a.align ?? 'c';
    const colGap = align === 'rl' ? 0 : align === 'l' ? 1 * size : 0.8 * size;
    const lines: { y: number; asc: number; desc: number }[] = [];
    let y = 0;
    cells.forEach((r, i) => {
      const asc = Math.max(ASC * size, ...r.map((c) => c.asc));
      const desc = Math.max(DESC * size, ...r.map((c) => c.desc));
      if (i > 0) y += Math.max(lines[i - 1].desc + asc + 0.25 * size, 1.25 * size);
      lines.push({ y, asc, desc });
    });
    const total = y;
    const center = (-lines[0].asc + total + lines[lines.length - 1].desc) / 2;
    const shiftY = -AXIS * size - center;
    const nodes: MNode[] = [];
    const x0 = 0.04 * size;
    cells.forEach((r, i) => {
      let x = x0;
      for (let j = 0; j < ncol; j++) {
        const c = r[j];
        const cw = colW[j];
        if (c) {
          const al = align === 'rl' ? (j % 2 === 0 ? 'r' : 'l') : align === 'l' ? 'l' : 'c';
          const dx = al === 'l' ? 0 : al === 'r' ? cw - c.w : (cw - c.w) / 2;
          nodes.push(...shift(c.nodes, x + dx, lines[i].y + shiftY));
        }
        x += cw + (j < ncol - 1 ? colGap : 0);
      }
    });
    const w = colW.reduce((s, v) => s + v, 0) + colGap * (ncol - 1) + 0.08 * size;
    return { w, asc: -(shiftY - lines[0].asc), desc: lines[lines.length - 1].y + shiftY + lines[lines.length - 1].desc, nodes };
  }
}

function mirror(d: string, w: number): string {
  // 절대 좌표 명령만 사용하는 경로를 x → w - x 로 뒤집기
  return d.replace(/([MLQCTHV])([^MLQCTHVZ]*)/g, (_m, cmd: string, args: string) => {
    const nums = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === 'V') return cmd + args;
    if (cmd === 'H') return 'H' + r2(w - nums[0]);
    const out = nums.map((v, i) => (i % 2 === 0 ? r2(w - v) : v));
    return cmd + out.join(' ');
  });
}

/** 한글 수식 편집기 표기 일부: {a} over {b} → \frac{a}{b} */
function fromHwp(src: string): string {
  let s = src;
  for (let k = 0; k < 20; k++) {
    const n = s.replace(/\{([^{}]*)\}\s*over\s*\{([^{}]*)\}/, '\\frac{$1}{$2}');
    if (n === s) break;
    s = n;
  }
  return s;
}

/** $ 로 나눈 구간 (짝수 번째 = 텍스트, 홀수 번째 = 수식) */
function splitDollar(src: string): { text: boolean; s: string }[] | null {
  const parts: { text: boolean; s: string }[] = [];
  let cur = '';
  let math = false;
  let found = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) {
      cur += c + src[i + 1];
      i++;
      continue;
    }
    if (c === '$') {
      found = true;
      parts.push({ text: !math, s: cur });
      cur = '';
      math = !math;
      continue;
    }
    cur += c;
  }
  parts.push({ text: !math, s: cur });
  return found ? parts : null;
}

const lcache = new Map<string, MBox>();

export function layoutMath(src: string, size: number, fam: string, upright = true): MBox {
  const key = size + '\u0000' + fam + '\u0000' + (upright ? 1 : 0) + src;
  const hit = lcache.get(key);
  if (hit) return hit;
  const s = fromHwp(src);
  let atoms: Atom[];
  const parts = splitDollar(s);
  if (parts) {
    atoms = [];
    for (const p of parts) if (p.s) atoms.push(...new Parser(p.s, upright).parseAll(p.text));
  } else atoms = new Parser(s, upright).parseAll(false);

  // 최상위 줄바꿈
  const lines: Atom[][] = [[]];
  for (const a of atoms) {
    if (a.k === 'nl') lines.push([]);
    else lines[lines.length - 1].push(a);
  }
  const L = new Layout(fam);
  let box: MBox;
  if (lines.length === 1) box = L.list(lines[0], size);
  else {
    const boxes = lines.map((l) => L.list(l, size));
    const w = Math.max(...boxes.map((b) => b.w));
    const nodes: MNode[] = [];
    let y = 0;
    boxes.forEach((b, i) => {
      if (i > 0) y += Math.max(boxes[i - 1].desc + b.asc + 0.2 * size, 1.3 * size);
      nodes.push(...shift(b.nodes, (w - b.w) / 2, y));
    });
    box = { w, asc: boxes[0].asc, desc: y + boxes[boxes.length - 1].desc, nodes };
  }
  if (lcache.size > 3000) lcache.clear();
  lcache.set(key, box);
  return box;
}
