/**
 * 표시 영역(프레임)과 좌표축 끝의 관계.
 * 축 이름(x, y)이 프레임 밖으로 나가지 않도록, 축의 화살표 끝을 이름이 들어갈 만큼 안쪽에 둔다.
 * 곡선·직선도 이 안쪽 범위(inner frame)에서 잘린다.
 */
import type { Settings } from './types';
import { layoutMath } from './mathText';

export interface FrameBox {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

/** 축 이름이 차지하는 오른쪽·위쪽 여백 (종이 px) */
export function axisMargins(s: Settings): { right: number; top: number } {
  const ax = s.axes;
  if (!ax.show) return { right: 0, top: 0 };
  const st = s.style;
  let right = 0;
  let top = 0;
  if (s.ymin <= 0 && s.ymax >= 0 && ax.xLabel.text.trim()) {
    const b = layoutMath(ax.xLabel.text, st.fontSize, st.fontFamily, st.uprightCaps);
    right = 3 + b.w + Math.max(0, ax.xLabel.dx) + 1;
  }
  if (s.xmin <= 0 && s.xmax >= 0 && ax.yLabel.text.trim()) {
    const b = layoutMath(ax.yLabel.text, st.fontSize, st.fontFamily, st.uprightCaps);
    // y 이름은 화살표 끝 왼쪽, 약간 아래(dy)에 놓이므로 위로 튀어나온 만큼만
    top = Math.max(0, (b.asc + b.desc) / 2 - ax.yLabel.dy) + 1;
  }
  const w = (s.xmax - s.xmin) * s.sx;
  const h = (s.ymax - s.ymin) * s.sy;
  return { right: Math.min(right, w * 0.4), top: Math.min(top, h * 0.4) };
}

/** 축·곡선이 그려지는 안쪽 범위 (세계 좌표) */
export function innerFrame(s: Settings): FrameBox {
  const m = axisMargins(s);
  return { xmin: s.xmin, xmax: s.xmax - m.right / s.sx, ymin: s.ymin, ymax: s.ymax - m.top / s.sy };
}
