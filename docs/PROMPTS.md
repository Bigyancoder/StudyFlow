# Prompts (Historical Archive)

> These prompts describe the completed migration workflow. They do not define the current feature set, release status, or maintenance instructions.

This migration was carried out as a three-phase workflow, driven by the
following prompts from the project owner.

## Phase 1 — Project Analysis
Role: Senior Software Architect / Refactoring Engineer / Codebase Migration
Specialist. Read every uploaded file (`README.md`, `index.html`,
`styles.css`, `app.js`) completely — every function, variable, event
listener, dependency, feature, storage mechanism, parser, scrolling
function, synchronization process, UI interaction, keyboard shortcut,
customization feature, and hidden dependency — before writing any code,
summarizing, suggesting improvements, or reorganizing anything.

## Phase 2 — Receive Target Architecture
Read the target folder/file structure completely, compare it against the
existing project, and map every current feature to its destination. If any
feature had no destination, ask one clear clarifying question before
proceeding.

## Phase 3 — Complete Migration
Perform the full migration: reorganize into the target architecture,
split responsibilities cleanly, keep behavior identical. No redesign, no
optimization, no algorithm rewrites, no feature additions or removals, no
UI/UX changes. Deliver complete file contents (no placeholders), updated
imports/references, the final folder structure, and a verification pass
confirming nothing was lost or broken.

## Outcome
See `MIGRATION_PLAN.md` for how this was executed and `CHANGELOG.md` for
what changed at the file level.
