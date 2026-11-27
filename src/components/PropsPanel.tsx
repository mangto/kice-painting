import { useMemo } from 'react';
import { useStore } from '../store';
import { compileFn } from '../math/expr';
import { resolve } from '../resolve';
import { deleteIds, findObj } from '../ops';
import { autoRange, exprToLatex } from '../actions';
import { niceTex } from '../dyn';
import { helperPoint, newPoint, nextPointLabel } from '../defaults';
import type {
  AngleObj, CircleObj, Doc, DotType, FillType, GraphObj, Id, Label, Obj, PointDef, PointObj, PolygonObj, RegionObj,
  SegmentObj, TextObj,
} from '../types';
import { StatsEdit } from './StatsEdit';
import { isStatsKind } from '../stats';
import { Check, fmt, LabelEdit, NumIn, Row, Section, Segmented, Select, StrokeEdit, TextIn } from './fields';

type Upd<T> = (fn: (o: T) => void, key?: string) => void;
type Lbl = <T extends Obj>(field: keyof T) => (fn: (l: Label) => void, key?: string) => void;

const KIND_NAME: Record<Obj['kind'], string> = {
  point: '점', segment: '선', circle: '원', polygon: '다각형', angle: '각 표시', graph: '그래프', region: '칠한 영역', text: '글자',
  bag: '주머니', cards: '카드', dice: '주사위', roundtable: '원탁', roads: '도로망', datatable: '표',
};

const nameOf = (doc: Doc, id: Id | undefined): string => {
  if (!id) return '?';
  if (id === 'axis-x') return 'x축';
  if (id === 'axis-y') return 'y축';
  const o = findObj(doc, id);
  if (!o) return '?';
  if (o.kind === 'point') return o.label.text || (o.hidden ? '보조점' : '•');
  return objTitle(o, doc);
};

export function defText(d: PointDef, doc: Doc): string {
  const n = (id?: Id) => nameOf(doc, id);
  switch (d.type) {
    case 'free':
      return '자유점';
    case 'on':
      return `${n(d.id)} 위의 점`;
    case 'midpoint':
      return `${n(d.a)}${n(d.b)}의 중점`;
    case 'intersect':
      return `${n(d.o1)} ∩ ${n(d.o2)} 교점`;
    case 'foot':
      return `${n(d.p)}에서 ${n(d.line)}에 내린 수선의 발`;
    case 'reflect':
      return `${n(d.p)}를 ${n(d.over)}에 대칭`;
    case 'rotate':
      return `${n(d.p)}를 ${n(d.c)} 중심 ${fmt(d.deg)}° 회전`;
    case 'center':
      return `${n(d.circle)}의 중심`;
    case 'regcenter':
      return `정${d.n}각형의 중심`;
    case 'perpdir':
      return '수선 보조점';
    case 'pardir':
      return '평행선 보조점';
    case 'bisdir':
      return '이등분선 보조점';
    case 'tangent':
      return '접선 보조점';
  }
}

export function objTitle(o: Obj, doc: Doc): string {
  const pl = (id: Id) => {
    const p = findObj(doc, id) as PointObj | undefined;
    return p?.label.text || '•';
  };
  switch (o.kind) {
    case 'point':
      return o.label.text || (o.hidden ? '보조점' : '(이름 없음)');
    case 'segment': {
      const h = findObj(doc, o.b) as PointObj | undefined;
      if (h?.hidden && h.kind === 'point') {
        const d = h.def;
        if (d.type === 'tangent') return `접선 (${pl(d.p)})`;
        if (d.type === 'perpdir') return d.line ? `수선 (${pl(d.p)}, ${nameOf(doc, d.line)}에 수직)` : '수직이등분선 ' + pl(d.a!) + pl(d.b!);
        if (d.type === 'pardir') return `평행선 (${pl(d.p)})`;
        if (d.type === 'bisdir') return '각의 이등분선 ' + pl(d.a) + pl(d.o) + pl(d.b);
      }
      return (o.mode === 'segment' ? '선분 ' : o.mode === 'line' ? '직선 ' : '반직선 ') + pl(o.a) + pl(o.b);
    }
    case 'circle':
      return o.def === 'circum'
        ? '외접원 ' + (o.pts ?? []).map(pl).join('')
        : o.def === 'incircle'
          ? '내접원 ' + (o.pts ?? []).map(pl).join('')
          : '원 (중심 ' + pl(o.c) + (o.def === 'through' ? ', ' + pl(o.p!) + ' 지남)' : ', r=' + fmt(o.r) + ')');
    case 'polygon':
      return '다각형 ' + o.pts.map(pl).join('');
    case 'angle':
      return (o.right ? '직각 ' : '각 ') + pl(o.a) + pl(o.o) + pl(o.b);
    case 'graph':
      return o.type === 'fx' ? 'y = ' + o.expr : `(${o.exprX}, ${o.exprY})`;
    case 'region':
      return o.mode === 'seed' ? `칠하기 (${fmt(o.seedX)}, ${fmt(o.seedY)})` : `영역 ${o.lower} ≤ y ≤ ${o.upper}`;
    case 'text':
      return '글자 ' + o.label.text;
    case 'bag':
      return (o.shape === 'box' ? '상자 ' : o.shape === 'none' ? '공 ' : '주머니 ') + (o.label.text || '') + ` (공 ${o.balls.length}개)`;
    case 'cards':
      return `카드 ${o.rows}×${o.cols}` + (o.texts.length ? ': ' + o.texts.filter(Boolean).join(' ') : '');
    case 'dice':
      return `주사위 ${o.value}`;
    case 'roundtable':
      return `원탁 (의자 ${o.n}개)`;
    case 'roads':
      return `도로망 ${o.cols}×${o.rows}`;
    case 'datatable':
      return '표 ' + o.text.split(/\n/)[0].slice(0, 24);
  }
}

const FILL_OPTS: [FillType, string][] = [
  ['none', '없음'],
  ['gray', '회색'],
  ['hatch', '빗금'],
];
const DOT_OPTS: [DotType, string][] = [
  ['none', '없음'],
  ['filled', '● 닫힌 점'],
  ['hollow', '○ 열린 점'],
];

export function PropsPanel() {
  const doc = useStore((s) => s.doc);
  const sel = useStore((s) => s.sel);
  const update = useStore((s) => s.update);
  const setSel = useStore((s) => s.setSel);

  const objs = sel.map((id) => findObj(doc, id)).filter(Boolean) as Obj[];
  const del = () => {
    update((d) => deleteIds(d, sel));
    setSel([]);
  };

  return (
    <div className="props">
      {objs.length === 0 && <p className="empty">선택된 객체가 없습니다. 캔버스에서 객체를 클릭하거나, 빈 곳을 드래그해 여러 개를 고르세요.</p>}
      {objs.length > 1 && (
        <Section title={`${objs.length}개 선택됨`}>
          <MultiEdit objs={objs} />
          <button className="danger wide" onClick={del}>
            선택 삭제 (Delete)
          </button>
        </Section>
      )}
      {objs.length === 1 && (
        <Section title={KIND_NAME[objs[0].kind] + (objs[0].hidden ? ' (숨김)' : '')}>
          <ObjEditor key={objs[0].id} obj={objs[0]} />
          <div className="btn-row">
            <button
              className="wide"
              onClick={() =>
                update((d) => {
                  const o = findObj(d, objs[0].id);
                  if (o) o.hidden = !o.hidden;
                })
              }
            >
              {objs[0].hidden ? '보이기' : '숨기기'}
            </button>
            <button className="danger wide" onClick={del}>
              삭제
            </button>
          </div>
        </Section>
      )}
      <ObjectList />
    </div>
  );
}

function MultiEdit({ objs }: { objs: Obj[] }) {
  const update = useStore((s) => s.update);
  const ids = new Set(objs.map((o) => o.id));
  const stroked = objs.filter((o) => 'stroke' in o) as (SegmentObj | CircleObj | PolygonObj | GraphObj)[];
  const points = objs.filter((o) => o.kind === 'point') as PointObj[];
  const each = (fn: (o: Obj) => void) => update((d) => d.objects.forEach((o) => ids.has(o.id) && fn(o)));
  return (
    <>
      {stroked.length > 0 && (
        <Row label="선 모양">
          <Segmented
            value={stroked[0].stroke.style}
            options={[
              ['solid', '실선'],
              ['dashed', '파선'],
              ['dotted', '점선'],
            ]}
            onChange={(v) => each((o) => 'stroke' in o && (o.stroke.style = v))}
          />
        </Row>
      )}
      {points.length > 0 && (
        <>
          <Row label="점 표시">
            <Segmented
              value={points[0].dot}
              options={[
                ['none', '없음'],
                ['filled', '●'],
                ['hollow', '○'],
              ]}
              onChange={(v) => each((o) => o.kind === 'point' && (o.dot = v))}
            />
          </Row>
          <Row label="축까지 점선">
            <div className="inline">
              <Check checked={points.every((p) => p.projX)} onChange={(c) => each((o) => o.kind === 'point' && (o.projX = c))} label="x축" />
              <Check checked={points.every((p) => p.projY)} onChange={(c) => each((o) => o.kind === 'point' && (o.projY = c))} label="y축" />
            </div>
          </Row>
        </>
      )}
      <Row label="">
        <button className="small-btn" onClick={() => each((o) => (o.hidden = !objs.every((x) => x.hidden)))}>
          {objs.every((x) => x.hidden) ? '모두 보이기' : '모두 숨기기'}
        </button>
      </Row>
    </>
  );
}

function ObjEditor({ obj }: { obj: Obj }) {
  return isStatsKind(obj.kind) ? <StatsEdit obj={obj} /> : <GeomEditor obj={obj} />;
}

function GeomEditor({ obj }: { obj: Obj }) {
  const update = useStore((s) => s.update);
  const upd = <T extends Obj>(fn: (o: T) => void, key?: string) =>
    update(
      (d) => {
        const o = findObj(d, obj.id) as T | undefined;
        if (o) fn(o);
      },
      key ? obj.id + key : undefined,
    );
  const lbl: Lbl = <T extends Obj>(field: keyof T) => (fn: (l: Label) => void, key?: string) =>
    upd<T>((o) => fn(o[field] as unknown as Label), key ? String(field) + key : undefined);

  switch (obj.kind) {
    case 'point':
      return <PointEdit o={obj} upd={upd as Upd<PointObj>} lbl={lbl} />;
    case 'segment':
      return <SegmentEdit o={obj} upd={upd as Upd<SegmentObj>} lbl={lbl} />;
    case 'circle':
      return <CircleEdit o={obj} upd={upd as Upd<CircleObj>} lbl={lbl} />;
    case 'polygon':
      return <PolygonEdit o={obj} upd={upd as Upd<PolygonObj>} />;
    case 'angle':
      return <AngleEdit o={obj} upd={upd as Upd<AngleObj>} lbl={lbl} />;
    case 'graph':
      return <GraphEdit o={obj} upd={upd as Upd<GraphObj>} lbl={lbl} />;
    case 'region':
      return <RegionEdit o={obj} upd={upd as Upd<RegionObj>} />;
    case 'text':
      return (
        <>
          <LabelEdit
            value={obj.label}
            onChange={lbl<TextObj>('label')}
            title="내용"
            autoFocus
            directions={false}
            placeholder="LaTeX: \overline{AB}=#{dist(A,B)}"
            chips={[
              ['거리 AB', '#{dist(A,B)}'],
              ['넓이 ABC', '#{area(A,B,C)}'],
              ['∠ABC', '#{angle(A,B,C)}°'],
            ]}
          />
          <Row label="x">
            <NumIn value={obj.x} step={0.1} onCommit={(v) => v != null && upd<TextObj>((o) => (o.x = v), 'x')} />
          </Row>
          <Row label="y">
            <NumIn value={obj.y} step={0.1} onCommit={(v) => v != null && upd<TextObj>((o) => (o.y = v), 'y')} />
          </Row>
        </>
      );
  }
}

function Measure({ label, value }: { label: string; value: number | null | undefined }) {
  if (value == null || !Number.isFinite(value)) return null;
  const tex = niceTex(value);
  return (
    <Row label={label}>
      <span className="measure">
        {fmt(value)}
        {tex !== String(fmt(value)) && !/^-?[\d.]+$/.test(tex) && <span className="muted"> = {tex.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)').replace(/\\sqrt\{([^}]*)\}/g, '√$1').replace(/\\pi/g, 'π')}</span>}
      </span>
    </Row>
  );
}

function PointEdit({ o, upd, lbl }: { o: PointObj; upd: Upd<PointObj>; lbl: Lbl }) {
  const doc = useStore((s) => s.doc);
  const update = useStore((s) => s.update);
  const setSel = useStore((s) => s.setSel);
  const res = resolve(doc);
  const v = res.pts.get(o.id) ?? { x: o.x, y: o.y };
  const d = o.def;
  const onGraph = d.type === 'on' && findObj(doc, d.id)?.kind === 'graph';
  return (
    <>
      <LabelEdit
        value={o.label}
        onChange={lbl<PointObj>('label')}
        title="이름"
        autoFocus
        placeholder="예: A, P_1, \mathrm{H}, A(#{x}, #{y})"
        chips={[
          ['좌표 붙이기', `${o.label.text.replace(/\(.*$/, '') || 'A'}(#{x}, #{y})`, true],
          ['x값', '#{x}'],
          ['y값', '#{y}'],
        ]}
      />
      <Row label="종류">
        <span className="muted small">{defText(d, doc)}</span>
      </Row>
      {d.type === 'free' && (
        <>
          <Row label="x">
            <NumIn value={o.x} step={0.1} onCommit={(x) => x != null && upd((p) => (p.x = x), 'x')} />
          </Row>
          <Row label="y">
            <NumIn value={o.y} step={0.1} onCommit={(y) => y != null && upd((p) => (p.y = y), 'y')} />
          </Row>
        </>
      )}
      {d.type === 'on' && (
        <Row label={onGraph ? 'x' : d.id.startsWith('axis') ? '좌표' : findObj(doc, d.id)?.kind === 'circle' ? '각(rad)' : 't'}>
          <NumIn value={d.t} step={0.1} onCommit={(t) => t != null && upd((p) => p.def.type === 'on' && (p.def.t = t), 't')} />
        </Row>
      )}
      {d.type === 'rotate' && (
        <Row label="회전각(°)">
          <NumIn value={d.deg} step={5} onCommit={(t) => t != null && upd((p) => p.def.type === 'rotate' && (p.def.deg = t), 'deg')} />
        </Row>
      )}
      {d.type !== 'free' && (
        <>
          <Row label="현재 위치">
            <span className="muted">
              ({fmt(v.x)}, {fmt(v.y)})
            </span>
          </Row>
          <Row label="">
            <button
              className="small-btn"
              onClick={() =>
                upd((p) => {
                  p.x = v.x;
                  p.y = v.y;
                  p.def = { type: 'free' };
                })
              }
              title="다른 객체와의 연결을 끊고 자유롭게 움직이는 점으로"
            >
              자유점으로 만들기
            </button>
          </Row>
        </>
      )}
      <Row label="점 표시">
        <Segmented
          value={o.dot}
          options={[
            ['none', '없음'],
            ['filled', '● 채움'],
            ['hollow', '○ 빈 점'],
          ]}
          onChange={(x) => upd((p) => (p.dot = x))}
        />
      </Row>
      <Row label="축까지 점선">
        <div className="inline">
          <Check checked={o.projX} onChange={(c) => upd((p) => (p.projX = c))} label="x축" />
          <Check checked={o.projY} onChange={(c) => upd((p) => (p.projY = c))} label="y축" />
        </div>
      </Row>
      {o.projX && (
        <LabelEdit
          value={o.projXLabel}
          onChange={lbl<PointObj>('projXLabel')}
          title="x축 눈금"
          directions={false}
          placeholder="#{x} = 자동 값, 또는 a, \alpha"
          chips={[['자동', '#{x}', true], ['a', 'a', true]]}
        />
      )}
      {o.projY && (
        <LabelEdit
          value={o.projYLabel}
          onChange={lbl<PointObj>('projYLabel')}
          title="y축 눈금"
          directions={false}
          placeholder="#{y} = 자동 값, 또는 f(a)"
          chips={[['자동', '#{y}', true], ['f(a)', 'f(a)', true]]}
        />
      )}
      {(d.type === 'free' || d.type === 'on') && (
        <Row label="작도">
          <div className="chips">
            <button
              type="button"
              onClick={() => {
                const st = useStore.getState();
                const p = newPoint(0, 0, nextPointLabel(st.doc, 'H'), { type: 'foot', p: o.id, line: 'axis-x' });
                update((dd) => dd.objects.push(p));
                setSel([p.id]);
              }}
              title="이 점에서 x축에 내린 수선의 발"
            >
              x축 위 수선의 발
            </button>
            <button
              type="button"
              onClick={() => {
                const st = useStore.getState();
                const p = newPoint(0, 0, nextPointLabel(st.doc), { type: 'reflect', p: o.id, over: 'axis-y' });
                p.label.text = (o.label.text || 'P') + "'";
                update((dd) => dd.objects.push(p));
                setSel([p.id]);
              }}
              title="y축에 대칭인 점"
            >
              y축 대칭점
            </button>
          </div>
        </Row>
      )}
    </>
  );
}

function SegmentEdit({ o, upd, lbl }: { o: SegmentObj; upd: Upd<SegmentObj>; lbl: Lbl }) {
  const doc = useStore((s) => s.doc);
  const res = resolve(doc);
  const a = res.pts.get(o.a);
  const b = res.pts.get(o.b);
  const len = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  const slope = a && b && Math.abs(b.x - a.x) > 1e-12 ? (b.y - a.y) / (b.x - a.x) : null;
  return (
    <>
      <Row label="종류">
        <Segmented
          value={o.mode}
          options={[
            ['segment', '선분'],
            ['line', '직선'],
            ['ray', '반직선'],
          ]}
          onChange={(v) => upd((s) => (s.mode = v))}
        />
      </Row>
      <StrokeEdit value={o.stroke} onChange={(fn) => upd((s) => fn(s.stroke), 'stroke')} />
      <Row label="같은 길이 표시">
        <Segmented
          value={o.ticks}
          options={[
            [0, '없음'],
            [1, '|'],
            [2, '||'],
            [3, '|||'],
          ]}
          onChange={(v) => upd((s) => (s.ticks = v))}
        />
      </Row>
      <LabelEdit
        value={o.label}
        onChange={lbl<SegmentObj>('label')}
        title="길이/라벨"
        placeholder="예: 3, a, #{len}"
        chips={[['길이 자동', '#{len}', true]]}
      />
      {o.mode === 'segment' && <Measure label="길이" value={len} />}
      <Measure label="기울기" value={slope} />
    </>
  );
}

function CircleEdit({ o, upd, lbl }: { o: CircleObj; upd: Upd<CircleObj>; lbl: Lbl }) {
  const doc = useStore((s) => s.doc);
  const update = useStore((s) => s.update);
  const setSel = useStore((s) => s.setSel);
  const cg = resolve(doc).circles.get(o.id);
  const hasCenterPt = doc.objects.some((p) => p.kind === 'point' && p.def.type === 'center' && p.def.circle === o.id);
  return (
    <>
      <Row label="정의">
        <span className="muted small">
          {o.def === 'radius' ? '중심 + 반지름' : o.def === 'through' ? '중심 + 지나는 점' : o.def === 'circum' ? '세 점의 외접원' : '세 점의 내접원'}
        </span>
      </Row>
      {o.def === 'radius' ? (
        <Row label="반지름">
          <NumIn value={o.r} step={0.1} onCommit={(v) => v != null && v > 0 && upd((c) => (c.r = v), 'r')} />
        </Row>
      ) : (
        <Measure label="반지름" value={cg?.r} />
      )}
      {cg && (o.def === 'circum' || o.def === 'incircle') && (
        <Row label="중심">
          <span className="muted">
            ({fmt(cg.c.x)}, {fmt(cg.c.y)})
          </span>
          {!hasCenterPt && (
            <button
              className="small-btn"
              style={{ marginLeft: 8 }}
              onClick={() => {
                const p = newPoint(cg.c.x, cg.c.y, nextPointLabel(useStore.getState().doc, o.def === 'circum' ? 'O' : 'I'), { type: 'center', circle: o.id });
                p.dot = 'filled';
                update((d) => d.objects.push(p));
                setSel([p.id]);
              }}
            >
              중심점 만들기
            </button>
          )}
        </Row>
      )}
      <StrokeEdit value={o.stroke} onChange={(fn) => upd((c) => fn(c.stroke), 'stroke')} />
      <Row label="호">
        <Check checked={o.arc} onChange={(v) => upd((c) => (c.arc = v))} label="일부만 (호/부채꼴)" />
      </Row>
      {o.arc && (
        <>
          <Row label="시작각(°)">
            <NumIn value={o.start} step={5} onCommit={(v) => v != null && upd((c) => (c.start = v), 'start')} />
          </Row>
          <Row label="끝각(°)">
            <NumIn value={o.end} step={5} onCommit={(v) => v != null && upd((c) => (c.end = v), 'end')} />
          </Row>
          <Row label="부채꼴">
            <Check checked={o.sector} onChange={(v) => upd((c) => (c.sector = v))} label="중심과 연결" />
          </Row>
        </>
      )}
      <Row label="채우기">
        <Segmented value={o.fill} options={FILL_OPTS} onChange={(v) => upd((c) => (c.fill = v))} />
      </Row>
      <LabelEdit value={o.label} onChange={lbl<CircleObj>('label')} chips={[['반지름', 'r=#{r}', true]]} />
    </>
  );
}

function PolygonEdit({ o, upd }: { o: PolygonObj; upd: Upd<PolygonObj> }) {
  const doc = useStore((s) => s.doc);
  const res = resolve(doc);
  const ps = o.pts.map((id) => res.pts.get(id));
  let area: number | null = null;
  if (ps.every(Boolean) && ps.length >= 3) {
    let s = 0;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!;
      const b = ps[(i + 1) % ps.length]!;
      s += a.x * b.y - b.x * a.y;
    }
    area = Math.abs(s) / 2;
  }
  return (
    <>
      <Row label="테두리">
        <Check checked={o.showStroke} onChange={(v) => upd((p) => (p.showStroke = v))} label="선 그리기" />
      </Row>
      {o.showStroke && <StrokeEdit value={o.stroke} onChange={(fn) => upd((p) => fn(p.stroke), 'stroke')} />}
      <Row label="채우기">
        <Segmented value={o.fill} options={FILL_OPTS} onChange={(v) => upd((p) => (p.fill = v))} />
      </Row>
      <Measure label="넓이" value={area} />
    </>
  );
}

function AngleEdit({ o, upd, lbl }: { o: AngleObj; upd: Upd<AngleObj>; lbl: Lbl }) {
  const doc = useStore((s) => s.doc);
  const res = resolve(doc);
  const a = res.pts.get(o.a);
  const c = res.pts.get(o.o);
  const b = res.pts.get(o.b);
  let deg: number | null = null;
  if (a && b && c) {
    const u = Math.atan2(a.y - c.y, a.x - c.x);
    const v = Math.atan2(b.y - c.y, b.x - c.x);
    deg = Math.abs(((v - u) * 180) / Math.PI) % 360;
    if (deg > 180) deg = 360 - deg;
  }
  return (
    <>
      <Row label="모양">
        <Segmented
          value={o.right ? 'r' : 'a'}
          options={[
            ['a', '호'],
            ['r', '직각 ㄴ'],
          ]}
          onChange={(v) => upd((x) => (x.right = v === 'r'))}
        />
      </Row>
      <Row label="크기(px)">
        <NumIn value={o.radius} step={0.5} onCommit={(v) => v != null && v > 0 && upd((x) => (x.radius = v), 'radius')} />
      </Row>
      {!o.right && (
        <Row label="호 개수">
          <Segmented
            value={o.count}
            options={[
              [1, '1'],
              [2, '2'],
              [3, '3'],
            ]}
            onChange={(v) => upd((x) => (x.count = v))}
          />
        </Row>
      )}
      <Row label="채우기">
        <Check checked={o.fill} onChange={(v) => upd((x) => (x.fill = v))} label="회색으로 칠하기" />
      </Row>
      <LabelEdit
        value={o.label}
        onChange={lbl<AngleObj>('label')}
        placeholder="예: \theta, \alpha, #{deg}°"
        chips={[
          ['θ', '\\theta', true],
          ['α', '\\alpha', true],
          ['각도 자동', '#{deg}°', true],
        ]}
      />
      <Measure label="각도(°)" value={deg} />
    </>
  );
}

function ExprError({ src, v }: { src: string; v: string }) {
  const c = useMemo(() => compileFn(src, v), [src, v]);
  if (!c.err) return null;
  return <div className="err">{c.err}</div>;
}

function GraphEdit({ o, upd, lbl }: { o: GraphObj; upd: Upd<GraphObj>; lbl: Lbl }) {
  const doc = useStore((s) => s.doc);
  const update = useStore((s) => s.update);
  const setSel = useStore((s) => s.setSel);
  const info = resolve(doc).graphs.get(o.id);
  return (
    <>
      <Row label="종류">
        <Segmented
          value={o.type}
          options={[
            ['fx', 'y = f(x)'],
            ['param', '매개변수'],
          ]}
          onChange={(v) => upd((g) => (g.type = v))}
        />
      </Row>
      {o.type === 'fx' ? (
        <>
          <Row label="y =">
            <TextIn mono value={o.expr} autoFocus onChange={(v) => upd((g) => (g.expr = v), 'expr')} placeholder="x^3-3x 또는 \frac{1}{2}x^{2}" />
          </Row>
          <ExprError src={o.expr} v="x" />
        </>
      ) : (
        <>
          <Row label="x(t) =">
            <TextIn mono value={o.exprX} autoFocus onChange={(v) => upd((g) => (g.exprX = v), 'ex')} />
          </Row>
          <ExprError src={o.exprX} v="t" />
          <Row label="y(t) =">
            <TextIn mono value={o.exprY} onChange={(v) => upd((g) => (g.exprY = v), 'ey')} />
          </Row>
          <ExprError src={o.exprY} v="t" />
        </>
      )}
      <Row label={o.type === 'fx' ? 'x 범위' : 't 범위'}>
        <div className="range">
          <NumIn value={o.tMin} step={0.1} onCommit={(v) => v != null && upd((g) => (g.tMin = v), 'tmin')} />
          <span>~</span>
          <NumIn value={o.tMax} step={0.1} onCommit={(v) => v != null && upd((g) => (g.tMax = v), 'tmax')} />
        </div>
      </Row>
      {info?.err && !compileFn(o.type === 'fx' ? o.expr : o.exprX, o.type === 'fx' ? 'x' : 't').err && <div className="warn">{info.err}</div>}
      <Row label="왼쪽 끝 점">
        <Segmented value={o.startDot} options={DOT_OPTS} onChange={(v) => upd((g) => (g.startDot = v))} />
      </Row>
      <Row label="오른쪽 끝 점">
        <Segmented value={o.endDot} options={DOT_OPTS} onChange={(v) => upd((g) => (g.endDot = v))} />
      </Row>
      <StrokeEdit value={o.stroke} onChange={(fn) => upd((g) => fn(g.stroke), 'stroke')} />
      <LabelEdit
        value={o.label}
        onChange={lbl<GraphObj>('label')}
        title="라벨"
        placeholder="예: y=f(x), y=2^{x}"
        directions={o.labelAuto === false}
        chips={[
          ['y=f(x)', 'y=f(x)', true],
          ['식으로', o.type === 'fx' ? exprToLatex(o.expr) : '', true],
        ]}
      />
      <Row label="라벨 위치" hint="자동: 영역 안에서 곡선·축·다른 라벨과 겹치지 않는 곳에 놓습니다. 라벨을 끌면 수동으로 바뀝니다.">
        <Segmented
          value={o.labelAuto === false ? 'manual' : 'auto'}
          options={[
            ['auto', '자동 (겹침 피하기)'],
            ['manual', '수동'],
          ]}
          onChange={(v) => upd((g) => (g.labelAuto = v === 'auto'))}
        />
      </Row>
      {o.labelAuto === false && (
        <Row label="라벨 기준" hint="비워두면 곡선의 끝점에 라벨이 붙습니다">
          <NumIn value={o.labelT} allowEmpty placeholder="끝점" step={0.1} onCommit={(v) => upd((g) => (g.labelT = v), 'lt')} />
        </Row>
      )}
      <Row label="곡선 위에">
        <div className="chips">
          <button
            type="button"
            onClick={() => {
              const t = (o.tMin + o.tMax) / 2;
              const p = newPoint(0, 0, nextPointLabel(useStore.getState().doc, 'P'), { type: 'on', id: o.id, t });
              update((d) => d.objects.push(p));
              setSel([p.id]);
            }}
          >
            점 추가
          </button>
          <button
            type="button"
            onClick={() => {
              const t = (o.tMin + o.tMax) / 2;
              const p = newPoint(0, 0, nextPointLabel(useStore.getState().doc, 'P'), { type: 'on', id: o.id, t });
              const h = helperPoint({ type: 'tangent', p: p.id, obj: o.id });
              const seg = { id: 's' + Math.random().toString(36).slice(2, 9), kind: 'segment' as const, a: p.id, b: h.id, mode: 'line' as const, stroke: { style: 'solid' as const, width: 1 }, label: { text: '', dx: 0, dy: -9 }, ticks: 0 };
              update((d) => d.objects.push(p, h, seg));
              setSel([p.id]);
            }}
          >
            접점 + 접선 추가
          </button>
        </div>
      </Row>
    </>
  );
}

function RegionEdit({ o, upd }: { o: RegionObj; upd: Upd<RegionObj> }) {
  const doc = useStore((s) => s.doc);
  const toast = useStore((s) => s.showToast);
  const graphs = doc.objects.filter((g) => g.kind === 'graph' && g.type === 'fx') as GraphObj[];
  const pick = (field: 'upper' | 'lower') =>
    graphs.length > 0 && (
      <select
        className="pick"
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (v) upd((r) => (r[field] = v));
        }}
      >
        <option value="">그래프에서…</option>
        {graphs.map((g) => (
          <option key={g.id} value={g.expr}>
            y = {g.expr}
          </option>
        ))}
        <option value="0">y = 0 (x축)</option>
      </select>
    );
  return (
    <>
      <Row label="방식">
        <Segmented
          value={o.mode}
          options={[
            ['seed', '클릭한 영역'],
            ['between', '두 곡선 사이'],
          ]}
          onChange={(v) => upd((r) => (r.mode = v))}
        />
      </Row>
      {o.mode === 'seed' ? (
        <>
          <p className="note">선으로 둘러싸인 영역을 자동으로 찾아 칠합니다. 도형을 움직이면 따라 바뀝니다. 영역을 끌어 다른 칸으로 옮길 수 있습니다.</p>
          <Row label="좌표축 경계" hint="칠할 때 자동으로 정해집니다. 자동: 축을 무시하고 채워 보다가 영역이 밖으로 새면 축을 경계로 사용">
            <Segmented
              value={o.axisWalls ?? 'auto'}
              options={[
                ['auto', '자동'],
                ['on', '경계로'],
                ['off', '무시'],
              ]}
              onChange={(v) => upd((r) => (r.axisWalls = v))}
            />
          </Row>
          <Row label="기준점 x">
            <NumIn value={o.seedX} step={0.1} onCommit={(v) => v != null && upd((r) => (r.seedX = v), 'sx')} />
          </Row>
          <Row label="기준점 y">
            <NumIn value={o.seedY} step={0.1} onCommit={(v) => v != null && upd((r) => (r.seedY = v), 'sy')} />
          </Row>
        </>
      ) : (
        <>
          <Row label="위쪽 y =">
            <div className="expr-pick">
              <TextIn mono value={o.upper} autoFocus onChange={(v) => upd((r) => (r.upper = v), 'up')} />
              {pick('upper')}
            </div>
          </Row>
          <ExprError src={o.upper} v="x" />
          <Row label="아래쪽 y =">
            <div className="expr-pick">
              <TextIn mono value={o.lower} onChange={(v) => upd((r) => (r.lower = v), 'lo')} />
              {pick('lower')}
            </div>
          </Row>
          <ExprError src={o.lower} v="x" />
          <Row label="x 범위">
            <div className="range">
              <NumIn value={o.xMin} step={0.1} onCommit={(v) => v != null && upd((r) => (r.xMin = v), 'xmin')} />
              <span>~</span>
              <NumIn value={o.xMax} step={0.1} onCommit={(v) => v != null && upd((r) => (r.xMax = v), 'xmax')} />
            </div>
          </Row>
          <Row label="">
            <button className="small-btn" onClick={() => (autoRange(o.id) ? toast('교점으로 범위를 맞췄습니다') : toast('두 곡선의 교점을 2개 이상 찾지 못했습니다'))}>
              교점으로 범위 자동
            </button>
          </Row>
        </>
      )}
      <Row label="채우기">
        <Segmented value={o.fill} options={FILL_OPTS.filter((f) => f[0] !== 'none')} onChange={(v) => upd((r) => (r.fill = v))} />
      </Row>
    </>
  );
}

function ObjectList() {
  const doc = useStore((s) => s.doc);
  const sel = useStore((s) => s.sel);
  const setSel = useStore((s) => s.setSel);
  const update = useStore((s) => s.update);
  const showHelpers = false;
  const move = (id: Id, dir: -1 | 1) =>
    update((d) => {
      const i = d.objects.findIndex((o) => o.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.objects.length) return;
      [d.objects[i], d.objects[j]] = [d.objects[j], d.objects[i]];
    });
  const isHelper = (o: Obj) => o.kind === 'point' && o.hidden && o.def.type !== 'free' && !o.label.text;
  const list = doc.objects.filter((o) => showHelpers || !isHelper(o));
  return (
    <Section title={`객체 목록 (${list.length})`}>
      <ul className="obj-list">
        {list.map((o) => (
          <li
            key={o.id}
            className={(sel.includes(o.id) ? 'on' : '') + (o.hidden ? ' hidden' : '')}
            onClick={(e) => setSel(e.shiftKey ? (sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id]) : [o.id])}
          >
            <button
              className="eye"
              title={o.hidden ? '보이기' : '숨기기'}
              onClick={(e) => {
                e.stopPropagation();
                update((d) => {
                  const x = findObj(d, o.id);
                  if (x) x.hidden = !x.hidden;
                });
              }}
            >
              {o.hidden ? '◌' : '●'}
            </button>
            <span className="kind">{KIND_NAME[o.kind]}</span>
            <span className="name">{objTitle(o, doc)}</span>
            <span className="ord">
              <button title="뒤로" onClick={(e) => (e.stopPropagation(), move(o.id, -1))}>
                ▲
              </button>
              <button title="앞으로" onClick={(e) => (e.stopPropagation(), move(o.id, 1))}>
                ▼
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export { Select };
