# Feature Registry

Every feature from the original `app.js`, and which module now owns it.

| Feature | Owning module | Notes |
|---|---|---|
| IndexedDB init (`StudyFlowDB` v7, `items`/`settings` stores) | `storage.js` | `openDatabase()` |
| CRUD for documents & folders | `storage.js` | `getItemsByParent`, `addItem`, `deleteItemById`, `getDocumentById`, `putDocument` |
| Session restore (last screen/doc/folder) | `storage.js` (persistence) + `main.js` (orchestration) | `saveSessionState` / `loadSessionState` |
| Per-document highlights ("Quotes") storage | `storage.js` | `getHighlights` / `setHighlights`, backed by `localStorage` |
| Global appearance/tool settings persistence | `storage.js` (raw get/set) + `tools.js` (gather/apply) | `studyflow_final_settings` |
| PC folder sync ("Sync PC Folder") | `sync.js` | File System Access API, `connectFileSystem`/`syncFromPC`/`syncToPC` |
| Screen switching (library/editor/reading) | `ui.js` | `switchScreen` |
| Library browser (list, breadcrumb, new file/folder, delete) | `ui.js` | `loadLibrary`, `renderItem`, `deleteItem`, `updateBreadcrumb` |
| Library background image upload | `ui.js` | `handleBgUpload`, `applyBackground` |
| Document editor (open/save/download) | `ui.js` | `openDocument`, `saveDocument` |
| Auto-save (15s interval while editor is open) | `main.js` | calls `SF.ui.saveDocument(true)` |
| Text → HTML parsing (headings, questions, Markdown emphasis, LaTeX extraction, highlight marking) | `parser.js` | `parseContent` |
| KaTeX rendering | `parser.js` | `renderLaTeX` |
| Reading content orchestration (parse + outline + LaTeX + highlights) | `ui.js` | `updateReaderContent` |
| Outline tab | `ui.js` | `generateOutline` |
| Highlight capture (selection menu), Quotes tab, jump-to-highlight, delete highlight | `ui.js` | `showSelectionMenu`, `renderHighlights`, `window.jumpToHighlight`, `window.deleteHighlight` |
| Auto-scroll engine (play/pause, speed) | `scroll.js` | `startScroll`, `pauseScroll`, `updateSpeedUI` |
| Keyboard shortcuts (Space, ↑/↓, F, Esc) | `ui.js` | global `keydown` handler |
| Ctrl+MouseWheel font zoom | `zoom.js` | `initZoomEvents` |
| Theme selector (7 themes) | `tools.js` + `themes.css` | |
| Appearance sliders (width, font size, line height, paragraph spacing, blur, brightness) | `tools.js` | generic `syncS()` binder |
| Custom heading/paragraph colors | `tools.js` | |
| Auto-Headings / Auto-Questions toggles | `tools.js` | re-runs `SF.ui.updateReaderContent()` |
| Reading Ruler toggle | `tools.js` | |
| Focus Mode | `ui.js` | `toggle-focus-btn`, `Esc` shortcut |
| Fullscreen (`F` key) | `ui.js` | keyboard-only — see `BUG_REPORT.md` |
| Print / Export to PDF | `ui.js` | `window.print()` |
| Search | `search.js` | **placeholder only** — no such feature exists in the source app; created empty per explicit instruction during migration |

## Assets

`assets/icons`, `assets/images`, `assets/fonts` are empty. The original app
uses only emoji characters for icons and no bundled images or font files —
these folders are reserved for future use per the target architecture and
introduce no behavior change.
