// Snip: drag a rectangle over the picture, then copy it or save it as a PNG. Nothing in the drawing changes.
// The snip is what you see inside the rectangle: all visible layers and the page background.

import { Tool, ToolPointer, OverlayCtx } from './tool';
import type { Rect, Vec } from '../core/geometry';
import { renderPageToCanvas } from '../core/render';
import { canvasToBlob, saveBlob, sanitizeFilename } from '../core/util';
import { setClipboard } from '../editor/rasterOps';
import { toast } from '../app/bus';
import { RectHandle, dimOutside, dragRect, drawRectHandles, drawnRect, hitRect, quad, reachFor, rectCursor, sizeLabel } from './rectHandles';

export class SnipTool extends Tool {
  id = 'snip'; name = 'Snip';
  cursor = 'crosshair';
  private rect: Rect | null = null;
  private handle: RectHandle | 'new' | null = null;
  private start: Vec = { x: 0, y: 0 };
  private orig: Rect | null = null;
  private seen = '';

  // with the whole page on screen, move it clear of the bar; zoomed in on a detail, leave the view where it is
  activate() { this.clear(); if (this.ed.view.width && this.ed.pageInView) this.ed.fitForHandles(); }
  deactivate() { this.clear(); }
  private clear() { this.rect = null; this.handle = null; this.changed(); }
  /** the bar on the canvas follows whether there is something to copy */
  private changed() { this.ed.changed('toolopts'); this.ed.requestOverlay(); }

  /** a rectangle belongs to the page (and page size) it was drawn on */
  private sync() {
    const pg = this.ed.page, key = `${pg.id} ${pg.width}x${pg.height}`;
    if (this.seen === key) return;
    this.seen = key;
    this.rect = null; this.handle = null;
  }

  get snipRect() { return this.rect; }
  private local(e: ToolPointer): Vec { return this.ed.view.worldToLocal(this.ed.page, e.world); }

  pointerDown(e: ToolPointer) {
    if (e.page && e.page.id !== this.ed.page.id && !this.rect) this.ed.setActivePage(e.page.id);
    this.sync();
    const p = this.local(e);
    const h = this.rect ? hitRect(this.rect, p, reachFor(e.pointerType) / this.ed.view.zoom) : null;
    this.start = p; this.orig = this.rect ? { ...this.rect } : null;
    this.handle = h ?? 'new';
  }
  pointerMove(e: ToolPointer) {
    if (!this.handle) return;
    const p = this.local(e), pg = this.ed.page, bounds = { w: pg.width, h: pg.height };
    const dx = p.x - this.start.x, dy = p.y - this.start.y;
    if (this.handle === 'new') {
      if (Math.hypot(dx, dy) * this.ed.view.zoom < 6) return;
      this.rect = drawnRect(this.start, p, bounds);
    } else if (this.orig) this.rect = dragRect(this.orig, this.handle, dx, dy, bounds);
    this.ed.requestOverlay();
  }
  pointerUp() {
    if (this.handle === 'new' && this.rect && Math.min(this.rect.w, this.rect.h) < 2) this.rect = this.orig;
    this.handle = null;
    this.changed();
  }
  cancel() {
    if (this.handle) { this.rect = this.orig; this.handle = null; this.changed(); }
  }
  hover(e: ToolPointer) {
    this.sync();
    this.cursor = rectCursor(this.rect ? hitRect(this.rect, this.local(e), reachFor(e.pointerType) / this.ed.view.zoom) : null);
  }
  keyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { if (this.rect) this.clear(); else this.close(); return true; }
    if (this.rect && (e.key === 'Enter' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c'))) { void this.copy(); return true; }
    return false;
  }
  close() { this.ed.setTool(this.ed.prevToolId !== 'snip' && this.ed.prevToolId !== 'crop' ? this.ed.prevToolId : 'brush'); }

  /** the picture inside the rectangle, in page pixels */
  picture(): { canvas: HTMLCanvasElement; x: number; y: number } | null {
    this.sync();
    const r = this.rect, pg = this.ed.page;
    if (!r) return null;
    const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y));
    const w = Math.max(1, Math.min(pg.width - x, Math.round(r.w))), h = Math.max(1, Math.min(pg.height - y, Math.round(r.h)));
    const whole = renderPageToCanvas(this.ed.doc, pg, 1);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d')!.drawImage(whole, x, y, w, h, 0, 0, w, h);
    return { canvas, x, y };
  }

  async copy() {
    const p = this.picture();
    if (!p) return;
    setClipboard({ kind: 'pixels', canvas: p.canvas, x: p.x, y: p.y }); // Paste inside Quarc Draw adds it as a layer
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToBlob(p.canvas) })]);
      toast(`Copied ${p.canvas.width} × ${p.canvas.height} px`, 'success');
    } catch {
      toast('Copied inside Quarc Draw (Edit ▸ Paste adds it as a layer). To use it in another app, tap Save.');
    }
  }

  async save() {
    const p = this.picture();
    if (!p) return;
    const name = `${sanitizeFilename(this.ed.doc.title)} snip.png`;
    const how = await saveBlob(await canvasToBlob(p.canvas), name);
    if (how === 'saved') toast(`Saved ${name}`, 'success');
    else if (how === 'downloaded') toast(`Downloaded ${name}`, 'success');
  }

  drawOverlay(o: OverlayCtx) {
    this.sync();
    const r = this.rect, pg = o.page;
    if (!r || !pg || pg.id !== this.ed.page.id) return;
    const screen = (q: Vec[]) => q.map((p) => o.localToScreen(pg, p));
    const q = screen(quad(r));
    dimOutside(o.ctx, screen(quad({ x: 0, y: 0, w: pg.width, h: pg.height })), q, 0.45);
    drawRectHandles(o.ctx, q);
    const mid = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
    sizeLabel(o.ctx, `${Math.round(r.w)} × ${Math.round(r.h)}`, { x: mid.x, y: mid.y - 10 });
  }
}
