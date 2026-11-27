export type Id = string;
export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type FillType = 'none' | 'gray' | 'hatch';
export type DotType = 'none' | 'filled' | 'hollow';

/** 라벨: LaTeX 텍스트 + 기준점으로부터의 오프셋(종이 px). #{식} 은 계산값으로 바뀐다 */
export interface Label {
  text: string;
  dx: number;
  dy: number;
}

export interface Stroke {
  style: LineStyle;
  /** 기본 굵기에 곱해지는 배율 */
  width: number;
}

interface Base {
  id: Id;
  /** 숨김 (작도용 보조 객체 등) */
  hidden?: boolean;
}

/** 점의 정의 — free 외에는 다른 객체에 따라 위치가 정해진다 */
export type PointDef =
  | { type: 'free' }
  /** 곡선 위의 점. 그래프: t=x(또는 매개변수), 선분/직선: a + (b-a)t, 원: 각도(rad), 축: 좌표 */
  | { type: 'on'; id: Id; t: number }
  | { type: 'midpoint'; a: Id; b: Id }
  | { type: 'intersect'; o1: Id; o2: Id }
  | { type: 'foot'; p: Id; line: Id }
  | { type: 'reflect'; p: Id; over: Id }
  | { type: 'rotate'; p: Id; c: Id; deg: number }
  | { type: 'center'; circle: Id }
  | { type: 'regcenter'; a: Id; b: Id; n: number }
  /** 보조점: p 를 지나고 (선 line 또는 a→b) 에 수직/평행한 방향의 점 */
  | { type: 'perpdir'; p: Id; line?: Id; a?: Id; b?: Id }
  | { type: 'pardir'; p: Id; line?: Id; a?: Id; b?: Id }
  | { type: 'bisdir'; a: Id; o: Id; b: Id }
  | { type: 'tangent'; p: Id; obj: Id };

export interface PointObj extends Base {
  kind: 'point';
  /** free 점의 좌표. 작도된 점은 마지막 계산 위치(교점 선택 힌트) */
  x: number;
  y: number;
  def: PointDef;
  label: Label;
  dot: DotType;
  projX: boolean;
  projY: boolean;
  projXLabel: Label;
  projYLabel: Label;
}

export interface SegmentObj extends Base {
  kind: 'segment';
  a: Id;
  b: Id;
  mode: 'segment' | 'line' | 'ray';
  stroke: Stroke;
  label: Label;
  ticks: number;
}

export type CircleDef = 'radius' | 'through' | 'circum' | 'incircle';

export interface CircleObj extends Base {
  kind: 'circle';
  def: CircleDef;
  /** 중심 (radius, through) */
  c: Id;
  /** 반지름 (radius) */
  r: number;
  /** 지나는 점 (through) */
  p?: Id;
  /** 세 점 (circum, incircle) */
  pts?: Id[];
  stroke: Stroke;
  arc: boolean;
  /** 도(degree), 반시계 방향 */
  start: number;
  end: number;
  sector: boolean;
  fill: FillType;
  label: Label;
}

export interface PolygonObj extends Base {
  kind: 'polygon';
  pts: Id[];
  stroke: Stroke;
  showStroke: boolean;
  fill: FillType;
}

export interface AngleObj extends Base {
  kind: 'angle';
  a: Id;
  o: Id;
  b: Id;
  right: boolean;
  /** 종이 px */
  radius: number;
  count: number;
  fill: boolean;
  label: Label;
}

export interface GraphObj extends Base {
  kind: 'graph';
  type: 'fx' | 'param';
  expr: string;
  exprX: string;
  exprY: string;
  /** fx: x의 정의역, param: t의 범위 */
  tMin: number;
  tMax: number;
  stroke: Stroke;
  label: Label;
  /** 라벨 기준점의 매개변수. null이면 곡선의 끝점 */
  labelT: number | null;
  /** 라벨 자동 배치 (영역 안, 곡선·다른 라벨 피하기). false면 labelT·dx·dy 사용 */
  labelAuto?: boolean;
  /** 정의역 양 끝의 점 (열린 점/닫힌 점) */
  startDot: DotType;
  endDot: DotType;
}

export interface RegionObj extends Base {
  kind: 'region';
  /** seed: 클릭한 닫힌 영역 자동 채우기, between: 두 곡선 사이 */
  mode: 'seed' | 'between';
  seedX: number;
  seedY: number;
  /** 좌표축을 경계로 쓸지: auto(새는 경우에만), on, off */
  axisWalls?: 'auto' | 'on' | 'off';
  upper: string;
  lower: string;
  xMin: number;
  xMax: number;
  fill: FillType;
}

export interface TextObj extends Base {
  kind: 'text';
  x: number;
  y: number;
  label: Label;
}

// ---------------- 확률과 통계 그림 ----------------
export type BallColor = 'gray' | 'white' | 'black';
export interface BallSpec {
  text: string;
  color: BallColor;
}

/** 주머니/상자에 든 공 (shape 'none' 이면 공만 나열) */
export interface BagObj extends Base {
  kind: 'bag';
  x: number;
  y: number;
  shape: 'bag' | 'box' | 'none';
  /** 주머니 크기 배율 */
  scale: number;
  /** 공 크기 배율 */
  ballSize: number;
  balls: BallSpec[];
  label: Label;
}

/** 카드 배열 (행 × 열) + 자리 표시 */
export interface CardsObj extends Base {
  kind: 'cards';
  x: number;
  y: number;
  rows: number;
  cols: number;
  /** 카드 크기·간격 (px) */
  w: number;
  h: number;
  gap: number;
  /** 행 우선 순서의 카드 글자 */
  texts: string[];
  frame: 'double' | 'single';
  colLabels: string[];
  rowLabels: string[];
  arrows: boolean;
}

export interface DiceObj extends Base {
  kind: 'dice';
  x: number;
  y: number;
  value: number;
  size: number;
  view: 'face' | 'cube';
}

/** 원탁과 의자 */
export interface RoundTableObj extends Base {
  kind: 'roundtable';
  x: number;
  y: number;
  r: number;
  n: number;
  seat: 'circle' | 'square';
  seatSize: number;
  /** 첫 자리의 각도 (도, 반시계, 0 = 오른쪽) */
  rotate: number;
  labels: string[];
  center: string;
}

/** 바둑판 모양 도로망 (최단 경로) */
export interface RoadsObj extends Base {
  kind: 'roads';
  x: number;
  y: number;
  cols: number;
  rows: number;
  cell: number;
  /** 예: "A(0,0), B(4,3), P(2,1)" */
  points: string;
  /** 지울 도로, 예: "(1,0)-(2,0), (2,1)-(2,2)" */
  remove: string;
}

/** 표 (확률분포표 등): 줄바꿈으로 행, & 로 칸 구분 */
export interface DataTableObj extends Base {
  kind: 'datatable';
  x: number;
  y: number;
  text: string;
  /** 첫 열을 굵은 세로줄로 구분 */
  headerCol: boolean;
}

export type Obj =
  | BagObj
  | CardsObj
  | DiceObj
  | RoundTableObj
  | RoadsObj
  | DataTableObj
  | PointObj
  | SegmentObj
  | CircleObj
  | PolygonObj
  | AngleObj
  | GraphObj
  | RegionObj
  | TextObj;

export type ObjKind = Obj['kind'];

export interface Style {
  color: string;
  curveWidth: number;
  lineWidth: number;
  axisWidth: number;
  axisColor: string;
  auxWidth: number;
  fontSize: number;
  fontFamily: string;
  fillColor: string;
  dotRadius: number;
  /** 평가원 관례: 수식 속 대문자(점 이름)를 정체로. 끄면 LaTeX 그대로(대문자도 이탤릭) */
  uprightCaps: boolean;
}

export interface Settings {
  /** 1단위당 종이 px (96dpi 기준) */
  sx: number;
  sy: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  axes: {
    show: boolean;
    arrows: boolean;
    showO: boolean;
    xLabel: Label;
    yLabel: Label;
    oLabel: Label;
  };
  grid: { show: boolean; snap: boolean; step: number };
  style: Style;
}

export interface Doc {
  version: 1;
  objects: Obj[];
  settings: Settings;
}
