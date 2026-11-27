import { useEffect, useState } from 'react';
import { useStore } from './store';
import { TopBar } from './components/TopBar';
import { Toolbar } from './components/Toolbar';
import { Canvas } from './components/Canvas';
import { PropsPanel } from './components/PropsPanel';
import { DocPanel, HelpPanel } from './components/DocPanel';
import { exportSizeMm } from './export';
import type { Vec } from './math/geom';
import { fmt } from './components/fields';

const SNAP_NAME: Record<string, string> = {
  point: '점', intersection: '교점', graph: '곡선 위', curve: '도형 위', grid: '격자', free: '',
};

export function App() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const doc = useStore((s) => s.doc);
  const toast = useStore((s) => s.toast);
  const [cur, setCur] = useState<{ w: Vec | null; k: string | null }>({ w: null, k: null });
  const [sizeMm, setSizeMm] = useState<{ w: number; h: number } | null>(null);
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSizeMm(exportSizeMm()), 60);
    return () => clearTimeout(t);
  }, [doc]);

  useEffect(() => {
    if (!toast) return;
    setToastVisible(true);
    const t = setTimeout(() => setToastVisible(false), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div className="app">
      <TopBar />
      <div className="main">
        <Toolbar />
        <Canvas onCursor={(w, k) => setCur({ w, k })} />
        <aside className="side">
          <div className="tabs">
            <button className={tab === 'props' ? 'on' : ''} onClick={() => setTab('props')}>
              속성
            </button>
            <button className={tab === 'doc' ? 'on' : ''} onClick={() => setTab('doc')}>
              문서 설정
            </button>
            <button className={tab === 'help' ? 'on' : ''} onClick={() => setTab('help')}>
              도움말
            </button>
          </div>
          <div className="side-body">
            {tab === 'props' && <PropsPanel />}
            {tab === 'doc' && <DocPanel />}
            {tab === 'help' && <HelpPanel />}
          </div>
        </aside>
      </div>
      <footer className="status">
        <span>{cur.w ? `x = ${fmt(cur.w.x)}, y = ${fmt(cur.w.y)}` : ' '}</span>
        {cur.k && SNAP_NAME[cur.k] && <span className={'snap-tag ' + cur.k}>{SNAP_NAME[cur.k]}</span>}
        <span className="spacer" />
        <span>{sizeMm ? `출력 크기 ${sizeMm.w.toFixed(1)} × ${sizeMm.h.toFixed(1)} mm` : ''}</span>
        <span>객체 {doc.objects.length}개</span>
      </footer>
      {toast && <div className={'toast' + (toastVisible ? ' show' : '')}>{toast.msg}</div>}
    </div>
  );
}
