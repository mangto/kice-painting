/** 내보내기: SVG / PNG(DPI 정보 포함) / 클립보드 / 인쇄(PDF) */

export const canvasRefs: { svg: SVGSVGElement | null; content: SVGGElement | null } = { svg: null, content: null };

const NS = 'http://www.w3.org/2000/svg';
const r2 = (v: number) => (Math.round(v * 100) / 100).toString();
export const PX_PER_MM = 96 / 25.4;

export interface ExportSvg {
  el: SVGSVGElement;
  w: number;
  h: number;
}

/** 화면의 그림 그룹을 복제해 UI 요소를 제거하고, 내용에 맞게 잘라낸 SVG */
export function buildExportSvg(pad = 3): ExportSvg | null {
  const { svg, content } = canvasRefs;
  if (!svg || !content) return null;
  const out = document.createElementNS(NS, 'svg') as SVGSVGElement;
  const defs = svg.querySelector('defs');
  if (defs) out.appendChild(defs.cloneNode(true));
  const g = content.cloneNode(true) as SVGGElement;
  g.querySelectorAll('.ui').forEach((n) => n.remove());
  g.removeAttribute('class');
  out.appendChild(g);
  out.setAttribute('style', 'position:absolute;left:-100000px;top:0');
  document.body.appendChild(out);
  const bb = g.getBBox();
  document.body.removeChild(out);
  out.removeAttribute('style');
  if (!bb.width && !bb.height) return null;
  const x = bb.x - pad;
  const y = bb.y - pad;
  const w = bb.width + pad * 2;
  const h = bb.height + pad * 2;
  out.setAttribute('viewBox', `${r2(x)} ${r2(y)} ${r2(w)} ${r2(h)}`);
  out.setAttribute('width', `${r2(w * 0.75)}pt`);
  out.setAttribute('height', `${r2(h * 0.75)}pt`);
  return { el: out, w, h };
}

export function serialize(el: SVGSVGElement): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(el);
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function exportSvgFile(name: string): boolean {
  const ex = buildExportSvg();
  if (!ex) return false;
  download(new Blob([serialize(ex.el)], { type: 'image/svg+xml' }), name + '.svg');
  return true;
}

// ---------- PNG ----------
let crcTable: Uint32Array | null = null;
function crc32(buf: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG 에 pHYs(해상도) 청크를 넣어 한글/워드에서 원래 크기로 삽입되게 한다 */
async function withDpi(blob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const ihdrEnd = 8 + 25;
  return new Blob([buf.subarray(0, ihdrEnd), chunk, buf.subarray(ihdrEnd)], { type: 'image/png' });
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/**
 * RGBA 픽셀을 PNG 로 직접 인코딩.
 * 완전히 투명한 픽셀은 '투명한 흰색'(255,255,255,0)으로 저장해서,
 * 투명도를 무시하는 프로그램(일부 한글 붙여넣기·뷰어)에서도 배경이 검게 보이지 않게 한다.
 */
async function encodePng(img: ImageData, dpi: number): Promise<Blob> {
  const { width: W, height: H, data } = img;
  const stride = W * 4 + 1;
  const raw = new Uint8Array(stride * H);
  for (let y = 0; y < H; y++) {
    const ro = y * stride;
    raw[ro] = 0; // 필터 없음
    for (let x = 0; x < W; x++) {
      const si = (y * W + x) * 4;
      const di = ro + 1 + x * 4;
      const a = data[si + 3];
      if (a === 0) {
        raw[di] = 255;
        raw[di + 1] = 255;
        raw[di + 2] = 255;
        raw[di + 3] = 0;
      } else {
        raw[di] = data[si];
        raw[di + 1] = data[si + 1];
        raw[di + 2] = data[si + 2];
        raw[di + 3] = a;
      }
    }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 6; // RGBA
  const phys = new Uint8Array(9);
  const pv = new DataView(phys.buffer);
  const ppm = Math.round(dpi / 0.0254);
  pv.setUint32(0, ppm);
  pv.setUint32(4, ppm);
  phys[8] = 1;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Blob([sig, pngChunk('IHDR', ihdr), pngChunk('pHYs', phys), pngChunk('IDAT', z), pngChunk('IEND', new Uint8Array(0))], {
    type: 'image/png',
  });
}

export async function renderPng(dpi: number, background: string | null): Promise<Blob | null> {
  const ex = buildExportSvg();
  if (!ex) return null;
  const scale = dpi / 96;
  const W = Math.max(1, Math.round(ex.w * scale));
  const H = Math.max(1, Math.round(ex.h * scale));
  ex.el.setAttribute('width', String(W));
  ex.el.setAttribute('height', String(H));
  const url = URL.createObjectURL(new Blob([serialize(ex.el)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () => no(new Error('SVG 렌더링 실패'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: !background })!;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(img, 0, 0, W, H);
    // 투명 배경: 직접 인코딩 (CompressionStream 이 없는 브라우저는 기본 방식)
    if (!background && typeof CompressionStream !== 'undefined') return encodePng(ctx.getImageData(0, 0, W, H), dpi);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    return blob ? withDpi(blob, dpi) : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 클립보드 복사. 브라우저가 클립보드에 넣을 때 이미지를 다시 인코딩하고,
 * 한글 등은 투명도 없이 받아 배경이 검게 되므로 복사는 항상 흰 배경으로 한다.
 */
export async function copyPng(dpi: number): Promise<boolean> {
  const blob = await renderPng(dpi, '#ffffff');
  if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

/** 브라우저 인쇄 대화상자로 벡터 PDF 저장 (글꼴이 그대로 유지됨) */
export function printPdf(): boolean {
  const ex = buildExportSvg(4);
  if (!ex) return false;
  const wmm = ex.w / PX_PER_MM;
  const hmm = ex.h / PX_PER_MM;
  ex.el.setAttribute('width', `${r2(wmm)}mm`);
  ex.el.setAttribute('height', `${r2(hmm)}mm`);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(iframe);
  const d = iframe.contentDocument!;
  d.open();
  d.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>kice-figure</title><style>@page{size:${r2(wmm)}mm ${r2(hmm)}mm;margin:0}html,body{margin:0;padding:0}svg{display:block}</style></head><body>${new XMLSerializer().serializeToString(ex.el)}</body></html>`,
  );
  d.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }, 150);
  return true;
}

/** 현재 그림의 출력 크기 (mm) */
export function exportSizeMm(): { w: number; h: number } | null {
  const ex = buildExportSvg();
  if (!ex) return null;
  return { w: ex.w / PX_PER_MM, h: ex.h / PX_PER_MM };
}
