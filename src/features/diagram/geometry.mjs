export const CELL = 32;
export function roundedLinePath(points, radius = 20) {
  const p = points.filter(
    (v, i) => !i || v[0] !== points[i - 1][0] || v[1] !== points[i - 1][1],
  );
  if (!p.length) return "";
  let d = `M ${p[0].join(" ")}`;
  for (let i = 1; i < p.length - 1; i++) {
    const before = p[i - 1],
      corner = p[i],
      after = p[i + 1];
    const incoming = [corner[0] - before[0], corner[1] - before[1]],
      outgoing = [after[0] - corner[0], after[1] - corner[1]];
    const inLength = Math.hypot(...incoming),
      outLength = Math.hypot(...outgoing);
    const cross = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
    if (!cross) {
      d += ` L ${corner.join(" ")}`;
      continue;
    }
    const r = Math.min(
      radius,
      inLength / (i === 1 ? 1 : 2),
      outLength / (i === p.length - 2 ? 1 : 2),
    );
    const enter = corner.map((v, k) => v - (incoming[k] / inLength) * r),
      leave = corner.map((v, k) => v + (outgoing[k] / outLength) * r);
    d += ` L ${enter.join(" ")} A ${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${leave.join(" ")}`;
  }
  if (p.length > 1) d += ` L ${p[p.length - 1].join(" ")}`;
  return d;
}

function cleanRoute(points) {
  const result = [];
  for (const point of points) {
    if (
      result.length &&
      result[result.length - 1][0] === point[0] &&
      result[result.length - 1][1] === point[1]
    )
      continue;
    result.push([...point]);
    while (result.length >= 3) {
      const [a, b, c] = result.slice(-3),
        u = [b[0] - a[0], b[1] - a[1]],
        v = [c[0] - b[0], c[1] - b[1]];
      if (u[0] * v[1] !== u[1] * v[0] || u[0] * v[0] + u[1] * v[1] <= 0) break;
      result.splice(result.length - 2, 1);
    }
  }
  return result;
}

// Move a segment perpendicular to itself, adding end legs when a straight
// connection is pulled out. Endpoints never move or detach from their objects.
export function moveLineSegment(points, index, delta) {
  const p = points.map((point) => [...point]);
  if (!delta) return p;
  const a = p[index],
    b = p[index + 1],
    horizontal = a[1] === b[1],
    along = horizontal ? 0 : 1,
    across = 1 - along;
  const first = index === 0,
    last = index === p.length - 2,
    sign = Math.sign(b[along] - a[along]) || 1;
  const distance = Math.abs(b[along] - a[along]);
  const stub = Math.min(CELL, distance / (first && last ? 3 : 2));
  const left = [...a],
    right = [...b];
  if (first) left[along] += sign * stub;
  if (last) right[along] -= sign * stub;
  const movedLeft = [...left],
    movedRight = [...right];
  movedLeft[across] += delta;
  movedRight[across] += delta;
  return cleanRoute([
    ...p.slice(0, index),
    ...(first ? [a, left] : p[index - 1][across] === a[across] ? [a] : []),
    movedLeft,
    movedRight,
    ...(last ? [right, b] : p[index + 2][across] === b[across] ? [b] : []),
    ...p.slice(index + 2),
  ]);
}

export function nearestLineSegment(points, point) {
  let best = 0,
    distance = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = dx * dx + dy * dy;
    const t = length
      ? Math.max(
          0,
          Math.min(
            1,
            ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length,
          ),
        )
      : 0;
    const d = Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
    if (d < distance) {
      distance = d;
      best = i;
    }
  }
  return best;
}

export const snap = (value) => Math.round(value / CELL) * CELL;
export function snapPoint(point) {
  return { x: snap(point.x), y: snap(point.y) };
}
const direction = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1],
};
const lead = (point, side, offset = CELL) =>
  point.map((v, i) => v + direction[side][i] * offset);
// Unbounded routes: Control Station maps extend beyond the lab's fixed 48 × 32 board.
export function automaticPoints(
  start,
  end,
  sourceSide,
  targetSide,
  offset = CELL * 2,
) {
  const s = lead(start, sourceSide),
    t = lead(end, targetSide);
  const horizontal = (side) => side === "left" || side === "right";
  if (sourceSide === targetSide) {
    const axis = horizontal(sourceSide) ? 0 : 1,
      other = 1 - axis;
    const negative = sourceSide === "left" || sourceSide === "top";
    const lane = negative
      ? Math.min(start[axis], end[axis]) - offset
      : Math.max(start[axis], end[axis]) + offset;
    const a = [...s],
      b = [...t];
    a[axis] = lane;
    b[axis] = lane;
    b[other] = t[other];
    return cleanRoute([start, a, b, end]);
  }
  if (horizontal(sourceSide) === horizontal(targetSide)) {
    const axis = horizontal(sourceSide) ? 0 : 1,
      other = 1 - axis;
    const forward = (end[axis] - start[axis]) * direction[sourceSide][axis] > 0;
    if (forward) {
      const mid = snap((s[axis] + t[axis]) / 2),
        a = [...s],
        b = [...t];
      a[axis] = mid;
      b[axis] = mid;
      return cleanRoute([start, a, b, end]);
    }
    const lane = Math.min(s[other], t[other]) - offset,
      a = [...s],
      b = [...t];
    a[other] = lane;
    b[other] = lane;
    return cleanRoute([start, s, a, b, t, end]);
  }
  return cleanRoute([
    start,
    s,
    horizontal(sourceSide) ? [t[0], s[1]] : [s[0], t[1]],
    t,
    end,
  ]);
}
export function anchoredPoints(start, end, sourceSide, targetSide, bends) {
  const join = (point, side, bend) => {
    const axis = side === "left" || side === "right" ? 0 : 1,
      other = 1 - axis,
      sign = direction[side][axis];
    if ((bend[axis] - point[axis]) * sign >= 20) {
      const elbow = [...point];
      elbow[axis] = bend[axis];
      return [point, elbow, bend];
    }
    const stub = lead(point, side),
      elbow = [...stub];
    elbow[other] = bend[other];
    return [point, stub, elbow, bend];
  };
  return cleanRoute([
    ...join(start, sourceSide, bends[0]),
    ...bends,
    ...join(end, targetSide, bends[bends.length - 1]).reverse(),
  ]);
}
export function midpoint(points) {
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let remaining = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i]) {
      const t = lengths[i] ? remaining / lengths[i] : 0;
      return points[i].map((v, k) => v + (points[i + 1][k] - v) * t);
    }
    remaining -= lengths[i];
  }
  return points[0];
}
export function restoreRoutes(raw) {
  try {
    const value = JSON.parse(raw);
    if (
      value?.version !== 1 ||
      !value.routes ||
      typeof value.routes !== "object"
    )
      return {};
    return Object.fromEntries(
      Object.entries(value.routes).filter(
        ([, points]) =>
          Array.isArray(points) &&
          points.length > 0 &&
          points.length <= 256 &&
          points.every(
            (p) =>
              Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
          ),
      ),
    );
  } catch {
    return {};
  }
}
