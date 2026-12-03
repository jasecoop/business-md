export type GridPoint = [number, number];
export type Side = "left" | "right" | "top" | "bottom";
export const CELL: number;
export function snap(value: number): number;
export function snapPoint(point: { x: number; y: number }): {
  x: number;
  y: number;
};
export function roundedLinePath(points: GridPoint[], radius?: number): string;
export function moveLineSegment(
  points: GridPoint[],
  index: number,
  delta: number,
): GridPoint[];
export function nearestLineSegment(
  points: GridPoint[],
  point: GridPoint,
): number;
export function automaticPoints(
  start: GridPoint,
  end: GridPoint,
  sourceSide: Side,
  targetSide: Side,
  offset?: number,
): GridPoint[];
export function anchoredPoints(
  start: GridPoint,
  end: GridPoint,
  sourceSide: Side,
  targetSide: Side,
  bends: GridPoint[],
): GridPoint[];
export function midpoint(points: GridPoint[]): GridPoint;
export function restoreRoutes(raw: string | null): Record<string, GridPoint[]>;
