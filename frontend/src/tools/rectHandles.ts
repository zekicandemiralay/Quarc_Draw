// A rectangle that can be grabbed and reshaped: shared by Crop and Snip.
// Every side can be taken anywhere along its length (not only at a little square in its middle), the reach is sized for a
// finger when it is a finger, and it works from just outside the page too.

import type { Rect, Vec } from '../core/geometry';

export type RectHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

/** how far from a side or corner still counts as touching it, in screen pixels */
export const reachFor = (pointerType: string) => (pointerType === 'touch' ? 28 : pointerType === 'pen' ? 20 : 12);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Which part of `r` does `p` grab: a corner, a side, the inside ('move') or nothing. `reach` is in the units of `r`. */
export function hitRect(r: Rect, p: Vec, reach: number): RectHandle | null {
  const L = r.x, R = r.x + r.w, T = r.y, B = r.y + r.h;
  if (p.x < L - reach || p.x > R + reach || p.y < T - reach || p.y > B + reach) return null;
  // however small the rectangle is on screen, a third of it stays free for moving it
  const ix = Math.min(reach, r.w / 3), iy = Math.min(reach, r.h / 3);
  const w = p.x <= L + ix, e = !w && p.x >= R - ix, n = p.y <= T + iy, s = !n && p.y >= B - iy;
  const h = (n ? 'n' : s ? 's' : '') + (w ? 'w' : e ? 'e' : '');
  return (h || 'move') as RectHandle;
}

/**
 * `o` after dragging handle `h` by (dx, dy), kept inside a `bounds.w × bounds.h` page. A side dragged past its opposite
 * flips the rectangle. With a `ratio` (width / height) the shape is kept.
 */
export function dragRect(o: Rect, h: RectHandle, dx: number, dy: number, bounds: { w: number; h: number }, ratio: number | null = null): Rect {
  const W = bounds.w, H = bounds.h;
  if (h === 'move') return { x: clamp(o.x + dx, 0, Math.max(0, W - o.w)), y: clamp(o.y + dy, 0, Math.max(0, H - o.h)), w: o.w, h: o.h };
  const west = h.includes('w'), east = h.includes('e'), north = h.includes('n'), south = h.includes('s');
  const L = west ? clamp(o.x + dx, 0, W) : o.x, R = east ? clamp(o.x + o.w + dx, 0, W) : o.x + o.w;
  const T = north ? clamp(o.y + dy, 0, H) : o.y, B = south ? clamp(o.y + o.h + dy, 0, H) : o.y + o.h;
  if (!ratio) return { x: Math.min(L, R), y: Math.min(T, B), w: Math.max(1, Math.abs(R - L)), h: Math.max(1, Math.abs(B - T)) };

  // the side or corner opposite the one being dragged stays where it is
  const ax = west ? o.x + o.w : o.x, ay = north ? o.y + o.h : o.y;
  const px = west ? L : R, py = north ? T : B;
  const toRight = px >= ax, down = py >= ay;
  const roomX = toRight ? W - ax : ax, roomY = down ? H - ay : ay;
  if (h.length === 2) {
    const w = Math.max(1, Math.min(Math.max(Math.abs(px - ax), Math.abs(py - ay) * ratio), roomX, roomY * ratio)), hh = w / ratio;
    return { x: toRight ? ax : ax - w, y: down ? ay : ay - hh, w, h: hh };
  }
  if (west || east) { // a vertical side: the height follows, centred where it was
    const cy = o.y + o.h / 2;
    const w = Math.max(1, Math.min(Math.abs(px - ax), roomX, 2 * Math.min(cy, H - cy) * ratio)), hh = w / ratio;
    return { x: toRight ? ax : ax - w, y: cy - hh / 2, w, h: hh };
  }
  const cx = o.x + o.w / 2; // a horizontal side: the width follows
  const hh = Math.max(1, Math.min(Math.abs(py - ay), roomY, (2 * Math.min(cx, W - cx)) / ratio)), w = hh * ratio;
  return { x: cx - w / 2, y: down ? ay : ay - hh, w, h: hh };
}

/** the rectangle drawn from `a` to `b`, inside the page (and in the given shape) */
export function drawnRect(a: Vec, b: Vec, bounds: { w: number; h: number }, ratio: number | null = null): Rect {
  const from = { x: clamp(a.x, 0, bounds.w), y: clamp(a.y, 0, bounds.h), w: 0, h: 0 };
  return dragRect(from, 'se', clamp(b.x, 0, bounds.w) - from.x, clamp(b.y, 0, bounds.h) - from.y, bounds, ratio);
}

/** the biggest rectangle of this shape inside `r`, centred */
export function fitRatio(r: Rect, ratio: number): Rect {
  const w = Math.min(r.w, r.h * ratio), h = w / ratio;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

export function rectCursor(h: RectHandle | null): string {
  switch (h) {
    case 'move': return 'move';
    case 'n': case 's': return 'ns-resize';
    case 'e': case 'w': return 'ew-resize';
    case 'nw': case 'se': return 'nwse-resize';
    case 'ne': case 'sw': return 'nesw-resize';
    default: return 'crosshair';
  }
}

/** Outline, corner brackets and a bar on each side. `q` = the corners on screen: top-left, top-right, bottom-right, bottom-left. */
export function drawRectHandles(ctx: CanvasRenderingContext2D, q: Vec[]) {
  const along = (a: Vec, b: Vec, d: number): Vec => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: a.x + ((b.x - a.x) * d) / l, y: a.y + ((b.y - a.y) * d) / l }; };
  const side = (a: Vec, b: Vec) => Math.hypot(b.x - a.x, b.y - a.y);
  const path = new Path2D();
  for (let i = 0; i < 4; i++) {
    const c = q[i], next = q[(i + 1) % 4], prev = q[(i + 3) % 4];
    const a = along(c, prev, Math.min(22, side(c, prev) / 3)), b = along(c, next, Math.min(22, side(c, next) / 3));
    path.moveTo(a.x, a.y); path.lineTo(c.x, c.y); path.lineTo(b.x, b.y);
    const len = side(c, next);
    if (len > 90) { const m0 = along(c, next, len / 2 - 16), m1 = along(c, next, len / 2 + 16); path.moveTo(m0.x, m0.y); path.lineTo(m1.x, m1.y); }
  }
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke(path);
  ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.stroke(path);
  ctx.restore();
}

/** darken the page outside the rectangle (both given as screen corners) */
export function dimOutside(ctx: CanvasRenderingContext2D, page: Vec[], rect: Vec[], alpha = 0.55) {
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  for (const q of [page, rect]) { q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); }
  ctx.fill('evenodd');
  ctx.restore();
}

export function sizeLabel(ctx: CanvasRenderingContext2D, text: string, at: Vec) {
  ctx.save();
  ctx.font = '600 12px system-ui';
  const w = ctx.measureText(text).width + 14, x = at.x - w / 2, y = at.y;
  ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x, y, w, 20);
  ctx.fillStyle = '#fff'; ctx.fillText(text, x + 7, y + 14);
  ctx.restore();
}

export const quad = (r: Rect): Vec[] => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
