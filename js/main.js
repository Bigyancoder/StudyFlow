(function (SF) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        if ('serviceWorker' in navigator && location.protocol !== 'file:') {
            navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline support could not start:', error));
        }
        SF.utils.initDom();
        SF.storage.openDatabase()
            .then(async (database) => {
                SF.utils.state.db = database;
                await initApp();
            })
            .catch(error => {
                console.error('StudyFlow could not open its local library:', error);
                const { dom } = SF.utils;
                if (dom.libraryList) {
                    dom.libraryList.innerHTML = '';
                    const notice = document.createElement('div');
                    notice.className = 'empty-state';
                    notice.textContent = 'StudyFlow could not open local storage. Check browser storage permissions, then reload the app.';
                    dom.libraryList.appendChild(notice);
                }
            });
    });

    async function initApp() {
        const { state, dom, updateTime } = SF.utils;
        const { loadSessionState, getDocumentById, initBrandingProfile } = SF.storage;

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
            SF.ui.loadLibrary();
        }

        // --- Auto-Save Document ---
        setInterval(() => {
            if (dom.screens && dom.screens.editor && dom.screens.editor.classList.contains('active') && dom.textInput && dom.textInput.value.trim()) {
                SF.ui.saveDocument(true);
            }
        }, 15000);
    }

})(window.SF = window.SF || {});
