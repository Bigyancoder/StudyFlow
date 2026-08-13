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
        const { loadSessionState, getDocumentById, getSettingValue } = SF.storage;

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

        // Check for persistent FS handle
        try {
            const handle = await getSettingValue('fs_handle');
            if (handle) state.directoryHandle = handle;
            SF.ui.loadLibrary();
        } catch (e) {
            SF.ui.loadLibrary();
        }

        // Resume last document/screen
        const savedDocId = session.docId;
        const savedScreen = session.screen || 'library';

        if (savedDocId && savedDocId !== 'null' && (savedScreen === 'editor' || savedScreen === 'reading')) {
            const item = await getDocumentById(parseInt(savedDocId));
            if (item) {
                state.currentDocId = item.id;
                dom.docTitleInput.value = item.name;
                dom.textInput.value = item.content || '';
                state.whiteboardData = item.whiteboard || null;
                if (savedScreen === 'reading') {
                    SF.ui.updateReaderContent();
                    SF.ui.switchScreen('reading');
                } else {
                    SF.ui.switchScreen('editor');
                }
            } else {
                SF.ui.switchScreen('library');
            }
        } else {
            SF.ui.switchScreen(savedScreen);
        }

        // --- Auto-Save Document ---
        setInterval(() => {
            if (dom.screens.editor.classList.contains('active') && dom.textInput.value.trim()) {
                SF.ui.saveDocument(true);
            }
        }, 15000);

        // Sync scroll speed state
        const speedInput = document.getElementById('scroll-speed');
        if (speedInput) {
            state.scrollSpeed = parseInt(speedInput.value);
            document.getElementById('speed-val').textContent = state.scrollSpeed;
        }
    }

})(window.SF = window.SF || {});
