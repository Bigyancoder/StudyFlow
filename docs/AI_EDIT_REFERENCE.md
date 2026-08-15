# StudyFlow Reader — AI Edit Reference

Paste this file into any AI chat before asking for a change. It provides the exact file ownership, module boundaries, shared state model, and DOM element mappings for rapid and safe changes.

---

## 0. Ground Rules for Code Changes

- **Module System**: Classic `<script>` tags, NOT ES modules. Every module is an IIFE attaching its public interface to `window.SF.<moduleName>`. Do not introduce ES `import`/`export` syntax, which breaks opening `index.html` via `file://` protocols.
- **Shared State**: `SF.utils.state` (mutable state object) and `SF.utils.dom` (cached core DOM references).
- **Cross-Module Invocations**: Reference other modules via `SF.<moduleName>.<method>()` at runtime inside function bodies.
- **Script Load Order** (`index.html`, strictly preserved):
  `utils → storage → sync → parser → scroll → tools → zoom → search → ui → main`
- **Zero Build Step**: Pure vanilla JavaScript (ES2022+), CSS custom properties, HTML5, and IndexedDB v8. Use HTTPS or localhost to verify Service Worker and File System Access behavior.

---

## 1. Folder & Module Structure

```
studyflow/
├── index.html              Single-page application layout & modal overlays
├── README.md               Main project overview, manual, and architectural guide
├── manifest.webmanifest    PWA manifest configuration
├── sw.js                   Service Worker offline shell & dynamic cache
├── css/
│   ├── themes.css          Design tokens + 11x [data-theme="..."] color palettes
│   └── styles.css          Layouts, animations, components, print worksheets
├── js/
│   ├── utils.js            [no deps]         SF.utils   — dom cache, state, showToast, updateTime
│   ├── storage.js          [utils]           SF.storage — IndexedDB v8, settings, branding, demo data
│   ├── sync.js             [utils, storage]  SF.sync    — Chromium File System Access API sync
│   ├── parser.js           [utils, storage]  SF.parser  — Markdown, LaTeX/KaTeX, custom tags, heuristics
│   ├── scroll.js           [utils, →tools]   SF.scroll  — Teleprompter auto-scroll engine & UI
│   ├── tools.js            [utils, storage]  SF.tools   — Appearance, themes, typography & preferences
│   ├── zoom.js             [utils, →tools]   SF.zoom    — Ctrl+Wheel font zoom scaling
│   ├── search.js           [none]            SF.search  — In-memory tokenized search & snippet highlighter
│   ├── ui.js               [all modules]     SF.ui      — Screens, whiteboard, export/import, modals
│   └── main.js             [all modules]     Bootloader — DOMContentLoaded & app initialization
├── docs/                   Technical guides, architecture, portfolio, changelog
└── assets/
    ├── icons/              SVG application icons (studyflow-icon.svg)
    ├── images/             Media assets directory
    └── fonts/              Typography assets directory
```

---

## 2. "I want to change X" → File Dispatch Map

| You want to... | Edit this file | Primary functions / selectors |
|---|---|---|
| Adjust color tokens, spacing, animations | `css/styles.css` | Inspect class selector in devtools |
| Add, edit, or adjust one of the 11 themes | `css/themes.css` | `[data-theme="<name>"]` rule blocks |
| Add or modify a top-level application screen | `index.html` + `js/ui.js` | `.screen` markup, `switchScreen()` in `ui.js` |
| Change library cards, filters, or sorting | `js/ui.js` | `loadLibrary()`, `renderItem()`, filter handlers |
| Modify IndexedDB schema or document CRUD | `js/storage.js` | `openDatabase()`, `putDocument()`, `getItemsByParent()` |
| Adjust PC Folder Linking / File Sync | `js/sync.js` | `pickAndConnect()`, `syncFromPC()`, `syncToPC()` |
| Update text-to-HTML parser / auto-detection | `js/parser.js` | `parseContent()`, `classifyLine()`, heuristics |
| Tweak LaTeX formulas or math rendering | `js/parser.js` | `renderLaTeX()`, LaTeX delimiter extractors |
| Change auto-scroll physics or UI controls | `js/scroll.js` | `startScroll()`, `loop()`, `updatePlayButtonUI()` |
| Add or adjust appearance toolbar sliders/toggles | `js/tools.js` + `index.html` | `initToolsEvents()`, `saveGlobalSettings()`, `loadGlobalSettings()` |
| Modify client-side search engine | `js/search.js` | `buildIndex()`, `query()`, `generateSnippet()` |
| Adjust interactive whiteboard features | `js/ui.js` + `css/styles.css` | `initWhiteboard()`, canvas event handlers |
| Modify export engines (PDF, Worksheet, HTML) | `js/ui.js` | `exportDocument()`, `generateStandaloneHtml()` |
| Adjust file imports (PDF, DOCX, Markdown, Text) | `js/ui.js` | `handleMultiFileImport()`, `extractTextFromDocx()`, `extractTextFromPdf()` |
| Update teacher branding profile settings | `js/storage.js` + `js/ui.js` | `getBrandingProfile()`, `setBrandingProfile()`, `renderReaderBranding()` |

---

## 3. Shared State Reference (`SF.utils.state`)

| Field | Type | Description |
|---|---|---|
| `db` | `IDBDatabase` | Active IndexedDB instance (`StudyFlowDB` v8) |
| `currentFolderId` | `'root'` \| `number` | Active parent folder ID in library view |
| `folderPath` | `Array<{id, name}>` | Hierarchical navigation breadcrumb stack |
| `currentDocId` | `number` \| `null` | Active open document ID |
| `navStack` | `Array<string>` | Screen history stack for navigation back button |
| `isScrolling` | `boolean` | Teleprompter active state |
| `scrollSpeed` | `number` (1–100) | Current auto-scroll speed |
| `animationFrameId`| `number` \| `null` | Active `requestAnimationFrame` handle |
| `isFocusMode` | `boolean` | Minimal distraction-free reader mode |
| `selectionMenu` | `HTMLElement` \| `null` | Active text selection popup toolbar |
| `preciseScrollPos`| `number` | Floating-point scroll displacement |
| `directoryHandle` | `FileSystemDirectoryHandle` \| `null` | Linked local PC folder handle |
| `whiteboardData` | `string` \| `null` | Serialized canvas drawing data |

---

## 4. Key DOM Elements

- **Screens**: `#setup-screen` (Library), `#editor-screen` (Editor), `#reading-screen` (Reader)
- **Library Toolbar**: `#library-search`, `#new-doc-btn`, `#new-folder-btn`, `#import-multi-file-input`, `#home-tools-btn`, `.lib-tab-btn`
- **Editor Controls**: `#doc-title`, `#doc-class`, `#doc-subject`, `#doc-chapter`, `#doc-topic`, `#text-input`, `#save-doc-btn`, `#start-reading-btn`
- **Reader Controls**: `#read-back-editor-btn`, `#classroom-mode-btn`, `#export-suite-btn`, `#whiteboard-toggle-btn`, `#scroll-play-btn`, `#scroll-speed`
- **Appearance & Tools**: `#theme-select`, `#text-width`, `#brightness`, `#bg-blur`, `#font-size`, `#line-height`, `#para-space`, `#font-family`
- **Whiteboard**: `#whiteboard-panel`, `#whiteboard-canvas`, `#whiteboard-color`, `#whiteboard-size`, `#whiteboard-eraser-btn`, `#whiteboard-clear-btn`
- **Offline Lesson Tools**: `#lesson-overview-btn`, `#normalize-formatting-btn`, `#add-practice-template-btn`

---

## 5. CSS Custom Properties

- **Theme Palettes** (`css/themes.css`): `--bg-color`, `--text-color`, `--text-muted`, `--accent-color`, `--accent-hover`, `--glass-bg`, `--glass-border`, `--input-bg`, `--card-bg`, `--card-border`, `--heading-color`, `--question-color`, `--para-color`, `--badge-bg`, `--badge-text`.
- **Reader Customization Tokens** (`css/styles.css` / dynamic JS): `--text-width`, `--font-size`, `--line-height`, `--para-space`, `--bg-blur`, `--brightness`, `--font-family`.
