# StudyFlow Reader

StudyFlow Reader is a local-first, single-page lesson workspace for teachers, tutors, and students. It combines a structured library, rich lesson editor, reader/teleprompter, smart text detection, classroom tools, and export workflows without a build step or backend.

## Features

- Organize lessons in folders with class, subject, chapter, topic, tag, favorite, recent, filter, sort, and search support.
- Import TXT, Markdown, PDF, DOCX, and images; edit notes visually; render tables, quizzes, images, and KaTeX formulas.
- Read, present, annotate, auto-scroll, use a whiteboard, and export printable notes, worksheets, text, backups, and shareable HTML.
- Use 11 themes, custom typography, reader controls, branding, background images, and local lesson tools.
- Store lessons, settings, branding, reading progress, and whiteboard data locally in IndexedDB and localStorage.

## Run locally

No build or package installation is required.

1. Clone or download the repository.
2. For basic local use, open `index.html` in a modern browser.
3. For the installable PWA, Service Worker caching, and folder-linking support, serve the folder from `localhost` or HTTPS. Use any static-file server available on your machine.

The app uses browser APIs that vary by browser. Local folder linking requires a Chromium-based browser with the File System Access API and a secure context (`https://` or `localhost`).

## External browser libraries and offline behavior

KaTeX, PDF.js, and Mammoth are loaded from public CDNs. An initial online load is required for PDF/DOCX conversion and KaTeX rendering; the Service Worker can cache successfully loaded resources for later use. The exported HTML file embeds its own styles and quiz behavior, but formula rendering still loads KaTeX from a CDN when the recipient is online.

StudyFlow does not send lesson content to a server. Direct image URLs, custom backgrounds, branding logos, and the external library requests are fetched by the browser when used.

## Local lesson tools

The Reader includes deterministic, offline helpers to insert a lesson-overview heading, normalize text formatting, and add a practice-question template. They are not AI integrations and do not transmit lesson content.

## Data and backup

All lessons and settings remain in the browser profile. Use **Settings → Backup Library (JSON)** before clearing browser data or moving to another device. Restoring a backup replaces the current library after confirmation.

Folder linking imports new root-level `.txt` and `.md` files and writes saved lessons as `.txt` files. It does not mirror folders or overwrite same-named lessons imported earlier.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Space` | Toggle reader auto-scroll |
| `↑` / `↓` | Adjust auto-scroll speed |
| `P` | Toggle classroom mode in Reader |
| `←` / `→` | Move between classroom sections |
| `L` | Toggle classroom pointer |
| `F` | Toggle fullscreen |
| `Esc` | Exit focus or classroom mode |
| `Ctrl` / `Cmd` + mouse wheel | Adjust reading font size |

## Project structure

```
Study flow 3.0/
├── index.html              # Single-page interface
├── css/                    # Layout and theme tokens
├── js/                     # Browser modules attached to window.SF
├── assets/                 # Application icon and optional media/font folders
├── docs/                   # Architecture, feature, release, and maintenance docs
├── manifest.webmanifest    # PWA manifest
└── sw.js                   # Service Worker shell/runtime cache
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module ownership and [docs/AI_EDIT_REFERENCE.md](docs/AI_EDIT_REFERENCE.md) for safe maintenance guidance.

## License

Licensed under the [MIT License](LICENSE).
