/**
 * Keeps labels stuck to what they point at while the camera moves, using only
 * the picture. It needs no motion sensors, no special browser support and no
 * outside service, and nothing leaves the device.
 *
 * Each new frame is matched in two steps: how far the whole picture moved, then
 * a small correction from the patch of picture right behind each label.
 */
export interface Frame { width: number; height: number; gray: Float32Array }
/** Where a label points, from 0 to 1 across and down the picture. It can be outside while out of view. */
export interface Spot { x: number; y: number }

/** Frames are shrunk so that this is their longer side. */
export const FRAME_SIDE = 160;
const CELL = 4; // The first, rough match works on blocks this big.
const REACH = 10; // How far the rough match looks, in blocks.
const HALF = 12; // The patch behind a label is this far in each direction.
const NEAR = 4; // How far the patch match may correct.
const MATCH = 0.7; // How alike two patches must be to trust the match.
const FRESH = 0.88; // Below this, the patch has changed enough to be stored again.

export function toFrame({ data, width, height }: { data: Uint8ClampedArray; width: number; height: number }): Frame {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  return { width, height, gray };
}

function shrink({ width, height, gray }: Frame): Frame {
  const small: Frame = { width: Math.floor(width / CELL), height: Math.floor(height / CELL), gray: new Float32Array(Math.floor(width / CELL) * Math.floor(height / CELL)) };
  for (let y = 0; y < small.height * CELL; y++) {
    for (let x = 0; x < small.width * CELL; x++) small.gray[Math.floor(y / CELL) * small.width + Math.floor(x / CELL)] += gray[y * width + x] / (CELL * CELL);
  }
  return small;
}

/** How different two frames are when the picture has moved by dx, dy. Ignores an overall change in brightness. */
function difference(from: Frame, to: Frame, dx: number, dy: number, step: number): number {
  let count = 0, sum = 0, squares = 0;
  for (let y = Math.max(0, -dy); y < Math.min(from.height, from.height - dy); y += step) {
    for (let x = Math.max(0, -dx); x < Math.min(from.width, from.width - dx); x += step) {
      const d = to.gray[(y + dy) * to.width + x + dx] - from.gray[y * from.width + x];
      count++;
      sum += d;
      squares += d * d;
    }
  }
  return count ? squares / count - (sum / count) ** 2 : Infinity;
}

function bestShift(from: Frame, to: Frame, aroundX: number, aroundY: number, reach: number, step: number) {
  let best = { dx: aroundX, dy: aroundY, score: difference(from, to, aroundX, aroundY, step) };
  for (let dy = aroundY - reach; dy <= aroundY + reach; dy++) {
    // Always leave a good part of the two frames overlapping.
    if (Math.abs(dy) > from.height * 0.6) continue;
    for (let dx = aroundX - reach; dx <= aroundX + reach; dx++) {
      if (Math.abs(dx) > from.width * 0.6) continue;
      const score = difference(from, to, dx, dy, step);
      if (score < best.score) best = { dx, dy, score };
    }
  }
  return best;
}

interface Patch { values: Float32Array; spread: number }

function cut({ width, height, gray }: Frame, cx: number, cy: number): Patch | undefined {
  if (cx < HALF || cy < HALF || cx >= width - HALF || cy >= height - HALF) return undefined;
  const side = HALF * 2 + 1;
  const values = new Float32Array(side * side);
  let sum = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) sum += values[y * side + x] = gray[(cy - HALF + y) * width + cx - HALF + x];
  const mean = sum / values.length;
  let squares = 0;
  for (let i = 0; i < values.length; i++) squares += (values[i] -= mean) ** 2;
  return { values, spread: Math.sqrt(squares) };
}

/** A blank wall looks the same everywhere, so it can't correct anything. */
const PLAIN = 6 * (HALF * 2 + 1);

function likeness(a: Patch, b: Patch): number {
  let sum = 0;
  for (let i = 0; i < a.values.length; i++) sum += a.values[i] * b.values[i];
  return sum / (a.spread * b.spread || 1);
}

export class Tracker {
  private key?: { frame: Frame; small: Frame };
  private last?: Frame;
  private moved = { dx: 0, dy: 0 };
  private points = new Map<string, { x: number; y: number; patch?: Patch }>();

  /** Stick a label to a spot in the newest frame, or move it there. */
  place(id: string, spot: Spot) {
    if (!this.last) return;
    const x = spot.x * this.last.width, y = spot.y * this.last.height;
    this.points.set(id, { x, y, patch: cut(this.last, Math.round(x), Math.round(y)) });
  }

  spots(): Map<string, Spot> {
    const { width, height } = this.last ?? { width: 1, height: 1 };
    return new Map([...this.points].map(([id, { x, y }]) => [id, { x: x / width, y: y / height }]));
  }

  next(frame: Frame) {
    const small = shrink(frame);
    // Turning the phone changes the shape of the picture, so nothing can be matched across it.
    if (!this.key || !this.last || this.last.width !== frame.width || this.last.height !== frame.height) {
      if (this.last) {
        for (const point of this.points.values()) {
          point.x *= frame.width / this.last.width;
          point.y *= frame.height / this.last.height;
          point.patch = undefined;
        }
      }
      this.key = { frame, small };
      this.last = frame;
      this.moved = { dx: 0, dy: 0 };
      return;
    }
    const rough = bestShift(this.key.small, small, Math.round(this.moved.dx / CELL), Math.round(this.moved.dy / CELL), REACH, 1);
    const fine = bestShift(this.key.frame, frame, rough.dx * CELL, rough.dy * CELL, CELL, 3);
    const dx = fine.dx - this.moved.dx, dy = fine.dy - this.moved.dy;
    for (const point of this.points.values()) this.follow(point, frame, dx, dy);
    this.moved = { dx: fine.dx, dy: fine.dy };
    this.last = frame;
    // Comparing with one kept frame stops small errors adding up. Keep a new one once it has mostly left the view.
    if (Math.abs(fine.dx) > frame.width * 0.25 || Math.abs(fine.dy) > frame.height * 0.25 || fine.score > 900) {
      this.key = { frame, small };
      this.moved = { dx: 0, dy: 0 };
    }
  }

  private follow(point: { x: number; y: number; patch?: Patch }, frame: Frame, dx: number, dy: number) {
    point.x += dx;
    point.y += dy;
    const cx = Math.round(point.x), cy = Math.round(point.y);
    if (!point.patch || point.patch.spread < PLAIN) {
      point.patch ??= cut(frame, cx, cy);
      return;
    }
    // Near the edge the right spot may no longer fit, and a wrong one would look like the best.
    const edge = HALF + NEAR;
    if (cx < edge || cy < edge || cx >= frame.width - edge || cy >= frame.height - edge) return;
    let best: { x: number; y: number; score: number; patch: Patch } | undefined;
    for (let y = cy - NEAR; y <= cy + NEAR; y++) {
      for (let x = cx - NEAR; x <= cx + NEAR; x++) {
        const patch = cut(frame, x, y);
        if (!patch || patch.spread < PLAIN) continue;
        const score = likeness(point.patch, patch);
        if (!best || score > best.score) best = { x, y, score, patch };
      }
    }
    if (!best || best.score < MATCH) return;
    point.x = best.x;
    point.y = best.y;
    if (best.score < FRESH) point.patch = best.patch;
  }
}
