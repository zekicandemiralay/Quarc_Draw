# Quarc Draw — notes for Claude sessions

Layered raster + vector drawing studio in the QuarcNet suite. It is a drawing app only: notes and PDF reading belong to Quarc Notes / Quarc Reader (v1.0.0 had Notes and Reader workspaces inside Draw; they were removed on purpose — do not bring them back). Package `com.quarc.draw`,
GitHub `zekicandemiralay/Quarc_Draw`, web port **4009** on `quarcnet0.tail84500c.ts.net`. See README.md for features and the
exact commands.

## Layout

`frontend/` (Vite + React + TypeScript, Canvas 2D; tests in `frontend/tests`), `backend/` (zero-dependency Node sync server),
`desktop/` (Tauri 2, Windows/macOS/Linux, bundled page), `mobile/` (Capacitor 6 Android), plus docker-compose.yml, deploy.sh,
check.sh, backup.sh, restore.sh and `.github/workflows/{tests,desktop-release}.yml`.

## Decisions worth knowing

- **Local-first.** Drawing never needs an account. The shared Quarc login (quarc-auth cookie `token`, HS256 JWT, same
  `JWT_SECRET` as every app) only turns on sync (`frontend/src/app/account.ts`, `sync/providers.ts` `QuarcServerProvider`,
  `backend/src/index.mjs`). Documents are stored under the account **id** (`users/<sha256(id)>/…`).
- **Sync wire format is a contract:** `GET /api/ping`, `GET /api/docs`, `GET|PUT|DELETE /api/docs/:id` (raw `.qdraw`, headers
  `X-Title`, `X-Modified`, `X-Base-Rev`; answers `X-Rev`, `X-Modified`; stale base rev → 409 `{rev}`), `GET /api/events` (SSE
  `change`). The engine (`sync/engine.ts`) relies on `rev` being opaque and changing on every write.
- **Desktop apps carry their own page** (like Quarc Weather on Windows): `desktop/dist` is a placeholder in git, CI builds the
  frontend with `VITE_API_URL` and copies it in. No service worker in the native apps (`main.tsx` skips it on
  `tauri.localhost` / `https://localhost` / when `__TAURI__` or Capacitor exists) — a worker there once left Quarc Weather blank.
- **Quarc Store single sign-on** (Android plugin, Windows commands) is the standard kit: `frontend/src/lib/storeSso.js` and
  `desktop/src-tauri/src/quarc_sso*.rs` are copies of `Quarc_Store/sso-kit` — refresh them with the kit, don't fork them. The
  Windows page is `http://tauri.localhost`, which `window_may_use` in the kit accepts.
- **No `window.prompt/confirm`:** some webviews block them. Use `confirmThen` / `askText` / `openDialog('prompt', …)` from
  `app/bus.ts`.
- **Drawing performance is a design constraint** (tablets): a stroke must only touch what it changes. `ui/canvas/viewRenderer.ts`
  repaints just the stroke's dirty rectangle (`Editor.requestRenderRect`; full repaint when a layer has effects or pages overlap)
  and caches the layers under the painted layer; `brush/engine.ts` composites once per input batch (`Tool.moveEnd`), keeps its two
  page-sized canvases for the next stroke (valid only while `RasterSurface.version` is unchanged — any `surface.ctx` access
  counts as a change) and saves undo pixels as canvases of the touched tiles (never `getImageData` on a layer: the first readback
  moves the canvas off the GPU and stalls ~100 ms). Don't re-render the React status bar per pointer move. Measure with
  `npm run perf` (frames per second) — the `render` e2e group checks incremental repaints equal a full repaint.
- **Canvas reads: the traps behind the low frame rates** (measured in Chrome, December 2026):
  - Make contexts with `ctx2d` (`core/util.ts`). It always declares `willReadFrequently`; a context made without it is moved to
    the CPU for good on its second `getImageData`. The first call on a canvas decides — a later flag is ignored.
  - Never read from a GPU canvas once per dab (milliseconds each, however small). Wet brushes read 128 px blocks of the preview
    once per flush (`under`) and tint one black tip shape into a ring of reused canvases (`tintedTip`).
  - Blur / sharpen / dodge / burn work on a CPU copy, loaded in 256 px squares as the brush reaches them (`need`). Fill it with
    `getImageData`/`putImageData`: a CPU canvas filled by `drawImage` from another stays ~100× slower to read. That round trip
    is lossy (±1 on half-transparent pixels), so each stamp also goes onto the exact preview and the copy is never written back.
- **Saving while drawing:** `saveEditor` runs one save per editor at a time, and both `storeEditor` (history revision) and
  `encodeSurface` (surface version) note what they are saving *before* the slow encoding — noting it afterwards lost strokes.
- **The home-screen paintings** (`frontend/public/art/*.webp`, listed in `src/ui/paintings.ts`; the `Library.tsx` `Hero` shows a
  different one each launch, swipe/dots switch, tap opens `PaintingViewer` — full screen in a gilded frame; the About box shows the
  same one) were made
  in the app by `frontend/scripts/paint-artwork.mjs` + `scripts/artwork/kit.js` + one file per picture (`harbour-at-dusk.js`,
  `sunflowers.js`, `campfire-by-the-lake.js`; `node scripts/paint-artwork.mjs --piece <name> --final --web`, seeded and reproducible (`--open <file.qdraw> --drop "Layer,Layer" <phases>` redoes only the last phases of a saved picture, see art/README.md); full-size `.qdraw`/`.png` are in
  `art/`, git-ignored; see art/README.md). Shown only on the home screen and in About, hidden on phones, switchable in Preferences —
  don't spread them around the app.
- **Full-screen drawing** (`app/fullDraw.ts`, `ui/SimpleBar.tsx`, command `view.fullscreen`, key `F`): App hides every panel and
  `CanvasView bare` drops the rulers. Ways out: Exit, Esc, F, the zoom-pill button, Back (a `history.pushState` entry — Android's
  Back button goes through it). Screen: Tauri `setFullscreen` (capability `core:window:allow-set-fullscreen`), Android our
  `QuarcScreenPlugin` (immersive bars; Capacitor cancels the web Fullscreen API at once), browsers `requestFullscreen`.
  Brush-family tools keep their own live settings across tool switches (`Editor.toolBrushLive`). Fitting the page: the bar's Fit
  button, the zoom pill, `Ctrl+0` and a quick pinch (`controller.ts`: two fingers, <420 ms, distance ×<0.62, no twist) all call
  `Editor.fitPageSmooth` (a 230 ms glide that any new pointer or wheel stops).
- **Crop, Snip, selection** (`tools/rectHandles.ts`, `cropTool.ts`, `snipTool.ts`, `ui/CanvasActions.tsx`): a side can be grabbed
  anywhere along it, with a finger-sized reach, also from outside the page (tools compute page coordinates from `e.world`, not
  `e.local`). Their buttons are on the canvas; `Editor.fitForHandles` keeps the page clear of that bar.
- **Narrow screens** (user tests on phone and tablet): the side panel stays beside the canvas (never over it) and folds with the
  arrow on its edge, open by default; below 980 px the menus are `CompactMenu`; at 760 px the library filters become a row.
  Android's file chooser drops extensions it has no media type for, so the native app opens with no `accept` filter.
  The library grid needs `grid-auto-rows: max-content`: its cards clip, so automatic rows get crushed to fit and nothing
  scrolls. Check library changes with more drawings than fit on screen, not with an empty one.
- **Saving files:** everything goes through `saveBlob` / `downloadBlob` in `core/util.ts` (Android share sheet, Tauri Save dialog,
  browser download).
- One undecodable remote document must not stop the sync round (`sync/engine.ts` skips it and logs it); sign-in, network and
  server errors still end the round.

## Tests

`cd backend && npm test` (12), `cd frontend && npm run typecheck && npm test` (44) and `node tests/e2e/run.mjs [group]` after
`npm run build` (72 steps, needs Edge/Chrome; the backend is started by the suite with the development login `--dev-auth`,
password `dev`; `E2E_DEBUG=1` shows its output). The sync group is timing-sensitive: do not run it while Docker/Gradle builds
are hogging the machine. Desktop: `cd desktop/src-tauri && cargo test`.

## Release

Tag `vX.Y.Z` → Windows/macOS/Linux installers + signed APK `Quarc-Draw-Android.apk`; versionCode = MAJOR*10000+MINOR*100+PATCH.
Signing key `mobile/quarc-draw.keystore` (alias `quarc-draw`, password in `mobile/keystore-password.txt`, both git-ignored; GitHub
secrets `KEYSTORE_BASE64` / `KEYSTORE_PASSWORD`). Never regenerate it: an installed app can only be updated with the same key.
GitHub's macOS runners are sometimes unavailable (job "cancelled … not acquired by Runner"): re-run the failed job.
