import type { ReactNode } from 'react';
import { useStore, type Tool } from '../store';
import { addBetweenRegion, addGraph } from '../actions';

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const Dot = ({ x, y, r = 1.6 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="currentColor" stroke="none" />;

interface T {
  id: Tool;
  name: string;
  key?: string;
  icon: ReactNode;
}

const BASIC: T[] = [
  { id: 'select', name: '선택/이동', key: 'V', icon: <I><path d="M5 3l12 9-5.5 1L9 19z" /></I> },
  { id: 'point', name: '점', key: 'P', icon: <I><Dot x={12} y={12} r={2.6} /></I> },
  { id: 'segment', name: '선분', key: 'S', icon: <I><path d="M5 18L19 6" /><Dot x={5} y={18} /><Dot x={19} y={6} /></I> },
  { id: 'line', name: '직선', key: 'L', icon: <I><path d="M2 21L22 3" /><Dot x={8} y={15.6} /><Dot x={16} y={8.4} /></I> },
  { id: 'ray', name: '반직선', key: 'R', icon: <I><path d="M5 18L22 3" /><Dot x={5} y={18} /></I> },
  { id: 'circle', name: '원 (중심 → 반지름/지나는 점)', key: 'C', icon: <I><circle cx="12" cy="12" r="8" /><Dot x={12} y={12} r={1.3} /></I> },
  { id: 'polygon', name: '다각형', key: 'G', icon: <I><path d="M5 18L9 5l10 4-2 9z" /></I> },
  { id: 'text', name: '글자', key: 'T', icon: <I><path d="M6 6h12M12 6v13" /></I> },
];

const MARK: T[] = [
  { id: 'angle', name: '각 표시', key: 'A', icon: <I><path d="M4 19h16M4 19L15 5" /><path d="M10 19a6 6 0 0 0-2.3-4.7" /></I> },
  { id: 'right', name: '직각 표시', key: 'Q', icon: <I><path d="M5 4v15h15" /><path d="M5 13h6v6" /></I> },
  {
    id: 'fill',
    name: '영역 칠하기 (닫힌 영역 클릭)',
    key: 'H',
    icon: (
      <I>
        <path d="M4 18c4 0 5-10 8-10s4 10 8 10z" fill="currentColor" fillOpacity="0.3" />
      </I>
    ),
  },
];

const CONSTRUCT: T[] = [
  { id: 'midpoint', name: '중점', key: 'M', icon: <I><path d="M4 18L20 6" /><Dot x={4} y={18} r={1.3} /><Dot x={20} y={6} r={1.3} /><Dot x={12} y={12} r={2.4} /></I> },
  { id: 'foot', name: '수선의 발', icon: <I><path d="M3 19h18M12 5v14" /><Dot x={12} y={5} /><path d="M12 15h3v4" strokeWidth="1.2" /></I> },
  { id: 'perp', name: '수선 (점을 지나고 직선에 수직)', key: 'K', icon: <I><path d="M3 17h18M12 3v18" /><path d="M12 13h4v4" strokeWidth="1.2" /></I> },
  { id: 'parallel', name: '평행선', icon: <I><path d="M3 9L21 5M3 19L21 15" /></I> },
  { id: 'perpbis', name: '수직이등분선', icon: <I><path d="M4 16h16M12 3v18" /><Dot x={4} y={16} r={1.4} /><Dot x={20} y={16} r={1.4} /></I> },
  { id: 'anglebis', name: '각의 이등분선', icon: <I><path d="M4 19h16M4 19L14 4M4 19l16-8" /></I> },
  { id: 'tangent', name: '접선', icon: <I><circle cx="10" cy="13" r="6" /><path d="M2 5l18 4" /><Dot x={11.2} y={7.1} r={1.4} /></I> },
  { id: 'circum', name: '외접원 (세 점)', key: 'O', icon: <I><circle cx="12" cy="12" r="9" /><path d="M12 3L4.5 16.5h15z" strokeWidth="1.2" /></I> },
  { id: 'incircle', name: '내접원 (세 점)', icon: <I><path d="M12 3L2.5 19.5h19z" /><circle cx="12" cy="14" r="4.6" strokeWidth="1.2" /></I> },
  { id: 'reflect', name: '대칭점 (직선 또는 점에 대해)', icon: <I><path d="M12 3v18" strokeDasharray="2 2" /><Dot x={6} y={9} /><Dot x={18} y={9} /></I> },
  { id: 'regular', name: '정다각형 (한 변)', icon: <I><path d="M12 3l8.5 6.2-3.2 10H6.7L3.5 9.2z" /></I> },
];

const STATS: T[] = [
  {
    id: 'bag',
    name: '주머니와 공',
    icon: (
      <I>
        <path d="M9.5 6.5C6 8 4 11 4 14.5 4 18.5 7.5 21 12 21s8-2.5 8-6.5C20 11 18 8 14.5 6.5" />
        <path d="M9.5 6.5L8.5 3.5h7l-1 3" />
        <circle cx="10" cy="14" r="2" />
        <circle cx="14.5" cy="16" r="2" />
      </I>
    ),
  },
  { id: 'box', name: '상자와 공', icon: <I><path d="M3 9h14v11H3zM3 9l4-4h14l-4 4M17 20l4-4V5" /><circle cx="8" cy="15" r="2" /><circle cx="12.5" cy="15" r="2" /></I> },
  { id: 'cards', name: '카드 배열', icon: <I><rect x="3" y="5" width="7" height="10" rx="1" /><rect x="13" y="5" width="7" height="10" rx="1" /><path d="M6.5 21v-4M16.5 21v-4" /></I> },
  { id: 'dice', name: '주사위', icon: <I><rect x="4" y="4" width="16" height="16" rx="3" /><Dot x={8.5} y={8.5} r={1.4} /><Dot x={12} y={12} r={1.4} /><Dot x={15.5} y={15.5} r={1.4} /></I> },
  { id: 'roundtable', name: '원탁과 의자', icon: <I><circle cx="12" cy="12" r="5" /><circle cx="12" cy="3.5" r="1.7" /><circle cx="12" cy="20.5" r="1.7" /><circle cx="4" cy="8" r="1.7" /><circle cx="20" cy="8" r="1.7" /><circle cx="4" cy="16" r="1.7" /><circle cx="20" cy="16" r="1.7" /></I> },
  { id: 'roads', name: '도로망 (최단 경로)', icon: <I><path d="M3 4h18M3 10h18M3 16h18M3 4v12M9 4v12M15 4v12M21 4v12" strokeWidth="1.2" /><Dot x={3} y={16} /><Dot x={21} y={4} /></I> },
  { id: 'datatable', name: '표 (확률분포표)', icon: <I><rect x="3" y="7" width="18" height="10" /><path d="M3 12h18M8 7v10M13 7v10M17 7v10" strokeWidth="1.2" /></I> },
];

function Group({ title, tools }: { title: string; tools: T[] }) {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  return (
    <>
      <div className="tb-title">{title}</div>
      <div className="tb-grid">
        {tools.map((t) => (
          <button key={t.id} className={tool === t.id ? 'tool on' : 'tool'} onClick={() => setTool(t.id)} title={t.name + (t.key ? ` (${t.key})` : '')}>
            {t.icon}
            {t.key && <span>{t.key}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

export function Toolbar() {
  return (
    <nav className="toolbar">
      <Group title="기본" tools={BASIC} />
      <Group title="표시" tools={MARK} />
      <div className="tb-grid">
        <button className="tool" onClick={addGraph} title="함수 그래프 추가 (F)">
          <I>
            <path d="M3 19c3 0 4-12 9-12s5 8 9 8" />
          </I>
          <span>f(x)</span>
        </button>
        <button className="tool" onClick={addBetweenRegion} title="두 곡선 사이 칠하기 (식으로 지정)">
          <I>
            <path d="M3 16c4 0 6-10 9-10s5 10 9 10" />
            <path d="M3 19h18" />
            <path d="M8 13v6M12 7v12M16 12v7" strokeWidth="1" />
          </I>
          <span>사이</span>
        </button>
      </div>
      <Group title="작도" tools={CONSTRUCT} />
      <Group title="확률과 통계" tools={STATS} />
    </nav>
  );
}
