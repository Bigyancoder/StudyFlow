# StudyFlow Reader — AI Edit Reference

Paste this whole file into any AI chat before asking for a change. It tells
the AI exactly which file owns which behavior, so it can jump straight to
the right ~50 lines instead of reading the whole project.

---

## 0. Ground rules for any AI editing this codebase

- **Module system**: classic `<script>` tags, NOT ES modules. Every file is
  an IIFE that attaches its public functions to `window.SF.<moduleName>`.
  Do not add `import`/`export` — it breaks opening `index.html` via
  `file://` in Chrome.
- **Shared state**: `SF.utils.state` (mutable object) and `SF.utils.dom`
  (cached element refs). Never re-query `document.getElementById` for
  something already in `dom.*` — but many one-off controls (sliders,
  toggles, selects) are queried live by id and are NOT cached; see §4.
- **Cross-module calls**: reference other modules as `SF.moduleName.fn()`
  inside function bodies, never destructured at the top of the file (avoids
  load-order issues — see §2 for the real dependency order).
- **Script load order** (`index.html`, must stay in this order):
  `utils → storage → sync → parser → scroll → tools → zoom → search → ui → main`
- Full narrative docs already exist in `docs/` — this file is the fast
  lookup table version of the same information.

---

## 1. Folder tree

```
studyflow/
├── index.html              All DOM structure. No inline logic except id/class wiring.
├── README.md
├── css/
│   ├── themes.css           :root design tokens + 7x [data-theme="..."] blocks
│   └── styles.css           Everything else: layout, components, animations
├── js/
│   ├── utils.js              [no deps]        SF.utils  — dom cache, state, showToast, updateTime
│   ├── storage.js            [utils]          SF.storage — IndexedDB + localStorage (pure data layer)
│   ├── sync.js                [utils, storage] SF.sync    — File System Access API (PC folder sync)
│   ├── parser.js              [utils, storage] SF.parser  — text → HTML (headings/questions/markdown/LaTeX/highlights)
│   ├── scroll.js               [utils, →tools] SF.scroll  — auto-scroll/teleprompter engine
│   ├── tools.js                 [utils, storage, →ui, →scroll] SF.tools — appearance/tools tab + settings persistence
│   ├── zoom.js                   [utils, →tools] SF.zoom  — Ctrl+MouseWheel font zoom
│   ├── search.js                  [none]        SF.search — EMPTY placeholder, no feature yet
│   ├── ui.js                       [utils, storage, →sync, →parser, →scroll] SF.ui — screens/library/editor/reader/highlights/shortcuts
│   └── main.js                      [everything] entry point — DOMContentLoaded → boot sequence
├── docs/                    Narrative documentation (architecture, migration history, bug list)
└── assets/{icons,images,fonts}/   Empty, reserved
```
`→module` = calls into that module lazily at runtime only (not a load-order dependency).

---

## 2. "I want to change X" → go here

| You want to... | Edit this file | Function/selector |
|---|---|---|
| Change a color, spacing, font, border-radius, shadow | `css/styles.css` | search the class name shown in browser devtools |
| Add/change a theme, or tweak theme colors | `css/themes.css` | `[data-theme="name"]` block |
| Add a new page/screen | `index.html` (`.screen` div) + `js/ui.js` | `switchScreen()`, `dom.screens` in `utils.js` |
| Change library grid / file & folder cards | `js/ui.js` | `loadLibrary()`, `renderItem()` |
| Change breadcrumb behavior | `js/ui.js` | `updateBreadcrumb()` |
| Change how documents are saved/loaded to IndexedDB | `js/storage.js` | `putDocument`, `getDocumentById`, `getItemsByParent` |
| Change auto-save interval/logic | `js/main.js` | `setInterval(...)` near bottom of `initApp()` |
| Change "Sync PC Folder" behavior | `js/sync.js` | `connectFileSystem`, `syncFromPC`, `syncToPC` |
| Change heading/question auto-detection rules | `js/parser.js` | `parseContent()` — regex logic |
| Change Markdown emphasis (`**bold**`, `*italic*`) | `js/parser.js` | `parseContent()`, near the end (`html.replace(/\*\*\*/...)`) |
| Change LaTeX rendering / delimiters | `js/parser.js` | `renderLaTeX()` |
| Change auto-scroll speed math/physics | `js/scroll.js` | `startScroll()` loop function |
| Change scroll speed slider range/behavior | `index.html` (`#scroll-speed` input) + `js/scroll.js` | `initScrollEvents()` |
| Add/change a keyboard shortcut | `js/ui.js` | `initUIEvents()` → `window.onkeydown` block |
| Change Ctrl+Wheel zoom behavior | `js/zoom.js` | `initZoomEvents()` |
| Change highlight/"Quotes" capture or rendering | `js/ui.js` | `showSelectionMenu`, `renderHighlights`, `window.jumpToHighlight`, `window.deleteHighlight` |
| Change how highlights are stored | `js/storage.js` | `getHighlights`, `setHighlights` |
| Add/change an appearance control (new slider/toggle in toolbar) | `index.html` (add control) + `js/tools.js` | `initToolsEvents()`, `saveGlobalSettings()`, `loadGlobalSettings()` |
| Change what gets persisted across sessions/reloads | `js/storage.js` | `saveSessionState`, `loadSessionState`, `getGlobalSettings`, `setGlobalSettings` |
| Change Focus Mode behavior | `js/ui.js` + `css/styles.css` | `toggle-focus-btn` handler in `initUIEvents()`; `.focus-mode` CSS rules |
| Change background image upload feature | `js/ui.js` | `handleBgUpload`, `applyBackground` |
| Change outline tab generation | `js/ui.js` | `generateOutline()` |
| Change toast notification style/timing | `js/utils.js` + `css/styles.css` | `showToast()`; `.toast` CSS rule |
| Implement full-text search (currently placeholder) | `js/search.js` | build out `SF.search = {...}`, wire a call site in `ui.js`/`index.html` |
| Add a new module entirely | new `js/yourfile.js` + `index.html` `<script>` tag | add script tag BEFORE `main.js`, follow the IIFE + `SF.yourModule = {...}` pattern |

---

## 3. Shared state reference (`SF.utils.state`)

| Field | Type | Owned/mutated by |
|---|---|---|
| `db` | IDBDatabase | `main.js` sets once; read everywhere |
| `currentFolderId` | `'root'` \| number | `ui.js` (library navigation) |
| `folderPath` | Array<{id,name}> | `ui.js` (breadcrumb trail) |
| `currentDocId` | number \| null | `ui.js` (open document) |
| `isScrolling` | boolean | `scroll.js` |
| `scrollSpeed` | number 1–100 | `scroll.js`, `tools.js`, `ui.js` (keyboard ↑/↓) |
| `animationFrameId` | number | `scroll.js` internal |
| `isFocusMode` | boolean | `ui.js` |
| `mouseTimeout` | — | **unused** (dead field, preserved from original) |
| `selectionMenu` | HTMLElement \| null | `ui.js` highlight popup |
| `highlights` | — | **unused** (dead field, preserved from original) |
| `preciseScrollPos` | number | `scroll.js` internal |
| `directoryHandle` | FileSystemDirectoryHandle \| null | `sync.js` |

## 3b. Cached DOM refs (`SF.utils.dom`)

`screens{library,editor,reading}`, `libraryList`, `breadcrumbContainer`,
`backBtn`, `homeBtn`, `homeBgUpload`, `textInput`, `docTitleInput`,
`readerContent`, `scrollContainer`, `outlineList`, `highlightsListEl`,
`toast`, `root` (`<html>`), `body`.

Everything else (sliders, selects, toggles, tab buttons, per-screen action
buttons) is queried live via `document.getElementById('...')` inside the
function that needs it — not cached. Full id list in §4.

---

## 4. All DOM ids (for cross-checking HTML ↔ JS ↔ CSS)

**Referenced by JS** (must exist in `index.html` or the feature silently breaks):
`auto-heading-toggle`, `auto-question-toggle`, `back-to-library`, `bg-blur`,
`blur-val`, `connect-fs-btn`, `current-time`, `doc-title`,
`download-doc-btn`, `editor-screen`, `exit-btn`, `font-family`,
`font-size`, `font-size-val`, `heading-color-picker`, `highlights-list`,
`home-bg-upload`, `lib-back-btn`, `lib-home-btn`, `library-breadcrumb`,
`library-list`, `new-doc-btn`, `new-folder-btn`, `outline-list`,
`para-color-picker`, `print-btn`, `reader-content`,
`reader-scroll-container`, `reading-ruler`, `reading-screen`,
`ruler-toggle`, `save-doc-btn`, `scroll-play-btn`, `scroll-speed`,
`setup-screen`, `speed-val`, `start-reading-btn`, `text-input`,
`text-width`, `theme-select`, `toast`, `toggle-focus-btn`, `width-val`.
(`dynamic-bg-style` is created at runtime by `applyBackground()` — not in HTML by default, that's expected.)

**In HTML but NOT wired to any JS** (exist, do nothing — see §6):
`brightness`, `file-input`, `fullscreen-btn`, `line-height`,
`line-height-val`, `para-space`, `para-space-val`, `reading-time`,
`save-bookmark-btn`, `word-count`.
→ `brightness`, `line-height`, `para-space` ARE wired, just via the generic
`syncS()` loop in `tools.js`, not a literal id string match — false
negative in a naive grep, they work fine.
→ `fullscreen-btn`, `save-bookmark-btn`, `reading-time`, `word-count` are
genuinely inert (see §6).

**Tab panes** (`tab-appearance`, `tab-outline`, `tab-highlights`,
`tab-tools`) are targeted via template string in `initUIEvents()`
(`` `tab-${btn.dataset.tab}` ``), not literal ids — another grep false
negative, also fine.

---

## 5. CSS variables (set in `themes.css`, some overridden live by JS)

Defined in `:root` / `[data-theme]`: `--transition-speed`, `--border-radius`,
`--toolbar-width`, `--text-width`, `--font-size`, `--line-height`,
`--para-space`, `--text-align`, `--bg-blur`, `--heading-color`,
`--para-color`, `--bg-color`, `--text-color`, `--accent-color`,
`--glass-bg`, `--glass-border`, `--input-bg`.

Set only via JS at runtime (not in any CSS file — normal, by design):
`--brightness` (tools.js `syncS`), `--font-family` (tools.js).

---

## 6. Known dead code / inert UI (do not "fix" without being asked — see `docs/BUG_REPORT.md`)

- `#fullscreen-btn` click does nothing (only the `F` key works).
- `#save-bookmark-btn` click does nothing.
- Clicking "💾 Save" never shows the "Document Saved" toast (event object
  passed as the `silent` arg makes it always truthy). Auto-save correctly
  stays silent.
- `#word-count`, `#reading-time` — stats shown in the toolbar are never
  populated by any function (dead display fields).
- `state.mouseTimeout`, `state.highlights` — unused fields.
- "New Folder" logic is duplicated (toolbar button + library card each run
  their own copy) rather than sharing one function.

---

## 7. How to brief an AI for a specific change (template)

```
I'm editing StudyFlow Reader. Reference doc: [paste this file].
Change requested: <describe the change>
Expected file(s) to touch, per the reference: <name them from §2>
Constraint: keep everything else byte-identical; don't touch other modules
unless the change genuinely requires it.
```
