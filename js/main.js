(function (SF) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        if ('serviceWorker' in navigator && location.protocol !== 'file:') {
            navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline support could not start:', error));
        }
        SF.utils.initDom();
        SF.storage.openDatabase().then((database) => {
            SF.utils.state.db = database;
            initApp();
        });
    });

    async function initApp() {
        const { state, dom, updateTime } = SF.utils;
        const { loadSessionState, getDocumentById, getSettingValue, initBrandingProfile } = SF.storage;

        // Load branding profile from IndexedDB cache
        if (typeof initBrandingProfile === 'function') {
            await initBrandingProfile();
        }

        // Restore last session state
        const session = loadSessionState();
        if (session.folder !== undefined) state.currentFolderId = session.folder;
        if (session.path !== undefined) state.folderPath = session.path;

        SF.tools.loadGlobalSettings();
        updateTime();
        setInterval(updateTime, 60000);

        SF.ui.initUIEvents();
        SF.scroll.initScrollEvents();
        SF.tools.initToolsEvents();
        SF.zoom.initZoomEvents();

        // Restore linked folder handle from previous session
        if (SF.sync && typeof SF.sync.restoreHandleOnStartup === 'function') {
            await SF.sync.restoreHandleOnStartup();
        }

        // Always ensure library is freshly loaded
        SF.ui.loadLibrary();

        // Resume last document/screen
        const savedDocId = session.docId;
        const savedScreen = session.screen || 'library';

        if (savedDocId && savedDocId !== 'null' && (savedScreen === 'editor' || savedScreen === 'reading')) {
            const item = await getDocumentById(savedDocId);
            if (item) {
                state.currentDocId = item.id;
                if (dom.docTitleInput) dom.docTitleInput.value = item.name || '';
                if (dom.textInput) dom.textInput.value = item.content || '';
                state.whiteboardData = item.whiteboard || null;
                if (savedScreen === 'reading') {
                    SF.ui.updateReaderContent();
                    SF.ui.switchScreen('reading');
                } else {
                    SF.ui.switchScreen('editor');
                }
            } else {
                SF.ui.switchScreen('library');
                SF.ui.loadLibrary();
            }
        } else {
            SF.ui.switchScreen(savedScreen);
            if (savedScreen === 'library') {
                SF.ui.loadLibrary();
            }
        }

        // --- Auto-Save Document ---
        setInterval(() => {
            if (dom.screens && dom.screens.editor && dom.screens.editor.classList.contains('active') && dom.textInput && dom.textInput.value.trim()) {
                SF.ui.saveDocument(true);
            }
        }, 15000);

        // Sync scroll speed state
        const speedInput = document.getElementById('scroll-speed');
        if (speedInput) {
            state.scrollSpeed = parseInt(speedInput.value, 10);
            const speedVal = document.getElementById('speed-val');
            if (speedVal) speedVal.textContent = state.scrollSpeed;
        }
    }

})(window.SF = window.SF || {});
