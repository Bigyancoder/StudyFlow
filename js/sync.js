(function (SF) {
    'use strict';
    const { state, showToast } = SF.utils;
    const { setSettingValue, getSettingValue } = SF.storage;

    // Shown next to the button to indicate linked status
    function updateConnectBtnLabel() {
        const btn = document.getElementById('connect-fs-btn');
        if (!btn) return;
        if (state.directoryHandle) {
            btn.innerHTML = `<span class="item-icon">✅</span> Linked: ${state.directoryHandle.name}`;
        } else {
            btn.innerHTML = `<span class="item-icon">🔄</span> Link Local PC Folder`;
        }
    }

    // --- File System Sync ---
    // IMPORTANT: directoryHandle must be the result of showDirectoryPicker() called
    // directly from a user gesture with NO awaits before it. Any async gap before
    // showDirectoryPicker() causes the browser to silently block the call.
    async function connectFileSystem(directoryHandle, onComplete) {
        if (!directoryHandle) return;
        try {
            state.directoryHandle = directoryHandle;

            // Persist the handle so it survives page refreshes
            await setSettingValue('fs_handle', state.directoryHandle);
            showToast(`✅ Linked to "${state.directoryHandle.name}" — syncing files…`);
            updateConnectBtnLabel();

            // Initial Sync: import new .txt files from PC into app
            await syncFromPC();
            if (onComplete) onComplete();
        } catch (err) {
            console.error('connectFileSystem error:', err);
            showToast('Could not save folder link. Try again.');
        }
    }

    // Called directly from a button click — showDirectoryPicker MUST be the first await.
    // Uses progressive fallback options for maximum browser compatibility:
    //   Chrome: full options work fine
    //   Edge:   same as Chrome but 'id' may not be recognized on older builds
    //   Brave:  blocks 'id' (treats it as tracking), blocks 'startIn' on some versions
    async function pickAndConnect(onComplete) {
        if (typeof window.showDirectoryPicker !== 'function') {
            showToast('Folder linking needs Chrome, Edge, or Brave (Chromium) — Firefox does not support this.');
            return;
        }

        // Three levels of fallback — each tried only if the previous throws TypeError/SecurityError
        const attempts = [
            // Level 1: Full options (Chrome, most Edge)
            () => window.showDirectoryPicker({ mode: 'readwrite', id: 'studyflow_docs', startIn: 'documents' }),
            // Level 2: No 'id' — Brave blocks 'id' as a privacy violation
            () => window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' }),
            // Level 3: Bare call — works on every Chromium browser regardless of options support
            () => window.showDirectoryPicker({ mode: 'readwrite' }),
        ];

        let handle = null;
        let lastErr = null;

        for (const attempt of attempts) {
            try {
                handle = await attempt();
                break; // success — stop trying
            } catch (err) {
                lastErr = err;
                if (err.name === 'AbortError') {
                    // User cancelled the picker — no point retrying
                    showToast('Folder selection cancelled');
                    return;
                }
                if (err.name === 'SecurityError') {
                    // Brave Shields or site permissions blocked it entirely
                    showToast('Blocked by browser privacy settings. In Brave: click the Shields 🛡 icon and allow file system access, then try again.');
                    return;
                }
                // TypeError = unsupported option — continue to next attempt
                console.warn('showDirectoryPicker attempt failed, trying simpler options:', err.message);
            }
        }

        if (!handle) {
            console.error('All showDirectoryPicker attempts failed:', lastErr);
            showToast('Could not open folder picker. Make sure the page is served over https:// or localhost.');
            return;
        }

        await connectFileSystem(handle, onComplete);
    }

    async function requestPermissionIfNeeded() {
        if (!state.directoryHandle) return false;
        try {
            let perm = await state.directoryHandle.queryPermission({ mode: 'readwrite' });
            if (perm === 'granted') return true;
            // Prompt the user to re-grant permission (only works during a user gesture)
            perm = await state.directoryHandle.requestPermission({ mode: 'readwrite' });
            return perm === 'granted';
        } catch (e) {
            return false;
        }
    }

    async function syncFromPC() {
        if (!state.directoryHandle) return;
        const granted = await requestPermissionIfNeeded();
        if (!granted) {
            showToast('Permission needed — click "Link Local PC Folder" again to re-grant');
            return;
        }
        try {
            let imported = 0;
            for await (const entry of state.directoryHandle.values()) {
                if (entry.kind !== 'file') continue;
                // Support both .txt and .md files
                if (!entry.name.endsWith('.txt') && !entry.name.endsWith('.md')) continue;

                const file = await entry.getFile();
                const content = await file.text();
                const name = entry.name.replace(/\.(txt|md)$/, '');

                // Check if document already exists in DB by name
                await new Promise((resolve) => {
                    try {
                        const tx = state.db.transaction(['items'], 'readwrite');
                        const store = tx.objectStore('items');
                        const req = store.getAll();
                        req.onsuccess = () => {
                            const exists = req.result.find(
                                item => item.name === name && item.type === 'file'
                            );
                            if (!exists) {
                                store.add({
                                    name,
                                    content,
                                    type: 'file',
                                    parentId: 'root',
                                    classLevel: 'General',
                                    subject: 'General Studies',
                                    chapter: '',
                                    topic: '',
                                    tags: [],
                                    isFavorite: false,
                                    readingProgress: 0,
                                    learningLevel: 'standard',
                                    whiteboard: null,
                                    createdAt: new Date().toISOString(),
                                    updatedAt: new Date().toISOString()
                                });
                                imported++;
                            }
                        };
                        tx.oncomplete = resolve;
                        tx.onerror = resolve;
                    } catch (e) { resolve(); }
                });
            }
            if (imported > 0) {
                showToast(`Imported ${imported} new file${imported > 1 ? 's' : ''} from PC folder`);
            }
        } catch (err) {
            console.warn('Sync from PC failed:', err);
            showToast('Could not read PC folder — permission may have expired');
        }
    }

    async function syncToPC(name, content) {
        if (!state.directoryHandle) return;
        const granted = await requestPermissionIfNeeded();
        if (!granted) return; // Silent fail on auto-save; user will see it when they manually save
        try {
            // Sanitize filename for Windows/Mac/Linux
            const safeName = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'Untitled';
            const fileHandle = await state.directoryHandle.getFileHandle(`${safeName}.txt`, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(content);
            await writable.close();
        } catch (err) {
            console.warn('PC Sync Write Failed:', err);
        }
    }

    // Called at startup to restore the persisted handle and re-check permission
    async function restoreHandleOnStartup() {
        try {
            const handle = await getSettingValue('fs_handle');
            if (!handle) return;
            state.directoryHandle = handle;
            // Check if permission is still granted (it won't be without a user gesture,
            // so we just quietly store the handle; the next user gesture will re-grant)
            updateConnectBtnLabel();
        } catch (e) {
            // Ignore — handle may be stale
        }
    }

    SF.sync = { connectFileSystem, pickAndConnect, syncFromPC, syncToPC, restoreHandleOnStartup, updateConnectBtnLabel };

})(window.SF = window.SF || {});
