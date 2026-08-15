# Changelog — StudyFlow Reader

All notable changes to the StudyFlow Reader project are documented in this file.

---

## [3.0.1] — 2026-08-15 — Production Readiness

### Fixed
- Prevented the Home/Library container from shrinking beneath its card grid; larger libraries now remain inside the container and scroll through the Library screen.
- Completed first-run demo seeding before the first Library render.
- Added safe recovery for malformed saved session, settings, and highlights data, plus a visible local-storage startup failure state.
- Moved backup branding restoration behind confirmation and removed duplicate whiteboard toggle wiring.

### Changed
- Replaced misleading Gemini AI branding with deterministic offline lesson tools and made text-format normalization perform a real transformation.
- Corrected the shareable HTML export wording: styles and quizzes are embedded, while KaTeX formula rendering uses an online CDN request.
- Added GitHub release metadata and aligned public/technical documentation with current browser, offline, sync, and export behavior.

---

## [3.0.0] — 2026-08-15 — Production Release (Teacher Studio)

### Added
- **Educational Taxonomy System**: Multi-level categorization by Class/Grade, Subject, Chapter, and Topic in both Editor and Library views.
- **Client-Side Full-Text Search (`search.js`)**: In-memory tokenized search engine with weighted relevance ranking and contextual match snippet generation.
- **Teacher & Institution Branding Profile**: Customizable teacher name, institution logo, academic year, and banner across reading and printed worksheets.
- **Live Classroom Whiteboard**: Interactive drawing canvas with customizable pen colors, brush sizing, eraser, and persistence.
- **Multi-Format Export Suite**:
  - Standalone single-file HTML export with embedded KaTeX styling.
  - Printable student worksheets and PDF notes via optimized `@media print`.
  - Full JSON library backup and restoration.
- **Universal Multi-File Import**: Client-side document extraction supporting `.txt`, `.md`, `.docx` (Mammoth.js), and `.pdf` (PDF.js).
- **Proximity-Based Image Positioning**: Drag-and-drop repositioning between paragraphs, clipboard paste (`Ctrl+V`), and 7 geometric shape masks.
- **11 Curated Visual Themes**: Added AMOLED, OLED, Minimal White, Glassmorphism, Warm Paper, Night Blue, Forest Green, Sepia, Dracula, Nord Arctic, and Cyberpunk.
- **Offline PWA Support**: Service Worker (`sw.js`) and Web App Manifest (`manifest.webmanifest`).

### Fixed & Optimized
- **PC Folder Sync Compatibility**: Implemented a 3-tier progressive fallback for `showDirectoryPicker` to ensure compatibility across Chrome, Edge, and Brave privacy shields.
- **Teleprompter Controls**: Preserved SVG Play/Pause icon structure during state toggles.
- **Brightness & Settings Persistence**: Fully serialized and restored `--brightness` across sessions.
- **Parser Performance**: Hoisted highlight extraction outside line-mapping loop and eliminated duplicate DOM IDs.
- **Accessibility & Mobile Scaling**: Removed viewport zoom lock (`maximum-scale=1.0`) and added ARIA labels across form controls and sliders.

---

## [2.0.0] — Modular Architecture Migration

### Changed
- Restructured monolithic `app.js` and `styles.css` into modular single-responsibility files under `js/`, `css/`, `docs/`, and `assets/`.
- Introduced shared `window.SF` namespace with non-module IIFE architecture for zero-build local execution.
