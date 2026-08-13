# Bug Report — Pre-Existing Behavior Preserved As-Is

These quirks existed in the original `app.js` before migration. Per the
migration mandate ("do not fix, do not redesign, keep behavior identical"),
**all of them are intentionally preserved** in the new module structure.
Listed here for visibility, not as an action list.

1. **`#fullscreen-btn` has no click handler.**
   The toolbar button (⛶, title "Fullscreen (F)") exists in the HTML but no
   `onclick` was ever wired to it. Only the `F` keyboard shortcut triggers
   fullscreen. Preserved in `ui.js`.

2. **`#save-bookmark-btn` ("💾 Save Progress") has no click handler.**
   The button renders in the Tools tab but does nothing when clicked.
   Preserved (unwired) in the migrated HTML/JS.

3. **Clicking "💾 Save" never shows the "Document Saved" toast.**
   `save-doc-btn`'s `onclick` is bound directly to `saveDocument` (not a
   wrapper), so the browser passes the click `MouseEvent` as the function's
   first argument — which becomes the `silent` parameter. Since a
   `MouseEvent` is truthy, `if (!silent)` is always false for manual clicks,
   so the toast never fires. It **does** fire correctly whenever
   `saveDocument()` is called from other code paths without arguments (there
   are none — the only other call site explicitly passes `true` for
   auto-save). Net effect: the "Document Saved" toast currently never
   appears anywhere. Preserved exactly in `ui.js`.

4. **`state.mouseTimeout` and `state.highlights` are unused.**
   Both were declared in the original closure and are never read or written
   anywhere else in the app (the CSS has a `.focus-mode.mouse-moved` rule
   that implies a mouse-idle detector was planned but never implemented).
   Preserved as unused fields on the shared `SF.utils.state` object.

5. **Duplicate "New Folder" logic.**
   The toolbar's "📁 New Folder" button and the library grid's "New Folder"
   card each run their own independent `prompt()` → `addItem()` →
   `loadLibrary()` sequence rather than sharing one function. This is
   preserved as two separate blocks (in `ui.js`) rather than consolidated,
   since consolidating would be a design change, not a reorganization.
