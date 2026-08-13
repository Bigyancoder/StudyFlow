# Changelog

## [Unreleased] — Modular architecture migration

### Changed
- Restructured the project from a flat `index.html` / `app.js` /
  `styles.css` layout into `css/`, `js/`, `docs/`, and `assets/` folders
  per the target architecture.
- Split `app.js` (~570 lines, single closure) into 10 single-responsibility
  files under `js/`: `main`, `storage`, `sync`, `ui`, `parser`, `scroll`,
  `zoom`, `search`, `tools`, `utils`.
- Split `styles.css` into `css/styles.css` (layout/components) and
  `css/themes.css` (design tokens + theme variants).
- Updated `index.html`'s `<link>`/`<script>` references to the new paths.
- Added this `docs/` folder (new — did not exist previously).

### Not changed
- No feature was added, removed, redesigned, or optimized.
- No HTML element, id, or class was renamed.
- No CSS rule was altered.
- No algorithm (parsing, auto-scroll physics, highlight matching) was
  rewritten — only relocated.
- All pre-existing quirks documented in `BUG_REPORT.md` were left intact.

### Added
- `docs/*.md` documentation set.
- `js/search.js` — empty placeholder module (no corresponding feature
  existed pre-migration; confirmed with project owner to keep as an empty
  file for future use).
- `assets/{icons,images,fonts}/` — empty folders reserved for future assets.
