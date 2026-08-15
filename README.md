# StudyFlow Reader — Complete Teacher Studio & Lesson Hub

<div align="center">

![Offline First](https://img.shields.io/badge/Offline--First-IndexedDB%20%2B%20PWA-3b82f6?style=for-the-badge)
![Zero Server](https://img.shields.io/badge/Zero--Server-Vanilla%20JS-22c55e?style=for-the-badge)
![KaTeX Math](https://img.shields.io/badge/LaTeX--Engine-KaTeX-f59e0b?style=for-the-badge)
![Import & Export](https://img.shields.io/badge/Export-PDF%20%7C%20Worksheet%20%7C%20HTML-8b5cf6?style=for-the-badge)
![License MIT](https://img.shields.io/badge/License-MIT-ec4899?style=for-the-badge)

<p align="center">
  <b>A modern, offline-first reading studio, classroom teleprompter, and educational lesson generator designed for teachers, lecturers, and serious students.</b>
</p>

</div>

---

## 🌟 Key Highlights

StudyFlow Reader turns raw notes, syllabi, formulas, and AI-generated text into **structured, presentation-ready lesson modules**. Built with zero runtime build steps, it runs instantly by double-clicking `index.html` on any device.

```
📁 Lesson Library  ──►  🏷️ Class & Subject Tagging  ──►  📺 Classroom Teleprompter  ──►  📤 Student Worksheets / HTML
```

### 1. 📚 Lesson Organization & Educational Hierarchy
- **Multi-Level Categorization**: Tag every lesson with **Class/Grade** (e.g., *Class 9*), **Subject** (e.g., *Physics*), **Chapter** (e.g., *Optics*), **Topic**, and **Date**.
- **Interactive Library Tabs**: Switch instantly between **All Lessons**, **⭐ Favorites**, **🕒 Recent**, **📚 By Class**, and **🔬 By Subject**.
- **Metadata Badges**: Quick visual badges on lesson cards displaying grade, subject, word count, and last-modified dates.
- **Card Action Bar**: Star favorites in one click, edit metadata in a dedicated modal, or batch-download selected materials.

### 2. 🔍 Instant Full-Text Search Engine (`search.js`)
- Client-side tokenized search across **Title**, **Body content**, **Class**, **Subject**, **Chapter**, **Topic**, and **Tags**.
- Dynamic search snippets highlighting matched terms with `<mark class="search-highlight">`.
- Instant debounced querying with zero lag across hundreds of stored lessons.

### 3. 📥 Versatile Import Suite
- **Plain Text & Markdown** (`.txt`, `.md`, `.markdown`): Auto-detects headings, lists, tables, and questions.
- **Images** (`image/*`): Drag-and-drop or upload diagrams directly into notes with customizable shapes (Rounded, Circle, Hexagon, Star) and inline sizing.
- **PDF Documents** (`.pdf`): Extracts multi-page text and question structures client-side via PDF.js.
- **Word Documents** (`.docx`): Converts Word document structures into formatted markdown using Mammoth.js.
- **Batch Dropzone**: Drag multiple files simultaneously onto the library grid to import an entire curriculum at once.

### 4. 📤 Multi-Format Export Suite
- **📄 Clean PDF Study Notes**: High-contrast, page-break-optimized print layout with institutional headers, tables, and KaTeX equations.
- **📝 Printable Student Worksheets**: Generates formal exam/homework sheets featuring:
  - School Logo, School Name, Teacher Name, and Subject header.
  - Student details header: `Student Name: ____________  Roll No: _____  Class: _____  Date: _____`
  - Formatted questions with student answer blanks and MCQ checkboxes.
- **📺 Presentation-Ready Lesson**: Fullscreen classroom deck with section navigation, presenter clock, and laser pointer.
- **🌐 Shareable Standalone HTML**: Packages the complete lesson into a single portable `.html` file with embedded CSS, KaTeX math engine, and offline interactive quiz widgets that students can open anywhere on phones or PCs.

### 5. 🏫 Teacher & Institution Branding + 11 Themes
- **Educator Profile**: Customize Teacher Name, School/Academy Name, Department/Role, Academic Session, Tagline, and School Logo.
- **Branding Header**: Elegantly rendered at the top of reading views, presentation slides, student worksheets, and exported HTML.
- **11 Curated Themes**:
  - *Modern & Dark*: AMOLED Black, True Black (OLED), Glassmorphism.
  - *Reading & Eye Comfort*: Minimal White, Warm Paper, Night Blue, Eye Comfort Green (Forest), Sepia Reading.
  - *Developer & Special*: Dracula, Nord Arctic, Cyberpunk.
- **Custom Color Pickers**: Select custom school colors for headings and body typography.

### 6. 🧮 KaTeX Math, Interactive Quizzes & Whiteboard
- **LaTeX Math Engine**: Renders inline equations (`\( ... \)`) and display blocks (`\[ ... \]` / `$$ ... $$`) seamlessly client-side.
- **Interactive Quizzes**: Offline practice cards with option selection and hidden answer reveal buttons.
- **Live Lesson Whiteboard**: Built-in canvas panel with pen color, size adjustment, eraser, and per-lesson persistent drawings.
- **Teleprompter Auto-Scroller**: Smooth auto-scroll with keyboard speed controls (`Space` to toggle, `↑/↓` for speed).

---

## 🚀 Quickstart Guide

No Node.js, npm, or web server is required.

1. **Clone or Download** the repository:
```bash
git clone https://github.com/your-username/studyflow.git
cd "Study flow 3.0"
```
2. **Open the App**:
   - Double-click `index.html` in any web browser (Chrome, Edge, Firefox, Safari, Brave), or serve locally with any static HTTP server.
3. **Explore Demo Lessons**:
   - Click **🎓 Load Demo Lessons** in the Settings menu to instantly load interactive sample lessons in **Biology (Class 9)**, **Physics (Class 10)**, and **Mathematics (Class 8)**.

---

## ⌨️ Keyboard Shortcuts Reference

| Key Shortcut | Action |
|---|---|
| <kbd>Space</kbd> | Toggle Teleprompter Auto-Scroll (Play / Pause) |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Increase / Decrease Auto-Scroll Speed |
| <kbd>P</kbd> | Toggle Classroom Presentation Mode |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / Next Section in Classroom Mode |
| <kbd>L</kbd> | Toggle Laser Pointer in Classroom Mode |
| <kbd>F</kbd> | Toggle Fullscreen Mode |
| <kbd>Esc</kbd> | Exit Focus Mode / Classroom Mode |
| <kbd>Ctrl</kbd> + <kbd>Scroll</kbd> | Zoom Font Size smoothly |

---

## 🏗️ Architecture & Documentation Suite

StudyFlow is designed around classic non-module script IIFEs attaching to a shared `window.SF` namespace, guaranteeing 100% compatibility with the `file://` protocol.

```
studyflow/
├── index.html               # Semantic HTML5 app structure & modal dialogs
├── README.md                # Project documentation & overview
├── manifest.webmanifest     # Progressive Web App configuration
├── sw.js                    # Service Worker for offline asset caching
├── css/
│   ├── styles.css           # UI layout, cards, modals, print & worksheet stylesheets
│   └── themes.css           # Design tokens & 11 distinct theme palette definitions
├── js/
│   ├── main.js              # Application lifecycle, boot sequence & session restore
│   ├── storage.js           # IndexedDB (v8) data layer, metadata queries & demo seeding
│   ├── search.js            # Full-text token index, match scoring & snippet generator
│   ├── parser.js            # Text-to-HTML: headings, quizzes, tables, images & KaTeX math
│   ├── ui.js                # Screen routing, library browser, modals & multi-format export
│   ├── scroll.js            # Teleprompter auto-scroll animation loop
│   ├── sync.js              # File System Access API (Local disk directory mirroring)
│   ├── tools.js             # Theme swapping, sliders, typography & branding persistence
│   ├── utils.js             # Shared DOM cache, state store & notifications
│   └── zoom.js              # Ctrl+Wheel font scaler
└── docs/
    ├── ARCHITECTURE.md      # Technical architecture & dependency-safe communication
    ├── AI_EDIT_REFERENCE.md # AI assistant code map & DOM element dispatch reference
    ├── FEATURE_REGISTRY.md  # Comprehensive feature-to-module matrix
    ├── PORTFOLIO.md         # Full engineering case study & portfolio documentation
    ├── PROJECT.md           # Product requirements & high-level specification
    ├── CHANGELOG.md         # Chronological release notes & version history
    ├── BUG_REPORT.md        # Historical bug resolution & audit report
    ├── AI_RULES.md          # Architectural constraints for AI coding assistants
    ├── MIGRATION_PLAN.md    # Historical migration & module decomposition plan
    └── PROMPTS.md           # Engineering prompt history
```

---

## 🔒 Offline-First & Privacy Guarantee

- **100% Local Storage**: All lessons, folders, whiteboard drawings, and branding settings are stored locally in your browser's IndexedDB (`StudyFlowDB`, v8) and localStorage.
- **Zero Telemetry**: No user data, student information, or notes are transmitted to external servers.
- **Resilient Offline Operation**: Built-in Service Worker caches all stylesheets, scripts, and KaTeX fonts for offline classroom use.

---

## 📄 License

Distributed under the **MIT License**. Created as an open-source educational studio tool and portfolio project.
