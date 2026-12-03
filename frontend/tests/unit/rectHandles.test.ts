// The rectangle behind Crop and Snip: what a pointer grabs, and how dragging reshapes it.
import { describe, it, expect } from 'vitest';
import { dragRect, drawnRect, fitRatio, hitRect } from '../../src/tools/rectHandles';

const page = { w: 1000, h: 800 };
const r = { x: 100, y: 100, w: 400, h: 300 };

describe('rectangle handles', () => {
  it('takes a side anywhere along it, from inside or just outside', () => {
    for (const x of [140, 300, 460]) { expect(hitRect(r, { x, y: 405 }, 20)).toBe('s'); expect(hitRect(r, { x, y: 385 }, 20)).toBe('s'); expect(hitRect(r, { x, y: 95 }, 20)).toBe('n'); }
    for (const y of [140, 250, 360]) { expect(hitRect(r, { x: 505, y }, 20)).toBe('e'); expect(hitRect(r, { x: 112, y }, 20)).toBe('w'); }
    expect(hitRect(r, { x: 95, y: 95 }, 20)).toBe('nw');
    expect(hitRect(r, { x: 505, y: 405 }, 20)).toBe('se');
    expect(hitRect(r, { x: 300, y: 250 }, 20)).toBe('move');
    expect(hitRect(r, { x: 300, y: 430 }, 20)).toBeNull();
  });
  it('keeps an inside to move a rectangle that is smaller than the finger', () => {
    expect(hitRect({ x: 0, y: 0, w: 30, h: 30 }, { x: 15, y: 15 }, 28)).toBe('move');
  });
  it('drags sides, flips past the opposite side and stays on the page', () => {
    expect(dragRect(r, 's', 50, -100, page)).toEqual({ x: 100, y: 100, w: 400, h: 200 });
    expect(dragRect(r, 'e', -500, 0, page)).toEqual({ x: 0, y: 100, w: 100, h: 300 });
    expect(dragRect(r, 'nw', -900, -900, page)).toEqual({ x: 0, y: 0, w: 500, h: 400 });
    expect(dragRect(r, 'move', 900, 900, page)).toEqual({ x: 600, y: 500, w: 400, h: 300 });
  });
  it('keeps a chosen shape for every handle, without leaving the page', () => {
    for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const) {
      for (const [dx, dy] of [[900, 900], [-900, -900], [37, -11]]) {
        const q = dragRect(r, h, dx, dy, page, 16 / 9);
        expect(q.w / q.h).toBeCloseTo(16 / 9, 5);
        expect(q.x).toBeGreaterThanOrEqual(-1e-6); expect(q.y).toBeGreaterThanOrEqual(-1e-6);
        expect(q.x + q.w).toBeLessThanOrEqual(page.w + 1e-6); expect(q.y + q.h).toBeLessThanOrEqual(page.h + 1e-6);
      }
    }
  });
  it('draws a new rectangle from a start beside the page, and fits a shape inside another', () => {
    expect(drawnRect({ x: -50, y: -20 }, { x: 200, y: 900 }, page)).toEqual({ x: 0, y: 0, w: 200, h: 800 });
    expect(drawnRect({ x: 300, y: 300 }, { x: 100, y: 200 }, page)).toEqual({ x: 100, y: 200, w: 200, h: 100 });
    expect(fitRatio({ x: 0, y: 0, w: 1000, h: 800 }, 1)).toEqual({ x: 100, y: 0, w: 800, h: 800 });
  });
});
