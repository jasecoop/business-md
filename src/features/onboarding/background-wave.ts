// The wave of grid squares that sweeps across the onboarding background
// when someone moves on: a soft diagonal band that rises from the bottom
// left to the top right, each square fading in as the band reaches it and
// out once it has passed.

export const waveDuration = 1400; // ms
const bandWidth = 7; // diagonals from the leading edge to the faded tail
const peakAlpha = 0.11;

// How far along its diagonal a square is, counting from the bottom-left
// corner (0) to the top-right one (cols + rows - 2).
export function diagonalOf(col: number, row: number, rows: number) {
  return col + (rows - 1 - row);
}

// The square's opacity when the band's leading edge is at `front`
// diagonals: it fades in quickly ahead of the edge and out slowly behind
// it, so the band reads as a gradient. Zero outside the band.
export function squareAlpha(diagonal: number, front: number) {
  const behind = front - diagonal;
  if (behind < -1 || behind > bandWidth) return 0;
  const strength =
    behind < 0 ? 1 + behind : behind < 1 ? 1 : 1 - (behind - 1) / (bandWidth - 1);
  return Math.max(0, strength) * peakAlpha;
}

// Where the leading edge is at time `t` (0 to 1): it starts just off the
// bottom-left corner and finishes once the tail has left the top right.
export function frontAt(t: number, diagonals: number) {
  const eased = 1 - (1 - Math.min(1, Math.max(0, t))) ** 2;
  return -1 + eased * (diagonals + bandWidth + 1);
}

// Draw one frame onto a canvas the size of the grid. `cell` is the grid
// spacing; squares sit inside the white rules.
export function drawWave(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  cell: number,
  t: number,
) {
  context.clearRect(0, 0, width, height);
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const front = frontAt(t, cols + rows - 1);
  for (let row = 0; row < rows; row++) {
    // Only diagonals inside the band can be lit on this row.
    const flipped = rows - 1 - row;
    const from = Math.max(0, Math.floor(front - bandWidth) - flipped);
    const to = Math.min(cols - 1, Math.ceil(front + 1) - flipped);
    for (let col = from; col <= to; col++) {
      const alpha = squareAlpha(diagonalOf(col, row, rows), front);
      if (!alpha) continue;
      context.fillStyle = `rgba(23, 23, 23, ${alpha.toFixed(3)})`;
      context.fillRect(col * cell + 1, row * cell + 1, cell - 1, cell - 1);
    }
  }
}
