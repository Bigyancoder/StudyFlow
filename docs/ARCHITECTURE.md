# Architecture Specification — StudyFlow Reader 3.0

## 1. Folder Structure

```
studyflow/
├── index.html              # Core single-page interface & dialog overlays
├── README.md               # Public repository manual & guide
├── LICENSE                 # MIT license
├── .gitignore              # Local/editor/generated-file exclusions
├── manifest.webmanifest    # PWA configuration
├── sw.js                   # Service Worker offline caching engine
├── css/
│   ├── styles.css          # Design system, layout, responsive breakpoints, print engine
│   └── themes.css          # Design tokens + 11 [data-theme="..."] color palettes
├── js/
│   ├── utils.js            # Shared DOM cache, global state object, toast & clock utils
│   ├── storage.js          # IndexedDB v8 (items & settings stores) + localStorage
│   ├── sync.js             # Chromium File System Access API (PC folder sync)
│   ├── parser.js           # Markdown, LaTeX/KaTeX, custom markers & detection heuristics
│   ├── scroll.js           # Sub-pixel auto-scroll (teleprompter) engine & controls
│   ├── tools.js            # Reading preferences, typography, themes & custom colors
│   ├── zoom.js             # Ctrl+MouseWheel font scale handler
│   ├── search.js           # Client-side weighted full-text search & snippet highlighter
│   ├── ui.js               # Screen router, library, editor, whiteboard, import/export
│   └── main.js             # Application bootstrapper & lifecycle coordinator
├── docs/                   # Full documentation suite & technical references
└── assets/
    ├── icons/              # Vector brand assets (studyflow-icon.svg)
    ├── images/             # Media storage
    └── fonts/              # Custom typography resources
```

---

## 2. Module System & Zero-Build Architecture

Each JavaScript file is an Immediately Invoked Function Expression (IIFE) that attaches its public API to the shared global `window.SF` namespace:

```javascript
(function (SF) {
    'use strict';
    // Internal private logic...
    SF.moduleName = { methodA, methodB };
})(window.SF = window.SF || {});
```

### Architectural Rationale
- **Zero-build compatibility**: Native ES modules (`import`/`export`) are blocked by CORS policies when opened directly via the `file://` protocol in Chromium browsers. The classic script IIFE pattern permits basic local opening without a bundler.
- **Secure-origin features**: Service Workers and the File System Access API require `https://` or `localhost`; `file://` is therefore not a full-PWA runtime.
- **Encapsulation**: Prevents unintended global pollution while maintaining clear module boundaries.

---

## 3. Shared State & DOM Model

1. **`SF.utils.dom`**: Centrally cached references to primary DOM elements, populated once during `DOMContentLoaded` by `SF.utils.initDom()`.
2. **`SF.utils.state`**: Global mutable runtime state tracking active database connections, folder hierarchy, open document IDs, teleprompter scroll physics, focus mode state, whiteboard vector data, and local file system handles.

---

## 4. Cross-Module Invocation Protocol

- High-frequency core utilities (`SF.utils`, `SF.storage`) are destructured at the top of consuming modules.
- Dynamic cross-module calls (e.g., `scroll.js` calling `SF.tools.saveGlobalSettings()`) are accessed via their full namespace path inside function execution scopes, ensuring zero Temporal Dead Zone (TDZ) issues regardless of load sequence.

---

## 5. Script Load Order

Declared in `index.html` in strict dependency sequence:

```
utils.js → storage.js → sync.js → parser.js → scroll.js
  → tools.js → zoom.js → search.js → ui.js → main.js
```

`main.js` initiates the boot cycle:
1. Registers the Service Worker (`sw.js`).
2. Initializes DOM references (`initDom`).
3. Opens the IndexedDB database and completes first-run demo seeding before the Library renders.
4. Restores session state, branding profile, and user settings.
5. Binds event listeners across all modules and presents the active view.

---

## 6. Persistence & Storage Architecture (IndexedDB v8)

- **`items` Store**: Primary document and folder storage. Indexes: `parentId`, `classLevel`, `subject`, `isFavorite`, `lastAccessedAt`.
- **`settings` Store**: Key-value storage for linked file system handles (`fs_handle`), custom wallpaper backgrounds (`custom_bg`), and teacher branding profiles (`branding_profile`).
- **`localStorage` Layer**: Ultra-fast synchronous access for reading scroll positions (`getDocProgress`), inline highlights (`getHighlights`), and active session routing (`loadSessionState`). Corrupt JSON values fall back safely rather than preventing startup.

## 7. External Dependencies and Offline Scope

KaTeX, PDF.js, and Mammoth are loaded from CDNs. Their initial use requires network access; the Service Worker can cache successfully fetched resources for later requests. Generated shareable HTML embeds its own styles and quiz behavior but still requests KaTeX from a CDN for formula rendering.
