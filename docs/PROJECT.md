# StudyFlow Reader 3.0 — Project Overview

StudyFlow Reader is a local-first, single-page reading and presentation studio designed for teachers, students, and long-form learners. It combines a structured lesson library, an interactive text-to-HTML parser with KaTeX math rendering, an auto-scrolling teleprompter, a live interactive whiteboard, and a multi-format export suite into a zero-build client application that runs directly from `index.html` or as an installable PWA.

---

## Core Capabilities

1. **Structured Lesson Library (IndexedDB v8)**:
   - Educational taxonomy organizing materials by Class/Grade, Subject, Chapter, and Topic.
   - Folder hierarchy with breadcrumb navigation, favorites, and recent history tracking.
   - In-memory tokenized full-text search engine with weighted relevance scoring and context snippet generation (`search.js`).
2. **Local PC Folder Sync (`sync.js`)**:
   - Chromium File System Access API integration with 3-tier progressive fallbacks for Chrome, Edge, and Brave.
   - Imports new root-level `.txt` and `.md` files and writes saved lessons as `.txt`; it is not a two-way folder mirror.
3. **Smart Parser & KaTeX Math Rendering (`parser.js`)**:
   - Markdown emphasis, custom formatting tokens (`[H]`, `[Q]`, `[T]`, `[[TABLE]]`, `[[QUIZ]]`), and rule-based auto-detection of exam questions and section headings.
   - Client-side LaTeX formula rendering (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`) via KaTeX.
4. **Reader Image Studio**:
   - Inline image placement with drag-and-drop repositioning between paragraphs, clipboard paste (`Ctrl+V`), and geometric shape masks (rounded, square, circle, hexagon, star, transparent, emoji).
5. **Classroom Presentation & Teaching Tools**:
   - Presentation mode (`P`), draggable classroom clock (12h/24h toggle), reading ruler, and distraction-free Focus Mode.
   - Live persistent canvas whiteboard (`whiteboard-panel`) with drawing tools and eraser.
6. **Multi-Format Export & Import**:
   - Standalone single-file HTML export with embedded styles and KaTeX equations for offline sharing.
   - Printable student worksheets and PDF notes via `@media print`.
   - Client-side document extraction for `.txt`, `.md`, `.docx` (via Mammoth.js), and `.pdf` (via PDF.js).
7. **Design Tokens & 11 Visual Themes**:
   - 11 themes across dark, light, comfort, and specialized palettes (AMOLED, True Black OLED, Minimal White, Glassmorphism, Warm Paper, Night Blue, Eye Comfort Green, Sepia, Dracula, Nord Arctic, Cyberpunk).
   - Fine-grained controls for page width, font family, font size, line spacing, paragraph gaps, brightness, and background blur.
   - Offline lesson tools insert an overview heading, normalize text formatting, and add a practice-question template without using an AI service.
8. **Offline PWA Architecture**:
   - Installable Web App Manifest (`manifest.webmanifest`) and Service Worker (`sw.js`) application shell cache when served through HTTPS or localhost.
   - KaTeX, PDF.js, and Mammoth use CDNs on first load; exported HTML requires an online KaTeX request to render formulas.
