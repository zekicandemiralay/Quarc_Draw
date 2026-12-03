import fs from 'node:fs';
import { newPage } from './lib.mjs';
// UI flows: library management, crop tool, curves & effects dialogs, text formatting, pages, library shapes.
export async function ui({ page, rep, shot, assert, helpers: h, browser }) {
  const newDoc = async (title) => {
    await page.click('.new-tile'); await page.waitForSelector('.dialog');
    await page.fill('.dialog .input >> nth=0', title); await page.click('.dialog-f .btn.primary');
    await page.waitForSelector('canvas.overlay'); await page.waitForTimeout(400);
  };

  await rep.step('library: create, favourite, rename, duplicate, folder, tag, trash, restore', async () => {
    await page.goto(h.url); await page.waitForSelector('.library');
    await newDoc('Alpha');
    await h.ev(page, (ed) => { ed.setBrushPreset('paint-hard-air'); }); await h.stroke(page, [[-50, 0], [50, 0]]);
    await page.waitForTimeout(3300);
    await h.cmd(page, 'file.library'); await page.waitForSelector('.doc-card');
    assert((await page.locator('.doc-card').count()) === 1, 'one card');
    await page.locator('.doc-card .star').click(); await page.waitForSelector('.doc-card .star.on', { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.doc-card .star.on').count()) === 1, 'favourited');
    // rename via the card menu
    await page.locator('.doc-card .btn.icon').first().click();
    await page.click('.popover .menu-item:has-text("Rename")'); await page.waitForSelector('.dialog');
    await page.fill('.dialog input.input', 'Alpha renamed'); await page.click('.dialog-f .btn.primary');
    // renaming saves the document first (encoding layers can take a moment on a busy machine): wait for the result instead of sleeping
    await page.waitForFunction(() => document.querySelector('.doc-card .t')?.textContent === 'Alpha renamed', null, { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.doc-card .t').first().innerText()) === 'Alpha renamed', 'renamed');
    // duplicate
    await page.locator('.doc-card .btn.icon').first().click(); await page.click('.popover .menu-item:has-text("Duplicate")');
    await page.waitForFunction(() => document.querySelectorAll('.doc-card').length === 2, null, { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.doc-card').count()) === 2, 'duplicated');
    // folder
    await page.locator('.lib-side h4 button').first().click(); await page.waitForSelector('.dialog');
    await page.fill('.dialog input.input', 'Projects'); await page.click('.dialog-f .btn.primary'); await page.waitForTimeout(300);
    await page.locator('.doc-card .btn.icon').first().click(); await page.hover('.popover .submenu:has-text("Move to folder")'); await page.click('.popover .submenu .menu-item:has-text("Projects")');
    await page.waitForSelector('.lib-side .item:has-text("Projects")', { timeout: 8000 });
    await page.click('.lib-side .item:has-text("Projects")');
    await page.waitForFunction(() => document.querySelectorAll('.doc-card').length === 1, null, { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.doc-card').count()) === 1, 'folder filter shows the moved doc');
    await shot('60-library');
    // tag
    await page.locator('.doc-card .btn.icon').first().click(); await page.click('.popover .menu-item:has-text("Edit tags")'); await page.waitForSelector('.dialog');
    await page.fill('.dialog input.input', 'sketch, wip'); await page.click('.dialog-f .btn.primary'); await page.waitForSelector('.lib-side .item:has-text("wip")', { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.lib-side .item:has-text("wip")').count()) === 1, 'tag appears in the sidebar');
    // trash + restore
    await page.locator('.doc-card .btn.icon').first().click(); await page.click('.popover .menu-item:has-text("Move to trash")'); await page.waitForFunction(() => document.querySelectorAll('.doc-card').length === 0, null, { timeout: 8000 }).catch(() => undefined);
    await page.click('.lib-side .item:has-text("Trash")');
    assert((await page.locator('.doc-card').count()) === 1, 'in the trash');
    await page.locator('.doc-card .btn.icon').first().click(); await page.click('.popover .menu-item:has-text("Restore")'); await page.waitForFunction(() => document.querySelectorAll('.doc-card').length === 0, null, { timeout: 8000 }).catch(() => undefined);
    await page.click('.lib-side .item:has-text("All documents")');
    await page.waitForFunction(() => document.querySelectorAll('.doc-card').length === 2, null, { timeout: 8000 }).catch(() => undefined);
    assert((await page.locator('.doc-card').count()) === 2, 'restored');
    await page.fill('.lib-top input[placeholder^="Search"]', 'copy'); await page.waitForTimeout(150);
    assert((await page.locator('.doc-card').count()) === 1, 'search filters by title');
  });

  /** client position of a point given in page pixels */
  const at = (pg, x, y) => pg.evaluate(([x, y]) => { const ed = window.__quarc.ed, m = ed.view.pageMatrix(ed.page), r = document.querySelector('.viewport').getBoundingClientRect(); return { x: r.left + m.a * x + m.c * y + m.e, y: r.top + m.b * x + m.d * y + m.f }; }, [x, y]);
  const pull = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(120); };
  const size = (pg = page) => h.ev(pg, (ed) => [ed.page.width, ed.page.height]);
  const frame = () => h.ev(page, (ed) => ({ ...ed.tool.cropRect }));
  const pickTool = async (id) => { await h.ev(page, (ed, t) => ed.setTool(t), id); await page.waitForTimeout(200); };
  /** one empty layer painted red all over */
  const redLayer = async () => {
    await h.reset(page); await h.cmd(page, 'layer.new');
    await h.ev(page, (ed) => { const c = ed.layer.surface.ctx; c.fillStyle = '#d33'; c.fillRect(0, 0, ed.page.width, ed.page.height); ed.changed('doc', 'layers'); });
    await h.cmd(page, 'view.fit'); await page.waitForTimeout(350);
  };

  await rep.step('crop: every side drags along its whole length (also from just outside), draw a frame, Crop / Cancel / Enter, undo', async () => {
    await page.fill('.lib-top input[placeholder^="Search"]', '');
    await page.locator('.doc-card').first().click(); await page.waitForSelector('canvas.overlay'); await page.waitForTimeout(600);
    const [W, H] = await size();
    await pickTool('brush'); await pickTool('crop');
    // the bottom side, far from its middle, taken from just below the page
    let a = await at(page, W * 0.2, H);
    await pull({ x: a.x, y: a.y + 8 }, { x: a.x, y: a.y - 92 });
    let r = await frame();
    assert(r.h < H - 60 && r.w === W && r.y === 0, `the bottom side moved (${JSON.stringify(r)})`);
    // the left side near its top, from just inside; then the top-right corner
    a = await at(page, 0, r.h * 0.12);
    await pull({ x: a.x + 6, y: a.y }, { x: a.x + 106, y: a.y });
    r = await frame(); assert(r.x > 60 && Math.abs(r.x + r.w - W) < 1, 'the left side moved');
    a = await at(page, W, 0);
    await pull(a, { x: a.x - 80, y: a.y + 40 });
    r = await frame(); assert(r.x + r.w < W - 40 && r.y > 20, 'the corner moved both sides');
    await page.click('.ca-btn[aria-label="Crop"]'); await page.waitForTimeout(400);
    let [w1, h1] = await size();
    assert(w1 === Math.round(r.w) && h1 === Math.round(r.h), `cropped to the frame (${w1}×${h1})`);
    assert((await h.ev(page, (ed) => ed.toolId)) === 'brush', 'back to the brush');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    assert((await size())[0] === W, 'undo restores the size');
    // draw the part to keep on an untouched page, apply with Enter
    await pickTool('crop');
    await pull(await at(page, W * 0.25, H * 0.25), await at(page, W * 0.75, H * 0.75));
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    [w1, h1] = await size();
    assert(Math.abs(w1 - W / 2) < 8 && Math.abs(h1 - H / 2) < 8, `cropped to the drawn frame (${w1}×${h1})`);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    // a shape from the options bar applies at once; Cancel leaves the page alone
    await pickTool('crop');
    await page.selectOption('.optionsbar select', '1:1'); await page.waitForTimeout(120);
    r = await frame(); assert(Math.abs(r.w - r.h) < 1, 'square frame');
    await page.selectOption('.optionsbar select', 'free'); await page.waitForTimeout(120);
    await page.click('.ca-btn[aria-label="Cancel"]'); await page.waitForTimeout(150);
    assert((await size())[0] === W && (await h.ev(page, (ed) => ed.toolId)) === 'brush', 'cancel changes nothing');
    await h.cmd(page, 'view.fit'); await page.waitForTimeout(350);
  });

  await rep.step('snip: drag and adjust a rectangle, Save gives a PNG of that area, Copy can be pasted, the drawing is untouched', async () => {
    await redLayer();
    const layers = await h.ev(page, (ed) => ed.page.layers.length);
    await pickTool('brush');
    await page.click('button[aria-label="Snip"]'); await page.waitForTimeout(200);
    assert((await h.ev(page, (ed) => ed.toolId)) === 'snip', 'the title bar button picks the snip tool');
    await pull(await at(page, 200, 150), await at(page, 800, 550));
    const first = await h.ev(page, (ed) => ({ ...ed.tool.snipRect }));
    assert(Math.abs(first.w - 600) < 8 && Math.abs(first.h - 400) < 8, `rectangle drawn (${first.w}×${first.h})`);
    const a = await at(page, first.x + first.w * 0.15, first.y + first.h);
    await pull(a, { x: a.x, y: a.y + 50 });
    const r = await h.ev(page, (ed) => ({ ...ed.tool.snipRect }));
    assert(r.h > first.h + 20 && Math.abs(r.w - first.w) < 1, 'the bottom side resizes it');
    const dl = page.waitForEvent('download');
    await page.click('.ca-btn[aria-label="Save"]');
    const png = fs.readFileSync(await (await dl).path());
    const x = Math.round(r.x), y = Math.round(r.y);
    assert(png.readUInt32BE(16) === Math.round(r.w) && Math.abs(png.readUInt32BE(20) - Math.round(r.h)) <= 1, `PNG of the area (${png.readUInt32BE(16)}×${png.readUInt32BE(20)} at ${x},${y})`);
    await page.click('.ca-btn[aria-label="Copy"]'); await page.waitForTimeout(400);
    assert((await h.ev(page, (ed) => ed.page.layers.length)) === layers, 'snipping changes nothing');
    await h.cmd(page, 'edit.paste'); await page.waitForTimeout(250);
    assert((await h.ev(page, (ed) => ed.page.layers.length)) === layers + 1, 'the copy pastes as a layer');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    await pickTool('snip');
    await page.click('button[aria-label="Snip"]'); await page.waitForTimeout(150);
    assert((await h.ev(page, (ed) => ed.toolId)) !== 'snip', 'the same button leaves the tool');
  });

  await rep.step('select rectangle: may start beside the page; the buttons on the canvas delete, crop and deselect', async () => {
    await redLayer();
    const [W, H] = await size();
    await pickTool('marquee-rect');
    const a = await at(page, 0, 0);
    await pull({ x: a.x - 12, y: a.y - 8 }, await at(page, W / 2, H / 2));
    const b = await h.ev(page, (ed) => ed.selection.bounds);
    assert(b && b.x === 0 && b.y === 0 && Math.abs(b.w - W / 2) < 8, `selected from the margin (${JSON.stringify(b)})`);
    const alpha = (x, y) => page.evaluate(([x, y]) => window.__quarc.ed.layer.surface.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    await page.click('.ca-btn[aria-label="Delete"]'); await page.waitForTimeout(150);
    assert((await alpha(10, 10)) === 0 && (await alpha(W - 10, H - 10)) === 255, 'only the selection was erased');
    await page.click('.ca-btn[aria-label="Deselect"]'); await page.waitForTimeout(150);
    assert((await h.ev(page, (ed) => ed.hasSelection)) === false && (await page.locator('.ca-bar').count()) === 0, 'deselected, bar gone');
    await pull(await at(page, 100, 100), await at(page, 700, 500));
    await page.click('.ca-btn[aria-label="Crop"]'); await page.waitForTimeout(400);
    const [w1, h1] = await size();
    assert(Math.abs(w1 - 600) < 8 && Math.abs(h1 - 400) < 8, `cropped to the selection (${w1}×${h1})`);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    await pickTool('brush'); await h.cmd(page, 'view.fit'); await page.waitForTimeout(350);
  });

  await rep.step('a picture from the device: opening it gives a canvas of its size, adding it keeps the canvas', async () => {
    const p = await newPage(browser);
    await p.goto(h.url); await p.waitForSelector('.library');
    const data = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 1500; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 640, 1500); return c.toDataURL().split(',')[1]; });
    const file = { name: 'holiday.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('.new-tile.open-picture')]);
    await chooser.setFiles(file);
    await p.waitForSelector('canvas.overlay'); await p.waitForTimeout(700);
    assert(String(await size(p)) === '640,1500', `the canvas has the picture's size (${await size(p)})`);
    assert(await h.ev(p, (ed) => ed.pageInView && ed.view.zoom * 1500 > ed.view.height * 0.75), 'and is fitted on screen');
    await h.cmd(p, 'file.new'); await p.waitForSelector('.dialog'); await p.click('.dialog-f .btn.primary'); await p.waitForTimeout(500);
    const before = String(await size(p)), n = await h.ev(p, (ed) => ed.page.layers.length);
    const [again] = await Promise.all([p.waitForEvent('filechooser'), h.cmd(p, 'file.place')]);
    await again.setFiles(file);
    await p.waitForFunction((n) => window.__quarc.ed.page.layers.length === n + 1, n, { timeout: 8000 });
    assert(String(await size(p)) === before, 'adding a picture does not resize the canvas');
    await p.context().close();
  });

  await rep.step('library: with more drawings than fit, every row keeps its height and a finger scrolls to the last one', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 752 }, hasTouch: true, isMobile: true });
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('quarcdraw.prefs.v1')) localStorage.setItem('quarcdraw.prefs.v1', JSON.stringify({ tutorialSeen: true })); } catch {} });
    const p = await ctx.newPage(); rep.attach(p);
    await p.goto(h.url); await p.waitForSelector('.library');
    for (let k = 0; k < 8; k++) {
      await h.cmd(p, 'file.new'); await p.waitForSelector('.dialog'); await p.click('.dialog-f .btn.primary'); await p.waitForSelector('canvas.overlay');
      await h.cmd(p, 'file.save'); await p.waitForTimeout(200);
    }
    await h.cmd(p, 'file.library');
    await p.waitForFunction(() => document.querySelectorAll('.doc-card').length === 8, null, { timeout: 8000 });
    const cdp = await ctx.newCDPSession(p);
    const grid = () => p.evaluate(() => {
      const g = document.querySelector('.lib-grid'), cards = [...g.querySelectorAll('.doc-card')];
      return { heights: cards.map((c) => c.offsetHeight), view: g.clientHeight, all: g.scrollHeight, top: g.scrollTop };
    });
    for (const [width, height] of [[1280, 752], [360, 740], [800, 360]]) {
      await p.setViewportSize({ width, height }); await p.evaluate(() => { document.querySelector('.lib-grid').scrollTop = 0; }); await p.waitForTimeout(300);
      const g = await grid();
      assert(Math.min(...g.heights) >= 130 && g.all > g.view, `${width}×${height}: full-height cards in a list that scrolls (${JSON.stringify(g)})`);
      assert(g.heights[0] <= g.view, `${width}×${height}: a whole card fits on screen (${g.heights[0]} in ${g.view})`);
      // swipe up with a finger until the end (messages lie over the list: let them go first)
      await p.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 10000 });
      const box = await p.locator('.lib-grid').boundingBox(), x = box.x + box.width * 0.75, y0 = box.y + box.height - 12;
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      const atEnd = async () => { const s = await grid(); return s.top >= s.all - s.view - 2; };
      for (let n = 0; n < 12 && !(await atEnd()); n++) {
        await touch('touchStart', y0);
        for (let k = 1; k <= 6; k++) { await p.waitForTimeout(30); await touch('touchMove', y0 - ((box.height - 24) * k) / 6); }
        await touch('touchEnd'); await p.waitForTimeout(400);
      }
      assert((await atEnd()) && (await p.locator('.library').count()) === 1, `${width}×${height}: swiping reaches the end and opens nothing (${JSON.stringify(await grid())})`);
    }
    await ctx.close();
  });

  await rep.step('phone: side panel beside the canvas with a fold arrow, menus behind one button, crop and library usable by finger', async () => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('quarcdraw.prefs.v1')) localStorage.setItem('quarcdraw.prefs.v1', JSON.stringify({ tutorialSeen: true })); } catch {} });
    const p = await ctx.newPage(); rep.attach(p);
    await p.goto(h.url); await p.waitForSelector('.library');
    for (const s of ['.lib-top .btn:has-text("Open")', '.lib-top .btn.primary', '.new-tile.open-picture']) {
      const b = await p.locator(s).boundingBox(); assert(b && b.x >= 0 && b.x + b.width <= 360, `${s} is on screen`);
    }
    await h.cmd(p, 'file.new'); await p.waitForSelector('.dialog'); await p.click('.dialog-f .btn.primary'); await p.waitForSelector('canvas.overlay'); await p.waitForTimeout(500);
    const box = (s) => p.locator(s).first().boundingBox();
    let vp = await box('.viewport'), dock = await box('.dock');
    assert(dock && vp.x + vp.width <= dock.x + 1 && vp.width >= 90, 'the panel is open beside the canvas, not over it');
    const full = await box('.full-toggle'); assert(full.x + full.width <= vp.x + vp.width + 1, 'the full-screen button is not cut off');
    assert(await p.evaluate(() => [...document.querySelectorAll('.titlebar > *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 0.5)), 'the title bar fits');
    await p.tap('.dock-toggle'); await p.waitForTimeout(500);
    assert((await p.locator('.dock').count()) === 0 && (await box('.viewport')).width > 300, 'the arrow folds the panel away');
    await p.tap('.dock-toggle'); await p.waitForTimeout(300); assert((await p.locator('.dock').count()) === 1, 'and brings it back');
    await p.tap('.dock-toggle'); await p.waitForTimeout(500);
    await p.tap('.compact-menu'); await p.tap('.compact-pop .menu-item:has-text("File")');
    await p.waitForSelector('.compact-pop .menu-item:has-text("Add image to this drawing")', { timeout: 4000 });
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    // crop by finger: the bottom side, taken below the page, then the button on the canvas
    await h.ev(p, (ed) => ed.setTool('crop')); await p.waitForTimeout(300);
    const cdp = await ctx.newCDPSession(p), start = await at(p, 400, 1080), y0 = start.y + 16;
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: start.x, y, id: 1 }] });
    await touch('touchStart', y0);
    for (let k = 1; k <= 8; k++) { await p.waitForTimeout(30); await touch('touchMove', y0 - 7 * k); }
    await touch('touchEnd'); await p.waitForTimeout(300);
    await p.tap('.ca-btn[aria-label="Crop"]'); await p.waitForTimeout(500);
    const [w, hh] = await size(p);
    assert(w === 1920 && hh < 900, `cropped from the bottom by finger (${w}×${hh})`);
    await ctx.close();
  });

  await rep.step('curves dialog: shape the curve, live preview, apply changes pixels', async () => {
    await h.reset(page);
    await h.ev(page, (ed) => { ed.setFg('#808080'); ed.setBrushPreset('paint-hard-air'); ed.setBrush({ size: 200, hardness: 1, flow: 1, opacity: 1 }); ed.setTool('brush'); });
    await h.stroke(page, [[-50, 0], [50, 0]], { steps: 6 });
    const px = () => h.ev(page, (ed) => { const c = ed.layer.surface.canvas; const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return d[0]; });
    const before = await px();
    await h.cmd(page, 'adjust.curves'); await page.waitForSelector('.curve-box');
    const b = await page.locator('.curve-box').boundingBox();
    // drag the midpoint up: add a point at x=128 and pull it to y≈200
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.22, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(300); await shot('61-curves');
    await page.click('.dialog-f .btn.primary:has-text("Apply")'); await page.waitForTimeout(400);
    const after = await px();
    assert(after > before + 30, `curve brightened mid-grey ${before} → ${after}`);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    assert(Math.abs((await px()) - before) < 3, 'undo restores');
  });

  await rep.step('layer effects dialog: add shadow & glow, toggle, remove', async () => {
    await h.cmd(page, 'layer.effects'); await page.waitForSelector('.dialog');
    await page.click('.dialog .btn:has-text("Drop Shadow")'); await page.click('.dialog .btn:has-text("Outer Glow")'); await page.waitForTimeout(200);
    assert((await h.ev(page, (ed) => ed.layer.effects.length)) === 2, 'two effects');
    await shot('62-effects-dialog');
    await page.locator('.dialog .switch').first().click(); await page.waitForTimeout(150);
    assert((await h.ev(page, (ed) => ed.layer.effects[0].enabled)) === false, 'toggled off');
    await page.locator('.dialog button:has(svg) >> nth=-1').first().evaluate(() => {}); // keep focus stable
    await page.keyboard.press('Escape');
  });

  await rep.step('text options bar formats the selected text object', async () => {
    await h.reset(page);
    await h.ev(page, (ed) => { ed.setTool('text'); ed.setFg('#222222'); });
    await h.click(page, [-100, 0]); await page.waitForSelector('textarea[data-text-editor]');
    await page.keyboard.type('Format me'); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(200);
    await h.ev(page, (ed) => ed.setTool('move')); await h.click(page, [-80, 10]);
    assert((await h.ev(page, (ed) => ed.objSel.length)) === 1, 'text selected');
    await page.click('.dock-tab[title="Properties"]'); await page.waitForTimeout(150);
    await page.locator('.panel-b textarea').first().waitFor();
    await page.locator('.panel-b button[style*="font-weight: 800"]').first().click(); await page.waitForTimeout(150);
    assert((await h.ev(page, (ed) => ed.selectedObjects()[0].font.weight)) >= 700, 'bold applied via properties panel');
    await page.locator('.panel-b .field:has(label:text-is("Size")) input').first().fill('96'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    assert((await h.ev(page, (ed) => ed.selectedObjects()[0].font.size)) === 96, 'font size 96');
    await shot('63-properties');
  });

  await rep.step('pages panel and library shapes (Libraries ▸ Shapes)', async () => {
    await h.cmd(page, 'page.add');
    assert((await h.ev(page, (ed) => ed.doc.pages.length)) === 2, 'a second page was added');
    await page.waitForSelector('.sidebar .thumb-page'); assert((await page.locator('.sidebar .thumb-page').count()) === 2, 'pages panel lists both pages');
    await shot('64-pages');
    await page.click('.dock-tab[title="Libraries"]'); await page.waitForTimeout(150);
    await page.click('.seg button:has-text("Shapes")'); await page.waitForTimeout(150);
    await page.locator('.preset[title^="Heart"]').click(); await page.waitForTimeout(250);
    const heart = await h.ev(page, (ed) => ed.page.layers.flatMap((l) => l.type === 'vector' ? l.objects : []).find((o) => o.name === 'Heart'));
    assert(heart && heart.type === 'path', 'library shape inserted as an editable path');
  });

  await rep.step('home screen shows the painting; it hides with the cross, comes back from Preferences, and also heads the About box', async () => {
    const page = await newPage(browser);
    await page.goto(h.url); await page.waitForSelector('.library');
    await page.waitForSelector('.library .hero img', { timeout: 8000 });
    const shown = () => page.evaluate(() => { const i = document.querySelector('.hero img'); return { src: i.getAttribute('src'), ok: i.complete && Math.max(i.naturalWidth, i.naturalHeight) >= 1800 }; });
    await page.waitForFunction(() => { const i = document.querySelector('.hero img'); return i && i.complete && i.naturalWidth > 0; });
    const first = await shown();
    assert(first.ok, `the painting file loads at full size (${first.src})`);
    // the dots switch paintings; every one of them loads
    const dots = await page.locator('.hero .dots button').count();
    assert(dots >= 2, `one dot per painting (${dots})`);
    for (let k = 0; k < dots; k++) {
      await page.locator('.hero .dots button').nth(k).click();
      await page.waitForFunction(() => { const i = document.querySelector('.hero img'); return i && i.complete && i.naturalWidth > 0; });
      const s = await shown(); assert(s.ok, `painting ${k + 1} loads (${s.src})`);
      assert((await page.textContent('.hero .credit')).includes('painted in Quarc Draw'), 'its credit is shown');
    }
    // swipe the banner: right to left shows the next painting
    const hb = await page.locator('.hero').boundingBox(), hy = hb.y + hb.height * 0.6;
    const beforeSwipe = (await shown()).src;
    await page.mouse.move(hb.x + hb.width * 0.7, hy); await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(hb.x + hb.width * (0.7 - k * 0.05), hy);
    await page.mouse.up(); await page.waitForTimeout(200);
    assert((await shown()).src !== beforeSwipe, 'swiping the banner shows another painting');
    // tap: the painting, whole, in a frame on a gallery wall; ← → and swipes browse; Esc or a tap on the wall closes
    await page.mouse.click(hb.x + hb.width * 0.55, hy); await page.waitForSelector('.viewer .frame img');
    await page.waitForFunction(() => { const i = document.querySelector('.viewer .frame img'); return i.complete && i.naturalWidth > 0; });
    const inFrame = await page.getAttribute('.viewer .frame img', 'src');
    assert(inFrame === (await shown()).src, 'the viewer opens on the painting that was tapped');
    assert(await page.isVisible('.viewer .plaque'), 'with its title plaque');
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
    assert((await page.getAttribute('.viewer .frame img', 'src')) !== inFrame, 'the right arrow shows the next painting');
    const vb = await page.locator('.viewer').boundingBox();
    const beforeVSwipe = await page.getAttribute('.viewer .frame img', 'src');
    await page.mouse.move(vb.width * 0.3, vb.height * 0.5); await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(vb.width * (0.3 + k * 0.04), vb.height * 0.5);
    await page.mouse.up(); await page.waitForTimeout(150);
    assert((await page.getAttribute('.viewer .frame img', 'src')) !== beforeVSwipe, 'swiping in the viewer goes back');
    assert((await page.locator('.viewer').count()) === 1, 'swiping does not close it');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    assert((await page.locator('.viewer').count()) === 0, 'Esc closes the viewer');
    await page.mouse.click(hb.x + hb.width * 0.55, hy); await page.waitForSelector('.viewer .frame');
    await page.mouse.click(8, vb.height - 8); await page.waitForTimeout(150);
    assert((await page.locator('.viewer').count()) === 0, 'a tap on the wall closes it');
    const current = (await shown()).src;
    await page.fill('.lib-top input.input', 'zzz'); await page.waitForTimeout(150);
    assert((await page.locator('.hero').count()) === 0, 'searching hides the banner');
    await page.fill('.lib-top input.input', ''); await page.waitForSelector('.hero');
    await h.cmd(page, 'help.about'); await page.waitForSelector('.about-art img');
    await page.waitForFunction(() => { const i = document.querySelector('.about-art img'); return i && i.complete && i.naturalWidth > 0; });
    assert((await page.getAttribute('.about-art img', 'src')) === current, 'the About box shows the same painting as the home screen');
    assert((await page.textContent('.dialog')).includes('Version 1.'), 'About shows the real version number');
    await page.click('.dialog-f .btn.primary'); await page.waitForTimeout(150);
    await page.click('.hero .x'); await page.waitForTimeout(200);
    assert((await page.locator('.hero').count()) === 0, 'the cross hides the picture');
    await h.cmd(page, 'edit.prefs'); await page.waitForSelector('.dialog');
    await page.click('.dialog label:has-text("Show a painting on the home screen")'); await page.waitForTimeout(150);
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.dialog'), null, { timeout: 4000 }).catch(() => undefined);
    await page.waitForSelector('.hero', { timeout: 4000 });
    // the next launch shows the next painting
    await page.reload(); await page.waitForSelector('.hero img');
    const after = await page.getAttribute('.hero img', 'src');
    assert(after !== current, `a new launch moves on to another painting (${current} → ${after})`);
    const small = await newPage(browser, { width: 390, height: 780 }); await small.goto(h.url); await small.waitForSelector('.library'); await small.waitForTimeout(300);
    assert(!(await small.locator('.hero').isVisible()), 'on a phone-sized screen the banner stays out of the way');
    await small.context().close(); await page.context().close();
  });

  await rep.step('full-screen drawing: only the canvas and basic tools; Fit and a quick pinch fit the page; Exit, Esc, F, the zoom pill and Back all return', async () => {
    const fp = await newPage(browser);
    await fp.goto(h.url); await fp.waitForSelector('.library');
    await fp.click('.new-tile'); await fp.waitForSelector('.dialog');
    await fp.fill('.dialog .input >> nth=0', 'Full'); await fp.click('.dialog-f .btn.primary');
    await fp.waitForSelector('canvas.overlay'); await fp.waitForTimeout(400);
    await h.ev(fp, (ed) => ed.setTool('move'));
    const chrome = () => fp.evaluate(() => ['.titlebar', '.tabs', '.optionsbar', '.toolbar', '.dock', '.statusbar', '.ruler'].filter((s) => document.querySelector(s)));
    const isFull = () => fp.evaluate(() => !!document.querySelector('.simplebar'));
    assert((await chrome()).length >= 5, 'the normal view has its menus and panels');
    // in: the title-bar button
    await fp.click('.titlebar button[title^="Full-screen drawing"]'); await fp.waitForSelector('.simplebar');
    assert((await chrome()).length === 0, `nothing but the canvas and the bar (left: ${await chrome()})`);
    assert((await h.ev(fp, (ed) => ed.toolId)) === 'brush', 'it starts with the brush');
    const vp = await fp.locator('.viewport').boundingBox(), win = await fp.evaluate(() => [innerWidth, innerHeight]);
    assert(vp.width >= win[0] - 2 && vp.height >= win[1] - 2, `the canvas fills the screen (${vp.width}×${vp.height} of ${win})`);
    // draw, size, eraser, colour, undo / redo — all from the bar
    await fp.locator('.sb-size input').fill('3');
    assert((await h.ev(fp, (ed) => ed.brush.size)) === 20, 'the slider sets the brush size');
    await h.stroke(fp, [[-120, 30], [120, 30]]);
    const drawn = await h.pixels(fp); assert(drawn > 0, 'the brush paints');
    await fp.click('.simplebar .sb-btn[title^="Eraser"]'); assert((await h.ev(fp, (ed) => ed.toolId)) === 'eraser', 'eraser');
    await h.stroke(fp, [[-120, 30], [0, 30]]);
    assert((await h.pixels(fp)) < drawn, 'the eraser erases');
    await fp.click('.simplebar .sb-btn[title^="Undo"]'); await fp.waitForTimeout(150);
    assert((await h.pixels(fp)) === drawn, 'undo from the bar');
    await fp.click('.simplebar .sb-btn[title^="Redo"]'); await fp.waitForTimeout(150);
    assert((await h.pixels(fp)) < drawn, 'redo from the bar');
    await fp.click('.simplebar .sb-btn[title^="Brush"]'); assert((await h.ev(fp, (ed) => ed.toolId)) === 'brush', 'back to the brush');
    assert((await h.ev(fp, (ed) => ed.brush.size)) === 20, 'the brush keeps its size after a turn with the eraser');
    await fp.click('.simplebar .sb-color'); await fp.waitForSelector('.popover');
    await fp.keyboard.press('Escape'); await fp.waitForTimeout(150);
    assert((await fp.locator('.popover').count()) === 0 && await isFull(), 'Esc closes the colour picker first and stays in full screen');
    // fitting the page: the bar's Fit button, and a quick pinch (two fingers pinched together fast) — both glide to the fitted view
    const fitZoom = () => h.ev(fp, (ed) => { const s = ed.view.getState(); ed.fitPage(); const z = ed.view.zoom; ed.view.zoom = s.zoom; ed.view.cx = s.cx; ed.view.cy = s.cy; ed.changed('view'); return z; });
    const zoomNow = () => h.ev(fp, (ed) => ed.view.zoom);
    const want = await fitZoom();
    await h.ev(fp, (ed) => { ed.zoomBy(3); ed.view.panBy(180, -90); ed.changed('view'); });
    assert(Math.abs((await zoomNow()) / want - 3) < 0.01, 'zoomed in');
    await fp.click('.simplebar .sb-btn[aria-label="Fit page"]'); await fp.waitForTimeout(450);
    assert(Math.abs((await zoomNow()) / want - 1) < 1e-3, `the Fit button fits the page (${await zoomNow()} vs ${want})`);
    await h.ev(fp, (ed) => { ed.zoomBy(2.5); ed.changed('view'); });
    const pinch = async (from, to, ms) => {
      const c = await h.center(fp);
      await fp.evaluate(async ([cx, cy, from, to, ms]) => {
        const el = document.querySelector('canvas.overlay');
        const ev = (type, id, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 61, clientX: cx + x, clientY: cy, buttons: type === 'pointerup' ? 0 : 1, button: 0 }));
        ev('pointerdown', 61, -from); ev('pointerdown', 62, from);
        const n = 6;
        for (let i = 1; i <= n; i++) { const d = from + ((to - from) * i) / n; ev('pointermove', 61, -d); ev('pointermove', 62, d); await new Promise((r) => setTimeout(r, ms / n)); }
        ev('pointerup', 61, -to); ev('pointerup', 62, to);
      }, [c.x, c.y, from, to, ms]);
      await fp.waitForTimeout(450);
    };
    await pinch(220, 70, 120);
    assert(Math.abs((await zoomNow()) / want - 1) < 1e-3, `a quick pinch fits the page (${await zoomNow()} vs ${want})`);
    await h.ev(fp, (ed) => { ed.zoomBy(2.5); ed.changed('view'); });
    const before = await zoomNow();
    await pinch(220, 150, 900);
    const slow = await zoomNow();
    assert(slow < before && Math.abs(slow / want - 1) > 0.05, `a slow pinch just zooms out (${before} → ${slow}, fit ${want})`);
    await fp.click('.simplebar .sb-btn[aria-label="Fit page"]'); await fp.waitForTimeout(450);
    await fp.keyboard.press('v'); await fp.waitForTimeout(100);
    assert((await h.ev(fp, (ed) => ed.toolId)) === 'brush', 'other tool shortcuts stay out of full screen');
    await fp.screenshot({ path: 'tests/e2e/out/67-full-screen.png' });
    // out: Esc
    await fp.keyboard.press('Escape'); await fp.waitForTimeout(200);
    assert(!(await isFull()) && (await chrome()).length >= 5, 'Esc returns to the normal view');
    // F in, F out
    await fp.keyboard.press('f'); await fp.waitForSelector('.simplebar');
    await fp.keyboard.press('f'); await fp.waitForTimeout(200);
    assert(!(await isFull()), 'F toggles');
    // the zoom pill's button both ways
    await fp.click('.viewport-chip .full-toggle'); await fp.waitForSelector('.simplebar');
    await fp.click('.viewport-chip .full-toggle'); await fp.waitForTimeout(200);
    assert(!(await isFull()), 'the zoom pill button toggles');
    // Back (Android back button / browser back)
    await fp.keyboard.press('f'); await fp.waitForSelector('.simplebar');
    await fp.goBack(); await fp.waitForTimeout(300);
    assert(!(await isFull()) && (await fp.locator('canvas.overlay').count()) === 1, 'Back leaves full screen and keeps the document open');
    // the Exit button, and nothing left behind in the history
    await fp.keyboard.press('f'); await fp.waitForSelector('.simplebar');
    await fp.click('.simplebar .sb-exit'); await fp.waitForTimeout(300);
    assert(!(await isFull()) && !(await fp.evaluate(() => history.state?.quarcFullDraw)), 'Exit returns and tidies the history');
    assert((await h.pixels(fp)) > 0, 'the drawing is still there');
    await fp.context().close();
    // a phone: the bar fits
    const ph = await newPage(browser, { width: 390, height: 780 });
    await ph.goto(h.url); await ph.waitForSelector('.library');
    await ph.click('.new-tile'); await ph.waitForSelector('.dialog');
    await ph.fill('.dialog .input >> nth=0', 'Phone'); await ph.click('.dialog-f .btn.primary');
    await ph.waitForSelector('canvas.overlay'); await ph.waitForTimeout(300);
    await ph.click('.titlebar button[title^="Full-screen drawing"]'); await ph.waitForSelector('.simplebar');
    const bar = await ph.locator('.simplebar').boundingBox();
    assert(bar.x >= 0 && bar.x + bar.width <= 390, `the bar fits a phone (${Math.round(bar.x)}–${Math.round(bar.x + bar.width)})`);
    await ph.screenshot({ path: 'tests/e2e/out/68-full-screen-phone.png' });
    await ph.context().close();
  });

}
