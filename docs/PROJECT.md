# StudyFlow Reader — Project Overview

StudyFlow Reader is a fully offline, single-page reading studio for long-form
text, notes, and AI-generated responses. It combines a document library, a
teleprompter-style auto-scroller, and deep visual customization into one
self-contained app that runs by opening `index.html` — no build step, no
server, no dependencies beyond the KaTeX CDN for math rendering.

## What it does
- Stores documents and folders locally in IndexedDB (`StudyFlowDB`, v7).
- Optionally mirrors documents to a real folder on disk via the File System
  Access API ("Sync PC Folder").
- Parses pasted/imported text into styled HTML: auto-detected headings,
  auto-detected questions, Markdown-style emphasis, and LaTeX math blocks
  (rendered client-side with KaTeX).
- Auto-scrolls the reading pane at an adjustable speed (teleprompter mode).
- Lets the reader save text selections as "Quotes" (highlights) that persist
  per document and can be jumped back to from a sidebar list.
- Offers seven visual themes plus fine-grained controls for width, font,
  line-height, paragraph spacing, brightness, background blur, and custom
  heading/paragraph colors — all persisted across sessions.
- Ships full keyboard shortcuts (Space, Arrow Up/Down, F, Esc, Ctrl+Wheel).

## Who this doc set is for
This `docs/` folder was introduced during the modular migration described in
`MIGRATION_PLAN.md`. It did not exist in the original single-file version of
the app. See `ARCHITECTURE.md` for how the code is now organized, and
`FEATURE_REGISTRY.md` for exactly which module owns which feature.
