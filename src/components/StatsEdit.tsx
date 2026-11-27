import { useStore } from '../store';
import { findObj } from '../ops';
import { numberedBalls } from '../defaults';
import type { BagObj, BallColor, CardsObj, DataTableObj, DiceObj, Label, Obj, RoadsObj, RoundTableObj } from '../types';
import { Check, LabelEdit, NumIn, Row, Segmented, TextIn } from './fields';

type Upd<T> = (fn: (o: T) => void, key?: string) => void;

/** 쉼표로 나눈 목록 ↔ 배열 */
const joinList = (a: string[]) => a.join(', ');
const splitList = (s: string) => (s.trim() ? s.split(',').map((x) => x.trim()) : []);

function ListIn({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  return <TextIn value={joinList(value)} onChange={(v) => onChange(splitList(v))} placeholder={placeholder} />;
}

function useUpd<T extends Obj>(id: string): Upd<T> {
  const update = useStore((s) => s.update);
  return (fn, key) =>
    update(
      (d) => {
        const o = findObj(d, id) as T | undefined;
        if (o) fn(o);
      },
      key ? id + key : undefined,
    );
}

const COLOR_OPTS: [BallColor, string][] = [
  ['gray', '회색'],
  ['white', '흰 공'],
  ['black', '검은 공'],
];

function BagEdit({ o }: { o: BagObj }) {
  const upd = useUpd<BagObj>(o.id);
  const lbl = (fn: (l: Label) => void, key?: string) => upd((b) => fn(b.label), key ? 'label' + key : undefined);
  return (
    <>
      <Row label="모양">
        <Segmented
          value={o.shape}
          options={[
            ['bag', '주머니'],
            ['box', '상자'],
            ['none', '공만'],
          ]}
          onChange={(v) => upd((b) => (b.shape = v))}
        />
      </Row>
      <LabelEdit value={o.label} onChange={lbl} title="이름" placeholder="예: A, 주머니 A" />
      <Row label="공 빠르게">
        <div className="chips">
          {[3, 4, 5, 6].map((n) => (
            <button key={n} type="button" onClick={() => upd((b) => (b.balls = numberedBalls(n)))}>
              1~{n}
            </button>
          ))}
          <button type="button" onClick={() => upd((b) => (b.balls = [...numberedBalls(0), { text: '', color: 'white' }, { text: '', color: 'white' }, { text: '', color: 'black' }, { text: '', color: 'black' }, { text: '', color: 'black' }]))}>
            흰2 검3
          </button>
        </div>
      </Row>
      <Row label="공 글자">
        <TextIn
          value={o.balls.map((b) => b.text).join(', ')}
          placeholder="쉼표로 구분: 1, 2, 3"
          onChange={(v) =>
            upd((b) => {
              const texts = splitList(v);
              b.balls = texts.map((t, i) => ({ text: t, color: b.balls[i]?.color ?? b.balls[b.balls.length - 1]?.color ?? 'gray' }));
            }, 'balls')
          }
        />
      </Row>
      <Row label="공 색 (전체)">
        <Segmented value={o.balls[0]?.color ?? 'gray'} options={COLOR_OPTS} onChange={(v) => upd((b) => b.balls.forEach((x) => (x.color = v)))} />
      </Row>
      <div className="ball-list">
        {o.balls.map((b, i) => (
          <div key={i} className="ball-row">
            <span className={'ball-swatch ' + b.color}>{b.text}</span>
            <input
              type="text"
              value={b.text}
              onChange={(e) => {
                const v = e.target.value;
                upd((x) => (x.balls[i].text = v), 'bt' + i);
              }}
            />
            <Segmented value={b.color} options={COLOR_OPTS} onChange={(v) => upd((x) => (x.balls[i].color = v))} />
            <button type="button" className="x" onClick={() => upd((x) => x.balls.splice(i, 1))} title="공 빼기">
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          className="small-btn"
          onClick={() => upd((x) => x.balls.push({ text: String(x.balls.length + 1), color: x.balls[x.balls.length - 1]?.color ?? 'gray' }))}
        >
          + 공 추가
        </button>
      </div>
      {o.shape !== 'none' && (
        <Row label="주머니 크기">
          <NumIn value={o.scale} step={0.1} onCommit={(v) => v != null && v > 0.2 && upd((b) => (b.scale = v), 'sc')} />
        </Row>
      )}
      <Row label="공 크기">
        <NumIn value={o.ballSize} step={0.1} onCommit={(v) => v != null && v > 0.2 && upd((b) => (b.ballSize = v), 'bs')} />
      </Row>
    </>
  );
}

function CardsEdit({ o }: { o: CardsObj }) {
  const upd = useUpd<CardsObj>(o.id);
  return (
    <>
      <Row label="행 × 열">
        <div className="range">
          <NumIn value={o.rows} step={1} onCommit={(v) => v != null && v >= 1 && upd((c) => (c.rows = Math.round(v)), 'r')} />
          <span>×</span>
          <NumIn value={o.cols} step={1} onCommit={(v) => v != null && v >= 1 && upd((c) => (c.cols = Math.round(v)), 'c')} />
        </div>
      </Row>
      <Row label="카드 글자">
        <ListIn value={o.texts} onChange={(v) => upd((c) => (c.texts = v), 'tx')} placeholder="쉼표로 구분 (빈 카드는 비워 두기)" />
      </Row>
      <Row label="">
        <div className="chips">
          <button type="button" onClick={() => upd((c) => (c.texts = Array.from({ length: c.rows * c.cols }, (_, i) => String(i + 1))))}>
            1, 2, 3, …
          </button>
          <button type="button" onClick={() => upd((c) => (c.texts = []))}>
            모두 빈 카드
          </button>
          <button type="button" onClick={() => upd((c) => (c.texts = Array.from({ length: c.rows * c.cols }, (_, i) => String.fromCharCode(65 + i))))}>
            A, B, C, …
          </button>
        </div>
      </Row>
      <Row label="테두리">
        <Segmented
          value={o.frame}
          options={[
            ['double', '평가원식 이중'],
            ['single', '한 줄'],
          ]}
          onChange={(v) => upd((c) => (c.frame = v))}
        />
      </Row>
      <Row label="카드 크기">
        <div className="range">
          <label className="mini">
            가로 <NumIn value={o.w} step={1} onCommit={(v) => v != null && v > 4 && upd((c) => (c.w = v), 'w')} />
          </label>
          <label className="mini">
            세로 <NumIn value={o.h} step={1} onCommit={(v) => v != null && v > 4 && upd((c) => (c.h = v), 'h')} />
          </label>
        </div>
      </Row>
      <Row label="간격">
        <NumIn value={o.gap} step={1} onCommit={(v) => v != null && v >= 0 && upd((c) => (c.gap = v), 'g')} />
      </Row>
      <Row label="열 이름">
        <ListIn value={o.colLabels} onChange={(v) => upd((c) => (c.colLabels = v), 'cl')} placeholder="예: 제1열, 제2열 (줄바꿈은 \\)" />
      </Row>
      <Row label="">
        <div className="chips">
          <button type="button" onClick={() => upd((c) => (c.colLabels = Array.from({ length: c.cols }, (_, i) => `${i + 1}번째\\\\자리`)))}>
            n번째 자리
          </button>
          <button type="button" onClick={() => upd((c) => (c.colLabels = Array.from({ length: c.cols }, (_, i) => `제${i + 1}열`)))}>
            제n열
          </button>
          <button type="button" onClick={() => upd((c) => (c.colLabels = []))}>
            지우기
          </button>
        </div>
      </Row>
      <Row label="행 이름">
        <ListIn value={o.rowLabels} onChange={(v) => upd((c) => (c.rowLabels = v), 'rl')} placeholder="예: 제1행, 제2행" />
      </Row>
      <Row label="">
        <div className="chips">
          <button type="button" onClick={() => upd((c) => (c.rowLabels = Array.from({ length: c.rows }, (_, i) => `제${i + 1}행`)))}>
            제n행
          </button>
          <button type="button" onClick={() => upd((c) => (c.rowLabels = []))}>
            지우기
          </button>
        </div>
      </Row>
      <Row label="화살표">
        <Check checked={o.arrows} onChange={(v) => upd((c) => (c.arrows = v))} label="이름과 카드 사이 화살표" />
      </Row>
    </>
  );
}

function DiceEdit({ o }: { o: DiceObj }) {
  const upd = useUpd<DiceObj>(o.id);
  return (
    <>
      <Row label="눈">
        <Segmented value={o.value} options={[1, 2, 3, 4, 5, 6].map((n) => [n, String(n)] as [number, string])} onChange={(v) => upd((d) => (d.value = v))} />
      </Row>
      <Row label="모양">
        <Segmented
          value={o.view}
          options={[
            ['face', '한 면'],
            ['cube', '입체'],
          ]}
          onChange={(v) => upd((d) => (d.view = v))}
        />
      </Row>
      <Row label="크기(px)">
        <NumIn value={o.size} step={1} onCommit={(v) => v != null && v > 4 && upd((d) => (d.size = v), 's')} />
      </Row>
    </>
  );
}

function RoundTableEdit({ o }: { o: RoundTableObj }) {
  const upd = useUpd<RoundTableObj>(o.id);
  return (
    <>
      <Row label="의자 수">
        <NumIn value={o.n} step={1} onCommit={(v) => v != null && v >= 1 && upd((t) => (t.n = Math.round(v)), 'n')} />
      </Row>
      <Row label="의자 모양">
        <Segmented
          value={o.seat}
          options={[
            ['circle', '원'],
            ['square', '사각형'],
          ]}
          onChange={(v) => upd((t) => (t.seat = v))}
        />
      </Row>
      <Row label="자리 글자">
        <ListIn value={o.labels} onChange={(v) => upd((t) => (t.labels = v), 'lb')} placeholder="쉼표로 구분: A, B, C, …" />
      </Row>
      <Row label="">
        <div className="chips">
          <button type="button" onClick={() => upd((t) => (t.labels = Array.from({ length: t.n }, (_, i) => String.fromCharCode(65 + i))))}>
            A, B, C, …
          </button>
          <button type="button" onClick={() => upd((t) => (t.labels = Array.from({ length: t.n }, (_, i) => String(i + 1))))}>
            1, 2, 3, …
          </button>
          <button type="button" onClick={() => upd((t) => (t.labels = []))}>
            지우기
          </button>
        </div>
      </Row>
      <Row label="탁자 글자">
        <TextIn value={o.center} onChange={(v) => upd((t) => (t.center = v), 'c')} placeholder="예: 탁자" />
      </Row>
      <Row label="탁자 반지름">
        <NumIn value={o.r} step={1} onCommit={(v) => v != null && v > 2 && upd((t) => (t.r = v), 'r')} />
      </Row>
      <Row label="의자 크기">
        <NumIn value={o.seatSize} step={1} onCommit={(v) => v != null && v > 2 && upd((t) => (t.seatSize = v), 'ss')} />
      </Row>
      <Row label="첫 자리 각(°)">
        <NumIn value={o.rotate} step={15} onCommit={(v) => v != null && upd((t) => (t.rotate = v), 'rot')} />
      </Row>
    </>
  );
}

function RoadsEdit({ o }: { o: RoadsObj }) {
  const upd = useUpd<RoadsObj>(o.id);
  return (
    <>
      <Row label="가로 × 세로 칸">
        <div className="range">
          <NumIn value={o.cols} step={1} onCommit={(v) => v != null && v >= 1 && upd((r) => (r.cols = Math.round(v)), 'c')} />
          <span>×</span>
          <NumIn value={o.rows} step={1} onCommit={(v) => v != null && v >= 1 && upd((r) => (r.rows = Math.round(v)), 'r')} />
        </div>
      </Row>
      <Row label="칸 크기(px)">
        <NumIn value={o.cell} step={1} onCommit={(v) => v != null && v > 4 && upd((r) => (r.cell = v), 'cell')} />
      </Row>
      <Row label="지점" hint="이름(가로, 세로) — 왼쪽 아래가 (0,0)">
        <TextIn value={o.points} onChange={(v) => upd((r) => (r.points = v), 'pts')} placeholder="A(0,0), B(4,3), P(2,1)" />
      </Row>
      <Row label="지울 도로" hint="(가로,세로)-(가로,세로) 로 이웃한 두 교차점 사이 도로를 지웁니다">
        <TextIn value={o.remove} onChange={(v) => upd((r) => (r.remove = v), 'rm')} placeholder="(1,1)-(2,1), (2,1)-(2,2)" />
      </Row>
    </>
  );
}

function TableEdit({ o }: { o: DataTableObj }) {
  const upd = useUpd<DataTableObj>(o.id);
  return (
    <>
      <Row label="내용" hint="한 줄이 한 행, & 로 칸을 나눕니다 (LaTeX 수식)">
        <textarea className="mono" rows={4} value={o.text} spellCheck={false} onChange={(e) => {
          const v = e.target.value;
          upd((t) => (t.text = v), 'text');
        }} />
      </Row>
      <p className="note">한 줄이 한 행, <code>&amp;</code>로 칸을 나눕니다. 칸 안은 LaTeX 수식입니다 (예: <code>\frac{'{1}{4}'}</code>, <code>\text{'{합계}'}</code>).</p>
      <Row label="">
        <div className="chips">
          <button type="button" onClick={() => upd((t) => (t.text = 'X & 0 & 1 & 2 & \\text{합계}\nP(X=x) & \\frac{1}{4} & a & \\frac{1}{4} & 1'))}>
            확률분포표
          </button>
          <button type="button" onClick={() => upd((t) => (t.text = 'z & P(0\\le Z\\le z)\n0.5 & 0.1915\n1.0 & 0.3413\n1.5 & 0.4332\n2.0 & 0.4772'))}>
            표준정규분포표
          </button>
        </div>
      </Row>
      <Row label="첫 열 구분">
        <Check checked={o.headerCol} onChange={(v) => upd((t) => (t.headerCol = v))} label="첫 열 뒤에 이중선" />
      </Row>
    </>
  );
}

export function StatsEdit({ obj }: { obj: Obj }) {
  switch (obj.kind) {
    case 'bag':
      return <BagEdit o={obj} />;
    case 'cards':
      return <CardsEdit o={obj} />;
    case 'dice':
      return <DiceEdit o={obj} />;
    case 'roundtable':
      return <RoundTableEdit o={obj} />;
    case 'roads':
      return <RoadsEdit o={obj} />;
    case 'datatable':
      return <TableEdit o={obj} />;
    default:
      return null;
  }
}
