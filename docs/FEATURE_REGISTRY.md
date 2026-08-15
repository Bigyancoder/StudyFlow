# Feature Registry

Every feature in StudyFlow Reader and its owning module.

| Feature | Owning Module | Details |
|---|---|---|
| IndexedDB Init (`StudyFlowDB` v8) | `storage.js` | `openDatabase()`, `items`/`settings` object stores with `classLevel`, `subject`, `isFavorite`, `lastAccessedAt` indexes |
| Lesson & Folder CRUD | `storage.js` | `getItemsByParent`, `addItem`, `deleteItemById`, `getDocumentById`, `putDocument`, `getAllItems`, `replaceAllItems` |
| Library Layout & Scrolling | `styles.css` | The scrollable Library screen owns overflow; `.library-container` cannot shrink below its content grid. |
| Educational Metadata & Taxonomy | `storage.js` + `ui.js` | Class/Grade level, Subject, Chapter, Topic, Tags, Date, `updateDocMetadata()` |
| Favorites & Star Bookmarking | `storage.js` + `ui.js` | `toggleFavorite()`, one-click star button on lesson cards, Favorites filter view |
| Recent Lessons & Access Tracking | `storage.js` + `ui.js` | `recordLastAccessed()`, Recent lessons tab sorted by timestamp |
| Instant Full-Text Search | `search.js` | `buildIndex()`, tokenized query matching with weighted scoring, `generateSnippet()` with `<mark>` highlight |
| Multi-Format Import Suite | `ui.js` | Imports `.txt`, `.md`, images, `.pdf` (PDF.js text extractor), `.docx` (Mammoth.js parser), batch drag-and-drop |
| Multi-Format Export Suite | `ui.js` + `styles.css` | PDF Notes print layout, Printable Student Worksheet template, Classroom presentation, raw text, backup, and shareable HTML; exported formula rendering requests KaTeX from a CDN. |
| Teacher & School Branding Profile | `storage.js` + `ui.js` + `styles.css` | Teacher Name, School Name, Department, Logo upload/URL, Tagline; rendered across reader, presentation, worksheets, and HTML |
| 11 Curated Theme Presets + Custom Colors | `tools.js` + `themes.css` | AMOLED, OLED, Minimal White, Glass, Warm Paper, Night Blue, Forest Green, Sepia, Dracula, Nord, Cyberpunk + custom color pickers |
| Rich Starter Demo Lessons Seeding | `storage.js` + `ui.js` | `seedDemoLessons()`: Class 9 Biology, Class 10 Physics, Class 8 Mathematics |
| Text-to-HTML & LaTeX Math Parser | `parser.js` | Auto-detected headings, questions, Markdown emphasis, KaTeX math formulas (`\(` / `\[`), tables, quizzes, images |
| Offline Lesson Tools | `ui.js` | Insert overview heading, normalize text formatting, and append a practice-question template without an AI integration. |
| Classroom Presentation Mode | `ui.js` + `styles.css` | Fullscreen slide-like navigation (`←`/`→`), laser pointer (`L`), draggable classroom clock |
| Teleprompter Auto-Scroller | `scroll.js` | Smooth scrolling engine with speed controls (`Space`, `↑`/`↓`) |
| Live Lesson Whiteboard | `ui.js` | Interactive canvas drawing with pen size/color, eraser, per-lesson persistence |
| Reading Progress & Bookmarks | `storage.js` + `ui.js` | Scroll position tracking and Quotes / Snippet highlight capture |
| PC Folder Link | `sync.js` | File System Access API integration (`connectFileSystem`, `syncFromPC`, `syncToPC`); imports new root-level `.txt`/`.md` files and writes `.txt` files on save. |
