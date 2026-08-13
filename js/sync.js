(function (SF) {
    'use strict';
    const { state, showToast } = SF.utils;
    const { setSettingValue } = SF.storage;

    // --- File System Sync ---
    async function connectFileSystem(onComplete) {
        try {
            state.directoryHandle = await window.showDirectoryPicker({
                mode: 'readwrite',
                id: 'studyflow_docs', // Remembers the last location in some browsers
                startIn: 'documents'
            });
            await setSettingValue('fs_handle', state.directoryHandle);
            showToast('Linked to StudyFlowDocs');

            // Initial Sync: Look for new files on PC
            await syncFromPC();
            if (onComplete) onComplete();
        } catch (err) {
            console.error(err);
            showToast('Sync Cancelled');
        }
    }

    async function syncFromPC() {
        if (!state.directoryHandle) return;
        try {
            if (await state.directoryHandle.queryPermission({ mode: 'readwrite' }) !== 'granted') return;

            for await (const entry of state.directoryHandle.values()) {
                if (entry.kind === 'file' && entry.name.endsWith('.txt')) {
                    const file = await entry.getFile();
                    const content = await file.text();
                    const name = entry.name.replace('.txt', '');

                    // Check if document exists in DB by name
                    const tx = state.db.transaction(['items'], 'readwrite');
                    const store = tx.objectStore('items');
                    const req = store.getAll();
                    req.onsuccess = () => {
                        const exists = req.result.find(item => item.name === name && item.type === 'file');
                        if (!exists) {
                            store.add({ name, content, type: 'file', parentId: 'root' });
                            console.log("Imported new file from PC:", name);
                        }
                    };
                }
            }
        } catch (err) { console.warn("Sync from PC failed:", err); }
    }

    async function syncToPC(name, content) {
        if (!state.directoryHandle) return;
        try {
            if (await state.directoryHandle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
                // We don't request permission in auto-save to avoid annoying popups
                return;
            }
            const fileHandle = await state.directoryHandle.getFileHandle(`${name.replace(/[<>:"/\\\\|?*]/g, '_')}.txt`, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(content);
            await writable.close();
        } catch (err) {
            console.warn("PC Sync Failed:", err);
        }
    }

    SF.sync = { connectFileSystem, syncFromPC, syncToPC };

})(window.SF = window.SF || {});
