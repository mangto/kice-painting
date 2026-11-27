import { useState } from 'react';
import { useStore } from '../store';
import { defaultStyle, FONT_PRESETS } from '../defaults';
import type { Label, Settings, Style } from '../types';
import { Check, LabelEdit, NumIn, Row, Section } from './fields';
import { fitFrameToContent, fitWidthMm } from '../actions';

export function DocPanel() {
  const s = useStore((st) => st.doc.settings);
  const update = useStore((st) => st.update);
  const requestFit = useStore((st) => st.requestFit);
  const toast = useStore((st) => st.showToast);
  const [targetMm, setTargetMm] = useState(50);
  const set = (fn: (s: Settings) => void, key?: string) => update((d) => fn(d.settings), key ? 'set-' + key : undefined);
  const sty = (fn: (s: Style) => void, key?: string) => set((x) => fn(x.style), key);
  const axLbl = (field: 'xLabel' | 'yLabel' | 'oLabel') => (fn: (l: Label) => void, key?: string) =>
    set((x) => fn(x.axes[field]), key ? field + key : undefined);
  const preset = FONT_PRESETS.find((f) => f.value === s.style.fontFamily);

  return (
    <div className="props">
      <Section title="표시 범위 (좌표축 길이)">
        <Row label="x 범위">
          <div className="range">
            <NumIn value={s.xmin} step={0.5} onCommit={(v) => v != null && v < s.xmax && set((x) => (x.xmin = v), 'xmin')} />
            <span>~</span>
            <NumIn value={s.xmax} step={0.5} onCommit={(v) => v != null && v > s.xmin && set((x) => (x.xmax = v), 'xmax')} />
          </div>
        </Row>
        <Row label="y 범위">
          <div className="range">
            <NumIn value={s.ymin} step={0.5} onCommit={(v) => v != null && v < s.ymax && set((x) => (x.ymin = v), 'ymin')} />
            <span>~</span>
            <NumIn value={s.ymax} step={0.5} onCommit={(v) => v != null && v > s.ymin && set((x) => (x.ymax = v), 'ymax')} />
          </div>
        </Row>
        <Row label="1 단위 길이" hint="1 단위당 길이 (px, 96dpi 기준 — 10px ≈ 2.6mm)">
          <div className="range">
            <label className="mini">
              x <NumIn value={s.sx} step={1} onCommit={(v) => v != null && v > 0 && set((x) => (x.sx = v), 'sx')} />
            </label>
            <label className="mini">
              y <NumIn value={s.sy} step={1} onCommit={(v) => v != null && v > 0 && set((x) => (x.sy = v), 'sy')} />
            </label>
          </div>
        </Row>
        <Row label="가로 폭 맞춤" hint="내보낼 그림의 가로 폭을 mm 로 맞춥니다 (글자 크기는 그대로)">
          <div className="range">
            <NumIn value={targetMm} step={5} onCommit={(v) => v != null && v > 5 && setTargetMm(v)} />
            <span>mm</span>
            <button className="small-btn" onClick={() => (fitWidthMm(targetMm) ? toast(`가로 ${targetMm}mm 에 맞췄습니다`) : toast('맞출 수 없습니다'))}>
              적용
            </button>
          </div>
        </Row>
        <Row label="">
          <div className="chips">
            <button type="button" onClick={() => (fitFrameToContent() ? toast('범위를 내용에 맞췄습니다') : toast('맞출 내용이 없습니다'))}>
              범위를 내용에 맞추기
            </button>
            <button type="button" onClick={requestFit}>
              화면에 맞추기
            </button>
          </div>
        </Row>
        <p className="note">캔버스의 점선 테두리(또는 모서리 네모)를 끌어서 범위를 바로 바꿀 수 있습니다. 축 이름과 함수 라벨은 이 테두리 안에 들어가도록 자동으로 배치됩니다.</p>
      </Section>

      <Section title="좌표축">
        <Row label="표시">
          <div className="inline">
            <Check checked={s.axes.show} onChange={(v) => set((x) => (x.axes.show = v))} label="좌표축" />
            <Check checked={s.axes.arrows} onChange={(v) => set((x) => (x.axes.arrows = v))} label="화살표" />
            <Check checked={s.axes.showO} onChange={(v) => set((x) => (x.axes.showO = v))} label="원점 O" />
          </div>
        </Row>
        <LabelEdit value={s.axes.xLabel} onChange={axLbl('xLabel')} title="x축 이름" directions={false} />
        <LabelEdit value={s.axes.yLabel} onChange={axLbl('yLabel')} title="y축 이름" directions={false} />
        <LabelEdit value={s.axes.oLabel} onChange={axLbl('oLabel')} title="원점 이름" directions={false} />
      </Section>

      <Section title="격자 (화면에만 표시)">
        <Row label="격자">
          <div className="inline">
            <Check checked={s.grid.show} onChange={(v) => set((x) => (x.grid.show = v))} label="보이기" />
            <Check checked={s.grid.snap} onChange={(v) => set((x) => (x.grid.snap = v))} label="스냅" />
          </div>
        </Row>
        <Row label="간격">
          <NumIn value={s.grid.step} step={0.25} onCommit={(v) => v != null && v > 0 && set((x) => (x.grid.step = v), 'step')} />
        </Row>
      </Section>

      <Section title="글자">
        <Row label="글꼴">
          <select value={preset ? preset.value : '__custom'} onChange={(e) => e.target.value !== '__custom' && sty((x) => (x.fontFamily = e.target.value))}>
            {FONT_PRESETS.map((f) => (
              <option key={f.name} value={f.value}>
                {f.name}
              </option>
            ))}
            {!preset && <option value="__custom">사용자 지정</option>}
          </select>
        </Row>
        <Row label="글자 크기(px)" hint="12px = 9pt">
          <NumIn value={s.style.fontSize} step={0.5} onCommit={(v) => v != null && v > 3 && sty((x) => (x.fontSize = v), 'fs')} />
        </Row>
        <Row label="대문자" hint="켜면 수식 속 대문자(점 이름)를 평가원처럼 정체로, 끄면 LaTeX 와 똑같이 이탤릭">
          <Check checked={s.style.uprightCaps} onChange={(v) => sty((x) => (x.uprightCaps = v))} label="정체 (평가원식) — 끄면 LaTeX 그대로" />
        </Row>
      </Section>

      <Section title="선과 칠">
        <Row label="곡선 굵기">
          <NumIn value={s.style.curveWidth} step={0.05} onCommit={(v) => v != null && v > 0 && sty((x) => (x.curveWidth = v), 'cw')} />
        </Row>
        <Row label="직선 굵기">
          <NumIn value={s.style.lineWidth} step={0.05} onCommit={(v) => v != null && v > 0 && sty((x) => (x.lineWidth = v), 'lw')} />
        </Row>
        <Row label="축 굵기">
          <NumIn value={s.style.axisWidth} step={0.05} onCommit={(v) => v != null && v > 0 && sty((x) => (x.axisWidth = v), 'aw')} />
        </Row>
        <Row label="보조 점선 굵기">
          <NumIn value={s.style.auxWidth} step={0.05} onCommit={(v) => v != null && v > 0 && sty((x) => (x.auxWidth = v), 'xw')} />
        </Row>
        <Row label="점 반지름">
          <NumIn value={s.style.dotRadius} step={0.1} onCommit={(v) => v != null && v > 0 && sty((x) => (x.dotRadius = v), 'dr')} />
        </Row>
        <Row label="축 색">
          <input type="color" value={s.style.axisColor} onChange={(e) => sty((x) => (x.axisColor = e.target.value), 'ac')} />
        </Row>
        <Row label="칠하기 색">
          <input type="color" value={s.style.fillColor} onChange={(e) => sty((x) => (x.fillColor = e.target.value), 'fc')} />
        </Row>
        <Row label="선·글자 색">
          <input type="color" value={s.style.color} onChange={(e) => sty((x) => (x.color = e.target.value), 'cc')} />
        </Row>
        <Row label="">
          <button
            className="small-btn"
            onClick={() =>
              sty((x) => {
                const d = defaultStyle();
                Object.assign(x, { ...d, fontFamily: x.fontFamily });
              })
            }
          >
            평가원 기본 스타일로 되돌리기
          </button>
        </Row>
      </Section>
    </div>
  );
}

export function HelpPanel() {
  return (
    <div className="props help">
      <Section title="라벨 수식 (LaTeX 문법)">
        <p>
          라벨 전체가 LaTeX 수식입니다. <code>$…$</code>를 쓰면 LaTeX 문서처럼 $ 밖은 일반 글자, 안은 수식이 됩니다. 평가원식으로 대문자(점 이름)는 정체로
          나오며, <b>문서 설정 → 글자</b>에서 끄면 LaTeX 그대로 이탤릭이 됩니다.
        </p>
        <table>
          <tbody>
            <tr><td><code>a_{'{n+1}'}</code>, <code>x^{'{2}'}</code>, <code>f'(x)</code></td><td>첨자, 프라임</td></tr>
            <tr><td><code>\frac{'{1}{2}'}</code>, <code>\dfrac</code>, <code>\binom{'{n}{k}'}</code></td><td>분수, 이항계수</td></tr>
            <tr><td><code>\sqrt{'{3}'}</code>, <code>\sqrt[3]{'{x}'}</code></td><td>제곱근, 거듭제곱근</td></tr>
            <tr><td><code>\left( \frac{'{a}{b}'} \right)</code></td><td>늘어나는 괄호 ( [ {'{'} | ⟨</td></tr>
            <tr><td><code>\overline{'{AB}'}</code>, <code>\overrightarrow{'{AB}'}</code></td><td>선분, 벡터</td></tr>
            <tr><td><code>\vec{'{a}'}</code> <code>\hat</code> <code>\bar</code> <code>\dot</code> <code>\tilde</code></td><td>악센트</td></tr>
            <tr><td><code>\lim_{'{x \\to 0}'}</code>, <code>\sum_{'{k=1}'}^{'{n}'}</code>, <code>\int_a^b</code></td><td>극한, 합, 적분</td></tr>
            <tr><td><code>\text{'{점 }'}</code>, <code>\mathrm{'{H}'}</code>, <code>\mathbf</code>, <code>\mathbb{'{R}'}</code></td><td>글꼴</td></tr>
            <tr><td><code>\begin{'{cases}'} x &amp; (x\ge0) \\ -x &amp; (x&lt;0) \end{'{cases}'}</code></td><td>경우 나누기, 행렬(pmatrix…)</td></tr>
            <tr><td><code>\theta \alpha \pi \le \ne \angle \triangle \therefore</code></td><td>기호</td></tr>
            <tr><td><code>\, \; \quad</code>, <code>\\</code></td><td>간격, 줄바꿈</td></tr>
          </tbody>
        </table>
      </Section>
      <Section title="자동으로 바뀌는 숫자 #{…}">
        <p>라벨 안에 <code>#{'{식}'}</code>을 쓰면 계산값이 들어가고, 점을 움직이면 같이 바뀝니다. 정수·분수·근호·π 꼴은 자동으로 알아봅니다.</p>
        <table>
          <tbody>
            <tr><td><code>#{'{x}'}</code>, <code>#{'{y}'}</code></td><td>점 라벨·축 눈금: 그 점의 좌표</td></tr>
            <tr><td><code>#{'{len}'}</code></td><td>선분 라벨: 길이</td></tr>
            <tr><td><code>#{'{deg}'}°</code></td><td>각 표시 라벨: 각의 크기</td></tr>
            <tr><td><code>#{'{r}'}</code></td><td>원 라벨: 반지름</td></tr>
            <tr><td><code>#{'{A.x}'}</code>, <code>#{'{dist(A,B)}'}</code></td><td>이름이 A, B인 점 이용</td></tr>
            <tr><td><code>slope(A,B)</code>, <code>angle(A,B,C)</code>, <code>area(A,B,C)</code></td><td>기울기, 각(°), 넓이</td></tr>
            <tr><td><code>#{'{f(2)}'}</code></td><td>라벨이 y=f(x)인 그래프의 함숫값</td></tr>
            <tr><td><code>#{'{x:2}'}</code></td><td>소수 둘째 자리까지</td></tr>
          </tbody>
        </table>
      </Section>
      <Section title="작도 (점이 움직이면 따라 움직임)">
        <p>
          교점이나 곡선 위에 찍은 점, 그리고 작도 도구로 만든 점·선·원은 처음 고른 점에 묶여 있습니다. 바탕 점을 끌면 모두 따라 움직입니다. 연결을 끊으려면 점 속성에서{' '}
          <b>자유점으로 만들기</b>를 누르세요.
        </p>
        <p>도구: 중점, 수선의 발, 수선, 평행선, 수직이등분선, 각의 이등분선, 접선, 외접원, 내접원, 대칭점, 정다각형. 원 도구로 기존 점을 두 번째로 고르면 그 점을 지나는 원이 됩니다.</p>
      </Section>
      <Section title="확률과 통계 그림">
        <table>
          <tbody>
            <tr><td>주머니 · 상자</td><td>공 글자는 쉼표로 구분, 공마다 회색/흰 공/검은 공. 이름(A, B)은 끌어서 위치 조정</td></tr>
            <tr><td>카드 배열</td><td>행×열, 카드 글자(쉼표 구분, 비우면 빈 카드), 열 이름 ‘1번째\자리’, 행 이름 ‘제1행’ + 화살표</td></tr>
            <tr><td>주사위</td><td>눈 1~6, 한 면/입체</td></tr>
            <tr><td>원탁</td><td>의자 수·모양, 자리 글자(A, B, …), 첫 자리 각도</td></tr>
            <tr><td>도로망</td><td>지점 <code>A(0,0), B(4,3)</code>, 지울 도로 <code>(1,1)-(2,1)</code></td></tr>
            <tr><td>표</td><td>한 줄이 한 행, <code>&amp;</code>로 칸 구분 (확률분포표·정규분포표 버튼)</td></tr>
          </tbody>
        </table>
        <p>도구를 고른 뒤 놓을 곳을 클릭하고, 오른쪽 속성 패널에서 내용을 고치세요. 정규분포 곡선은 함수 <code>exp(-x^2/2)</code>와 ‘두 곡선 사이’ 칠하기로 그립니다 (예시 참고).</p>
      </Section>
      <Section title="함수식 (LaTeX도 가능)">
        <table>
          <tbody>
            <tr><td><code>x^3-3x+1</code>, <code>\frac{'{1}{2}'}x^{'{2}'}</code></td><td>다항식</td></tr>
            <tr><td><code>2^x</code>, <code>e^{'{-x}'}</code></td><td>지수함수</td></tr>
            <tr><td><code>log_2(x)</code>, <code>\log_{'{2}'}(x+1)</code>, <code>\ln x</code></td><td>로그 (log는 상용로그)</td></tr>
            <tr><td><code>sin(x)</code>, <code>\cos 2x</code></td><td>삼각함수 (라디안)</td></tr>
            <tr><td><code>|x-1|</code>, <code>\sqrt{'{x}'}</code>, <code>\sqrt[3]{'{x}'}</code></td><td>절댓값, 근호</td></tr>
          </tbody>
        </table>
        <p>숫자 칸에는 <code>sqrt(3)</code>, <code>pi/3</code> 같은 식을 쓸 수 있습니다.</p>
      </Section>
      <Section title="단축키">
        <table>
          <tbody>
            <tr><td>V P S L R C G T</td><td>선택 · 점 · 선분 · 직선 · 반직선 · 원 · 다각형 · 글자</td></tr>
            <tr><td>A Q H</td><td>각 · 직각 · 영역 칠하기</td></tr>
            <tr><td>M K O</td><td>중점 · 수선 · 외접원</td></tr>
            <tr><td>F</td><td>함수 그래프 추가</td></tr>
            <tr><td>Ctrl+C / X / V / D</td><td>복사 / 잘라내기 / 붙여넣기 / 복제</td></tr>
            <tr><td>Ctrl+Z / Ctrl+Y</td><td>실행 취소 / 다시 실행</td></tr>
            <tr><td>Ctrl+S</td><td>프로젝트 저장</td></tr>
            <tr><td>Ctrl+A</td><td>모두 선택</td></tr>
            <tr><td>빈 곳 드래그</td><td>상자 선택 (Shift: 추가)</td></tr>
            <tr><td>Shift (선 그리기)</td><td>15° 단위로 고정</td></tr>
            <tr><td>방향키 (Shift)</td><td>선택 이동 0.1 (1) 단위</td></tr>
            <tr><td>Alt + 클릭/드래그</td><td>스냅 끄기</td></tr>
            <tr><td>스페이스 / 휠 클릭 / 우클릭 드래그</td><td>화면 이동</td></tr>
            <tr><td>Esc</td><td>작업 취소 · 선택 도구로</td></tr>
          </tbody>
        </table>
      </Section>
      <Section title="한글(HWP)에 넣기">
        <p>
          <b>PNG 저장</b>한 파일을 한글의 <i>입력 → 그림</i>으로 넣으면 파일에 기록된 해상도(DPI) 덕분에 화면에서 본 크기 그대로 들어갑니다. <b>PNG 복사</b> 후
          붙여넣기는 빠르지만 크기가 커질 수 있으니 개체 속성에서 크기를 조정하세요.
        </p>
        <p>인쇄용 벡터가 필요하면 <b>PDF</b>(인쇄 대화상자에서 ‘PDF로 저장’) 또는 <b>SVG</b>를 사용하세요.</p>
      </Section>
    </div>
  );
}
