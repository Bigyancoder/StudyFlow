# StudyFlow Reader

A highly advanced, modern, responsive single-page web application designed for reading long texts, notes, AI-generated responses, and study materials. It acts as a premium reading studio, a teleprompter, and an AI note reader combined into one powerful, fully offline application.

## Features
- **Modern UI**: A premium reading studio with glassmorphism and multiple themes.
- **Text Workspace**: Paste massive amounts of text or upload `.txt` files.
- **Auto Scroll Engine**: Teleprompter-level smooth scrolling with speed control.
- **Customization Controls**: Fine-tune font family (including dyslexia-friendly fonts), font size, line spacing, margins, brightness, and text alignment.
- **Themes**: Multiple premium themes including AMOLED Black, Minimal White, Warm Paper, Night Blue, Eye Comfort Green, Sepia, and Glassmorphism.
- **Focus Mode**: Hides all controls after inactivity for an immersive, distraction-free reading experience.
- **Reading Enhancements**:
  - Reading Ruler to track the current line.
  - Typewriter mode to keep the current reading line centered.
  - Save progress locally (Word count, time, and scroll position).
- **Export**: Print or save as a perfectly styled PDF natively using your browser.
- **Mobile Optimized**: Responsive layout across all device sizes.
- **Keyboard Shortcuts**:
  - `Space` = Play/Pause Scroll
  - `Up/Down` = Adjust speed
  - `F` = Fullscreen
  - `Esc` = Exit focus mode
  - `Ctrl + MouseWheel` = Zoom text

## Installation & Setup

Simply double-click `index.html` to open it in your browser. All reading features will work perfectly. No build step, no server, and no dependencies beyond the KaTeX CDN (for math rendering) are required.

## Architecture

```
studyflow/
├── index.html            The structure of the application.
├── README.md
├── css/
│   ├── styles.css        Layout, components, and UI styling (theme-agnostic, uses CSS variables).
│   └── themes.css        Design tokens and all theme variants, for real-time theme swapping.
├── js/
│   ├── main.js            Entry point: boot sequence, session restore, event wiring.
│   ├── storage.js         IndexedDB + localStorage data layer.
│   ├── sync.js             File System Access API (PC folder sync).
│   ├── ui.js                Screens, library, editor, reading-content rendering, highlights, shortcuts.
│   ├── parser.js           Text-to-HTML parsing: headings, questions, Markdown, LaTeX, highlight marks.
│   ├── scroll.js            Auto-scroll (teleprompter) engine.
│   ├── zoom.js               Ctrl+MouseWheel font zoom.
│   ├── search.js            Placeholder — reserved for a future search feature.
│   ├── tools.js              Appearance/tools tab controls and settings persistence.
│   └── utils.js               Shared DOM cache, shared state, and small helpers.
├── docs/                  Architecture, migration, and feature documentation.
└── assets/                Icons, images, and fonts (currently empty; reserved for future use).
```

See `docs/ARCHITECTURE.md` for details on how the modules communicate, and
`docs/FEATURE_REGISTRY.md` for a full feature-to-module mapping.

## Future Upgrades
- Add Speech-to-Text to auto-scroll as you read aloud.
- Integrate Web Speech API for Text-to-Speech (read to you).
- Add support for EPUB or native PDF parsing (requires external libraries).
- Implement the `search.js` module (full-text search across the library).
