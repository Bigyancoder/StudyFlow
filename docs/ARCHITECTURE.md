# Architecture

## Folder structure

```
studyflow/
├── index.html
├── README.md
├── css/
│   ├── styles.css      # layout, components, UI — theme-agnostic (var-based)
│   └── themes.css       # :root design tokens + all [data-theme="..."] blocks
├── js/
│   ├── main.js           # entry point: boot sequence, session restore, wiring
│   ├── storage.js        # IndexedDB (items/settings) + localStorage — pure data layer
│   ├── sync.js            # File System Access API (PC folder sync)
│   ├── ui.js               # screens, library, editor, reader content, highlights, shortcuts
│   ├── parser.js          # text → HTML: headings/questions detection, Markdown, LaTeX, highlight marks
│   ├── scroll.js           # auto-scroll (teleprompter) engine
│   ├── zoom.js              # Ctrl+MouseWheel font zoom
│   ├── search.js           # placeholder — no corresponding feature exists yet (see FEATURE_REGISTRY.md)
│   ├── tools.js             # appearance/tools tab: theme, sliders, colors, toggles, settings persistence
│   └── utils.js             # shared DOM cache, shared mutable state, showToast/updateTime
├── docs/                    # this documentation set (new in this migration)
└── assets/                  # icons/images/fonts — currently empty, reserved for future use
```

## Module system

The original `app.js` was a single IIFE closing over shared mutable state
(the DB handle, current folder/doc, scroll state, focus mode, etc.) and
~30 functions. Splitting that into ES `import`/`export` modules was
considered, but **rejected**: native ES modules are blocked by CORS when a
page is opened via `file://` in Chromium-based browsers, which would break
the README's documented "double-click `index.html` to run" workflow.

Instead, each `js/*.js` file is a classic (non-module) script wrapped in an
IIFE that attaches its public functions to a shared `window.SF` namespace
object:

```js
(function (SF) {
    'use strict';
    // ...
    SF.storage = { openDatabase, getItemsByParent, /* ... */ };
})(window.SF = window.SF || {});
```

This gives the same separation-of-concerns benefit as ES modules (each file
owns one responsibility, nothing is a global variable by accident) while
remaining 100% compatible with opening the file directly from disk.

## Shared state

`js/utils.js` owns two things every other module reads from:

- `SF.utils.dom` — cached references to the DOM elements used across
  screens, populated once by `initDom()` after `DOMContentLoaded`.
- `SF.utils.state` — the mutable state object (`db`, `currentFolderId`,
  `folderPath`, `currentDocId`, `isScrolling`, `scrollSpeed`,
  `animationFrameId`, `isFocusMode`, `mouseTimeout`, `selectionMenu`,
  `highlights`, `preciseScrollPos`, `directoryHandle`) — a direct,
  behavior-preserving extraction of the original closure variables.

## Cross-module calls

Modules destructure `SF.utils` and `SF.storage` at the top of the file
(both load first and never change shape). Calls into modules that load
*after* them (e.g. `scroll.js` calling `SF.tools.saveGlobalSettings()`) are
made through the full `SF.xxx.yyy()` path *inside function bodies*, never
at top-level — this makes load order irrelevant and avoids any
temporal-dead-zone issues from the handful of module pairs that call into
each other (`ui.js` ↔ `scroll.js` ↔ `tools.js`).

## Script load order (`index.html`)

```
utils.js → storage.js → sync.js → parser.js → scroll.js
  → tools.js → zoom.js → search.js → ui.js → main.js
```

`main.js` is last and is the only file that kicks off execution, via a
`DOMContentLoaded` listener that opens the database and then wires up every
other module's `init*Events()` function.
