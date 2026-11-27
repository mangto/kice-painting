import { memo } from 'react';
import type { Dr, Entry } from '../scene';
import type { MBox } from '../mathText';

const r = (v: number) => Math.round(v * 100) / 100;

export function MathLabelView({ box, x0, y0, color, family }: { box: MBox; x0: number; y0: number; color: string; family: string }) {
  return (
    <g transform={`translate(${r(x0)} ${r(y0)})`} fontFamily={family} fill={color}>
      {box.nodes.map((n, i) => {
        if (n.t === 'text')
          return (
            <text key={i} x={r(n.x)} y={r(n.y)} fontSize={r(n.size)} fontStyle={n.it ? 'italic' : undefined} fontWeight={n.b ? 'bold' : undefined}>
              {n.s}
            </text>
          );
        if (n.t === 'line') return <line key={i} x1={r(n.x1)} y1={r(n.y1)} x2={r(n.x2)} y2={r(n.y2)} stroke={color} strokeWidth={r(n.w)} />;
        return (
          <path
            key={i}
            d={n.d}
            transform={n.x || n.y ? `translate(${r(n.x)} ${r(n.y)})` : undefined}
            fill={n.w ? 'none' : color}
            stroke={n.w ? color : 'none'}
            strokeWidth={n.w ? r(n.w) : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

function DrawEl({ dr }: { dr: Dr }) {
  switch (dr.t) {
    case 'path':
      return (
        <path
          d={dr.d}
          fill={dr.fill ?? 'none'}
          fillRule={dr.evenodd ? 'evenodd' : undefined}
          stroke={dr.stroke ?? 'none'}
          strokeWidth={dr.stroke ? dr.width : undefined}
          strokeDasharray={dr.dash ?? undefined}
          strokeLinecap={dr.round ? 'round' : 'butt'}
          strokeLinejoin="round"
        />
      );
    case 'dot':
      return (
        <circle
          cx={r(dr.x)}
          cy={r(dr.y)}
          r={r(dr.r)}
          fill={dr.hollow ? '#ffffff' : dr.color}
          stroke={dr.hollow ? dr.color : 'none'}
          strokeWidth={dr.hollow ? dr.width : undefined}
        />
      );
    case 'label':
      return <MathLabelView box={dr.box} x0={dr.x0} y0={dr.y0} color={dr.color} family={dr.family} />;
  }
}

export const SceneView = memo(function SceneView({ entries }: { entries: Entry[] }) {
  return (
    <>
      {entries.map((e, i) => (
        <DrawEl key={i} dr={e.dr} />
      ))}
    </>
  );
});
