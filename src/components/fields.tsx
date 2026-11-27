import { useEffect, useRef, useState, type ReactNode } from 'react';
import { evalNum } from '../math/expr';
import type { Label, Stroke } from '../types';
import { layoutMath } from '../mathText';
import { useStore } from '../store';

export const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 10000) / 10000) : '');

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="row" title={hint}>
      <span className="row-label">{label}</span>
      <div className="row-body">{children}</div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function TextIn({
  value,
  onChange,
  placeholder,
  autoFocus,
  mono,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  mono?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const focusSeq = useStore((s) => s.focusSeq);
  useEffect(() => {
    if (autoFocus && focusSeq) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [autoFocus, focusSeq]);
  return (
    <input
      ref={ref}
      className={mono ? 'mono' : undefined}
      type="text"
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** 숫자 입력: sqrt(3), pi/2 같은 식도 허용 */
export function NumIn({
  value,
  onCommit,
  step,
  allowEmpty,
  placeholder,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  step?: number;
  allowEmpty?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value == null ? '' : fmt(value));
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) {
      setText(value == null ? '' : fmt(value));
      setBad(false);
    }
  }, [value]);
  const commit = (t: string) => {
    if (!t.trim() && allowEmpty) {
      setBad(false);
      onCommit(null);
      return;
    }
    const v = evalNum(t);
    setBad(v == null);
    if (v != null) onCommit(v);
  };
  return (
    <input
      type="text"
      className={'num' + (bad ? ' bad' : '')}
      value={text}
      placeholder={placeholder}
      spellCheck={false}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        setText(value == null ? '' : fmt(value));
        setBad(false);
      }}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value);
      }}
      onKeyDown={(e) => {
        if (!step || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const v = (value ?? 0) + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1);
        const r = Math.round(v * 1e6) / 1e6;
        setText(fmt(r));
        onCommit(r);
      }}
    />
  );
}

export function Select<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, l]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)} type="button">
          {l}
        </button>
      ))}
    </div>
  );
}

export function StrokeEdit({ value, onChange }: { value: Stroke; onChange: (fn: (s: Stroke) => void) => void }) {
  return (
    <>
      <Row label="선 모양">
        <Segmented
          value={value.style}
          options={[
            ['solid', '실선'],
            ['dashed', '파선'],
            ['dotted', '점선'],
          ]}
          onChange={(v) => onChange((s) => (s.style = v))}
        />
      </Row>
      <Row label="굵기 배율">
        <NumIn value={value.width} step={0.1} onCommit={(v) => v != null && v > 0 && onChange((s) => (s.width = v))} />
      </Row>
    </>
  );
}

const DIRS: [string, number, number][] = [
  ['↖', -1, -1], ['↑', 0, -1], ['↗', 1, -1],
  ['←', -1, 0], ['·', 0, 0], ['→', 1, 0],
  ['↙', -1, 1], ['↓', 0, 1], ['↘', 1, 1],
];

/** 라벨 편집: 텍스트 + 9방향 배치 + 미세 오프셋 */
export function LabelEdit({
  value,
  onChange,
  title = '라벨',
  autoFocus,
  placeholder,
  directions = true,
  chips,
}: {
  value: Label;
  onChange: (fn: (l: Label) => void, key?: string) => void;
  title?: string;
  autoFocus?: boolean;
  placeholder?: string;
  directions?: boolean;
  /** 자동 값 넣기 버튼: [버튼 글자, 넣을 텍스트, 교체 여부] */
  chips?: [string, string, boolean?][];
}) {
  const style = useStore((s) => s.doc.settings.style);
  const setDir = (ux: number, uy: number) => {
    const box = layoutMath(value.text.replace(/#\{[^}]*\}/g, '00') || 'A', style.fontSize, style.fontFamily, style.uprightCaps);
    const h = box.asc + box.desc;
    const gx = box.w / 2 + 3.5;
    const gy = h / 2 + 2.5;
    const k = ux && uy ? 0.8 : 1;
    onChange((l) => {
      l.dx = Math.round(ux * gx * k * 4) / 4;
      l.dy = Math.round(uy * gy * k * 4) / 4;
    });
  };
  return (
    <>
      <Row label={title}>
        <TextIn
          value={value.text}
          autoFocus={autoFocus}
          placeholder={placeholder ?? '예: A, y=f(x), \\theta'}
          onChange={(v) => onChange((l) => (l.text = v), 'label-text')}
        />
      </Row>
      {chips && chips.length > 0 && (
        <Row label="">
          <div className="chips">
            {chips.map(([name, text, replace]) => (
              <button
                key={name}
                type="button"
                title={text}
                onClick={() => onChange((l) => (l.text = replace ? text : l.text + text))}
              >
                {name}
              </button>
            ))}
          </div>
        </Row>
      )}
      {directions && (
        <Row label="위치">
          <div className="label-pos">
            <div className="dir-grid">
              {DIRS.map(([s, ux, uy]) => (
                <button key={s} type="button" onClick={() => setDir(ux, uy)} title="라벨 방향">
                  {s}
                </button>
              ))}
            </div>
            <div className="offset">
              <label>
                dx <NumIn value={value.dx} step={0.5} onCommit={(v) => v != null && onChange((l) => (l.dx = v), 'label-dx')} />
              </label>
              <label>
                dy <NumIn value={value.dy} step={0.5} onCommit={(v) => v != null && onChange((l) => (l.dy = v), 'label-dy')} />
              </label>
            </div>
          </div>
        </Row>
      )}
    </>
  );
}
