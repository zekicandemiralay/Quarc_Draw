// Crop tool: the frame starts around the whole page; drag any side or corner (anywhere along it), or draw the part to keep.
// "Crop" in the bar on the canvas (or Enter) cuts the page down to the frame.

import { Tool, ToolPointer, OverlayCtx } from './tool';
import type { Rect, Vec } from '../core/geometry';
import { cropPage } from '../editor/pageOps';
import { toast } from '../app/bus';
import { RectHandle, dimOutside, dragRect, drawRectHandles, drawnRect, fitRatio, hitRect, quad, reachFor, rectCursor, sizeLabel } from './rectHandles';

const RATIOS: Record<string, number | null> = { free: null, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16, a4: 210 / 297 };

export class CropTool extends Tool {
  id = 'crop'; name = 'Crop';
  cursor = 'crosshair';
  private rect: Rect | null = null;
  /** what the pointer is doing: reshaping by a handle, or drawing a new frame */
  private handle: RectHandle | 'new' | null = null;
  private start: Vec = { x: 0, y: 0 };
  private orig: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private seen = '';

  activate() {
    this.seen = '';
    this.sync();
    this.ed.fitForHandles();
    this.ed.requestOverlay();
  }
  deactivate() { this.rect = null; this.handle = null; this.ed.requestOverlay(); }

  /** the page under the tool changed (cropped, rotated, undone, another page): start again around the whole of it */
  private sync() {
    const pg = this.ed.page, key = `${pg.id} ${pg.width}x${pg.height}`;
    if (this.rect && this.seen === key) return;
    this.seen = key;
    this.handle = null;
    const whole = { x: 0, y: 0, w: pg.width, h: pg.height }, ratio = this.ratio();
    this.rect = ratio ? fitRatio(whole, ratio) : whole;
  }

  private ratio(): number | null {
    const r = this.ed.opts.cropRatio;
    if (r === 'original') { const p = this.ed.page; return p.width / p.height; }
    return RATIOS[r] ?? null;
  }
  /** a shape was picked in the options bar: the biggest frame of it on the page */
  ratioChanged() { this.seen = ''; this.sync(); this.ed.requestOverlay(); }

  /** true while the frame still takes in the whole page (nothing would be cut away) */
  get isWhole(): boolean {
    const r = this.rect, pg = this.ed.page;
    return !r || (r.w >= pg.width - 0.5 && r.h >= pg.height - 0.5);
  }
  get cropRect() { return this.rect; }

  private local(e: ToolPointer): Vec { return this.ed.view.worldToLocal(this.ed.page, e.world); }

  pointerDown(e: ToolPointer) {
    if (e.page && e.page.id !== this.ed.page.id && this.isWhole) this.ed.setActivePage(e.page.id);
    this.sync();
    const p = this.local(e), rect = this.rect!;
    const h = hitRect(rect, p, reachFor(e.pointerType) / this.ed.view.zoom);
    this.start = p; this.orig = { ...rect };
    // inside a frame that still covers the whole page there is nothing to move: dragging draws the part to keep
    this.handle = h && !(h === 'move' && this.isWhole) ? h : 'new';
  }
  pointerMove(e: ToolPointer) {
    if (!this.handle || !this.rect) return;
    const p = this.local(e), pg = this.ed.page, bounds = { w: pg.width, h: pg.height };
    const dx = p.x - this.start.x, dy = p.y - this.start.y;
    if (this.handle === 'new') {
      if (Math.hypot(dx, dy) * this.ed.view.zoom < 6) return; // a tap leaves the frame alone
      this.rect = drawnRect(this.start, p, bounds, this.ratio());
    } else this.rect = dragRect(this.orig, this.handle, dx, dy, bounds, this.ratio());
    this.ed.requestOverlay();
  }
  pointerUp() {
    if (this.handle === 'new' && this.rect && Math.min(this.rect.w, this.rect.h) * this.ed.view.zoom < 6) this.rect = { ...this.orig };
    this.handle = null;
    this.ed.requestOverlay();
  }
  /** a second finger came down (pinching to zoom): the frame goes back to how it was */
  cancel() {
    if (this.handle) { this.rect = { ...this.orig }; this.handle = null; this.ed.requestOverlay(); }
  }
  hover(e: ToolPointer) {
    this.sync();
    const h = hitRect(this.rect!, this.local(e), reachFor(e.pointerType) / this.ed.view.zoom);
    this.cursor = rectCursor(h === 'move' && this.isWhole ? null : h);
  }
  keyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Enter') { this.apply(); return true; }
    if (e.key === 'Escape') { if (this.isWhole) this.close(); else { this.seen = ''; this.sync(); this.ed.requestOverlay(); } return true; }
    return false;
  }
  /** back to the tool used before cropping */
  close() { this.ed.setTool(this.ed.prevToolId !== 'crop' && this.ed.prevToolId !== 'snip' ? this.ed.prevToolId : 'brush'); }
  apply() {
    this.sync();
    if (this.isWhole) { toast('Drag a side or corner of the frame first, or draw the part you want to keep'); return; }
    const r = this.rect!, pg = this.ed.page;
    cropPage(this.ed, pg, r);
    this.close();
    this.ed.fitPageSmooth();
    toast(`Cropped to ${pg.width} × ${pg.height} px — Undo brings the rest back`, 'success');
  }
  drawOverlay(o: OverlayCtx) {
    this.sync();
    const r = this.rect!, pg = o.page;
    if (!pg || pg.id !== this.ed.page.id) return;
    const screen = (q: Vec[]) => q.map((p) => o.localToScreen(pg, p));
    const { ctx } = o, q = screen(quad(r));
    dimOutside(ctx, screen(quad({ x: 0, y: 0, w: pg.width, h: pg.height })), q);
    // rule of thirds
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      const x = r.x + (r.w * i) / 3, y = r.y + (r.h * i) / 3;
      for (const [a, b] of [screen([{ x, y: r.y }, { x, y: r.y + r.h }]), screen([{ x: r.x, y }, { x: r.x + r.w, y }])]) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    }
    ctx.stroke(); ctx.restore();
    drawRectHandles(ctx, q);
    const mid = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
    sizeLabel(ctx, `${Math.round(r.w)} × ${Math.round(r.h)}`, { x: mid.x, y: mid.y - 10 });
  }
}
