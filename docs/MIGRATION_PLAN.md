# Migration Plan (Historical Archive)

> This document records the completed 2.0 modularization. It is not the current release checklist; use `README.md`, `ARCHITECTURE.md`, and `AI_EDIT_REFERENCE.md` for current behavior and maintenance guidance.

## Goal
Reorganize the single-file `app.js` / `styles.css` / `index.html` project
into the modular folder structure below, with **zero behavior change**.

```
css/{styles.css,themes.css}
js/{main,storage,sync,ui,parser,scroll,zoom,search,tools,utils}.js
docs/*.md
assets/{icons,images,fonts}/
```

## Process followed
1. **Full read of the existing codebase** — every function, variable, event
   listener, storage mechanism, and DOM dependency in `app.js`, `index.html`,
   and `styles.css` was catalogued before any code was written.
2. **Target architecture mapped feature-by-feature** against the existing
   code (see `FEATURE_REGISTRY.md`). One gap was found — `search.js` has no
   corresponding source feature — and confirmed with the project owner
   before proceeding (create as an empty placeholder).
3. **Module boundaries chosen by responsibility**, not by mechanically
   splitting the file in half:
   - `storage.js` — pure data layer (IndexedDB + localStorage), no DOM access.
   - `sync.js` — File System Access API only.
   - `parser.js` — text-in, HTML-string-out; touches only `#reader-content` for KaTeX.
   - `scroll.js` — auto-scroll engine only.
   - `tools.js` — appearance/tools tab controls + settings persistence.
   - `zoom.js` — one feature, one file.
   - `ui.js` — screens, library, editor, reading-content orchestration,
     highlights, and global keyboard shortcuts (the coordination layer that
     ties the others together).
   - `utils.js` — the only module with no dependencies; owns shared DOM
     cache and shared mutable state so every other module has one source
     of truth (mirroring the single closure the original code used).
4. **Module mechanism**: classic scripts + shared `window.SF` namespace,
   *not* ES `import`/`export` — see `ARCHITECTURE.md` for why (file://
   compatibility).
5. **CSS split**: theme tokens and `[data-theme]` blocks moved to
   `themes.css`; everything else (layout, components) stayed in `styles.css`,
   unchanged, referencing the same custom properties.
6. **Verification pass** (see checklist below) before delivery.

## Verification checklist
- [x] Every function in the original `app.js` exists somewhere in `js/`.
- [x] Every event listener from `setupEventListeners()` is wired (split
      across `initUIEvents`, `initScrollEvents`, `initToolsEvents`,
      `initZoomEvents`, all called from `main.js`).
- [x] No CSS selector or custom property renamed or removed.
- [x] No HTML `id`/`class` renamed, added, or removed.
- [x] `index.html` script/link paths point at the new file locations.
- [x] Historical migration state captured. Later maintenance releases may fix defects and update `BUG_REPORT.md` and `CHANGELOG.md` independently.
- [x] Runnable by double-clicking `index.html` — no build step, no server,
      no ES-module CORS restriction.
