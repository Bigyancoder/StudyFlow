# AI Maintenance Rules and Migration Archive

## Current maintenance rules

- Preserve the classic-script `window.SF` architecture and existing user data unless a change explicitly requires a migration.
- Keep changes scoped, validate affected flows, and update the relevant public and technical documentation in the same release.
- Do not claim an external integration, offline guarantee, browser capability, or export behavior that the implementation does not provide.
- Treat `MIGRATION_PLAN.md` and `PROMPTS.md` as historical records, not as current release instructions.

## Historical migration constraints

These are the constraints this migration was performed under (source: the
project owner's migration brief). Recorded here so future contributors
understand the initial modularization decisions.

1. **Analyze completely before writing code.** Every function, variable,
   event listener, dependency, and storage mechanism in the source project
   was read and understood before the target architecture was received.
2. **Map every feature to the new architecture before migrating.** Any
   feature without an obvious destination must be raised as a question
   rather than guessed at. (One such case: `search.js` — see
   `MIGRATION_PLAN.md`.)
3. **No redesign.** Do not optimize, do not rewrite algorithms, do not
   improve performance, do not remove comments unless necessary.
4. **No feature changes.** Do not add features. Do not remove features.
   Do not change UI or UX.
5. **Reorganize only.** Split responsibilities cleanly across files; keep
   behavior byte-for-byte identical.
6. **Complete files only.** No placeholders like "...same as before...";
   every modified or new file is delivered in full.
7. **Verify before delivering:**
   - Every previous feature still exists.
   - No functionality removed.
   - No event listener missing.
   - No CSS path broken.
   - No JavaScript reference broken.
   - Every module loads correctly.
   - The project is immediately runnable after replacing the files.
   - No duplicate logic introduced beyond what already existed.
8. **Stop and ask if uncertain.** If any function's migration could not be
   done with full confidence, stop and explain rather than guessing.

See `docs/PROMPTS.md` for the literal phase instructions this migration
followed.
