import { useRef, useState } from 'react';
import { parseDoc, useStore } from '../store';
import { EXAMPLES } from '../examples';
import { emptyDoc } from '../defaults';
import { copyPng, download, exportSvgFile, printPdf, renderPng } from '../export';
import { saveProject } from '../actions';

export function TopBar() {
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const load = useStore((s) => s.load);
  const toast = useStore((s) => s.showToast);
  const [dpi, setDpi] = useState(600);
  const [bg, setBg] = useState<'transparent' | 'white'>('transparent');
  const name = useStore((s) => s.fileName);
  const setName = useStore((s) => s.setFileName);
  const fileRef = useRef<HTMLInputElement>(null);
  const background = bg === 'white' ? '#ffffff' : null;

  const saveJson = saveProject;
  const openJson = async (f: File) => {
    const d = parseDoc(await f.text());
    if (!d) return toast('파일을 읽을 수 없습니다');
    load(d);
    setName(f.name.replace(/\.kice\.json$|\.json$/, ''));
    toast('불러왔습니다');
  };
  const png = async () => {
    const b = await renderPng(dpi, background);
    if (!b) return toast('그릴 내용이 없습니다');
    download(b, `${name}.png`);
    toast(`PNG 저장 (${dpi}dpi)`);
  };
  const copy = async () => {
    try {
      const ok = await copyPng(dpi);
      toast(ok ? `PNG를 클립보드에 복사했습니다 (${dpi}dpi, 흰 배경) — 한글에서 Ctrl+V` : '이 브라우저는 이미지 복사를 지원하지 않습니다');
    } catch (e) {
      toast('복사 실패: ' + (e as Error).message);
    }
  };

  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M3 21V3M3 21h18" stroke="currentColor" strokeWidth="1.6" fill="none" />
          <path d="M5 18c3 0 4-11 7-11s3 7 8 7" stroke="currentColor" strokeWidth="1.8" fill="none" />
        </svg>
        <b>KICE Painting</b>
        <span className="sub">평가원 스타일 수학 그림</span>
      </div>

      <div className="group">
        <button
          onClick={() => {
            if (confirm('새 문서를 만들까요? (현재 문서는 실행 취소로 되돌릴 수 있습니다)')) load(emptyDoc());
          }}
        >
          새 문서
        </button>
        <button onClick={() => fileRef.current?.click()}>열기</button>
        <button onClick={saveJson} title="편집 가능한 프로젝트 파일(.kice.json)로 저장 (Ctrl+S)">
          저장
        </button>
        <select
          value=""
          onChange={(e) => {
            const ex = EXAMPLES.find((x) => x.name === e.target.value);
            if (ex) load(ex.make());
          }}
        >
          <option value="">예시 불러오기…</option>
          {EXAMPLES.map((e) => (
            <option key={e.name} value={e.name}>
              {e.name}
            </option>
          ))}
        </select>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) openJson(f);
            e.target.value = '';
          }}
        />
      </div>

      <div className="group">
        <button onClick={undo} disabled={!canUndo} title="실행 취소 (Ctrl+Z)">
          ↶
        </button>
        <button onClick={redo} disabled={!canRedo} title="다시 실행 (Ctrl+Y)">
          ↷
        </button>
      </div>

      <div className="spacer" />

      <div className="group export">
        <input className="fname" value={name} onChange={(e) => setName(e.target.value)} title="파일 이름" />
        <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))} title="PNG 해상도">
          <option value={300}>300 dpi</option>
          <option value={600}>600 dpi</option>
          <option value={1200}>1200 dpi</option>
        </select>
        <select value={bg} onChange={(e) => setBg(e.target.value as 'transparent' | 'white')} title="PNG 저장의 배경 (PNG 복사는 항상 흰 배경)">
          <option value="transparent">투명 배경</option>
          <option value="white">흰 배경</option>
        </select>
        <button className="primary" onClick={copy} title="한글(HWP)에 바로 붙여넣기 — 붙여넣기에서 투명 배경이 검게 바뀌는 것을 막기 위해 항상 흰 배경으로 복사">
          PNG 복사
        </button>
        <button onClick={png}>PNG 저장</button>
        <button onClick={() => (exportSvgFile(name) ? toast('SVG 저장') : toast('그릴 내용이 없습니다'))}>SVG</button>
        <button onClick={() => !printPdf() && toast('그릴 내용이 없습니다')} title="인쇄 대화상자에서 'PDF로 저장' 선택">
          PDF
        </button>
      </div>
    </header>
  );
}
