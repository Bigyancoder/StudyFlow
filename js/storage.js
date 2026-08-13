(function (SF) {
    'use strict';
    const { state } = SF.utils;

    const DB_NAME = 'StudyFlowDB';
    const DB_VERSION = 7;

    // --- Database Initialization (v7) ---
    function openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('items')) {
                    const store = db.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
                    store.createIndex('parentId', 'parentId', { unique: false });
                }
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings');
                }
            };
            request.onsuccess = (e) => resolve(e.target.result);
            request.onerror = (e) => reject(e.target.error);
        });
    }

    // --- Items store (documents & folders) ---
    function getItemsByParent(parentId) {
        return new Promise((resolve, reject) => {
            const transaction = state.db.transaction(['items'], 'readonly');
            const store = transaction.objectStore('items');
            const index = store.index('parentId');
            const request = index.getAll(parentId);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    function addItem(item) {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readwrite');
            tx.objectStore('items').add(item);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    function deleteItemById(id) {
        return new Promise((resolve, reject) => {
            const transaction = state.db.transaction(['items'], 'readwrite');
            transaction.objectStore('items').delete(id);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    function getDocumentById(id) {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readonly');
            const req = tx.objectStore('items').get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function putDocument(doc) {
        return new Promise((resolve, reject) => {
            const transaction = state.db.transaction(['items'], 'readwrite');
            const req = transaction.objectStore('items').put(doc);
            req.onsuccess = (e) => resolve(e.target.result);
            req.onerror = () => reject(req.error);
        });
    }

    function getAllItems() {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readonly');
            const req = tx.objectStore('items').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function replaceAllItems(items) {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readwrite');
            const store = tx.objectStore('items');
            store.clear();
            items.forEach(item => store.put(item));
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    }

    // --- Settings store (fs_handle, custom_bg) ---
    function getSettingValue(key) {
        return new Promise((resolve, reject) => {
            try {
                const tx = state.db.transaction(['settings'], 'readonly');
                const req = tx.objectStore('settings').get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            } catch (e) { reject(e); }
        });
    }

    function setSettingValue(key, value) {
        return new Promise((resolve, reject) => {
            const transaction = state.db.transaction(['settings'], 'readwrite');
            transaction.objectStore('settings').put(value, key);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    // --- Highlights (per document, localStorage) ---
    function getHighlights(docId) {
        return JSON.parse(localStorage.getItem(`hl_${docId}`) || '[]');
    }

    function setHighlights(docId, list) {
        localStorage.setItem(`hl_${docId}`, JSON.stringify(list));
    }

    // --- Session persistence (localStorage) ---
    function saveSessionState(screen, docId, folderId, folderPath) {
        localStorage.setItem('studyflow_active_screen', screen);
        localStorage.setItem('studyflow_current_doc_id', docId);
        localStorage.setItem('studyflow_current_folder', folderId);
        localStorage.setItem('studyflow_folder_path', JSON.stringify(folderPath));
    }

    function loadSessionState() {
        const savedFolderRaw = localStorage.getItem('studyflow_current_folder');
        const folder = savedFolderRaw ? (savedFolderRaw === 'root' ? 'root' : parseInt(savedFolderRaw)) : undefined;
        const savedPath = localStorage.getItem('studyflow_folder_path');
        const path = savedPath ? JSON.parse(savedPath) : undefined;
        const docId = localStorage.getItem('studyflow_current_doc_id');
        const screen = localStorage.getItem('studyflow_active_screen') || 'library';
        return { folder, path, docId, screen };
    }

    // --- Global appearance/tool settings (localStorage) ---
    function getGlobalSettings() {
        return JSON.parse(localStorage.getItem('studyflow_final_settings') || '{}');
    }

    function setGlobalSettings(settings) {
        localStorage.setItem('studyflow_final_settings', JSON.stringify(settings));
    }

    SF.storage = {
        openDatabase, getItemsByParent, addItem, deleteItemById, getDocumentById, putDocument, getAllItems, replaceAllItems,
        getSettingValue, setSettingValue, getHighlights, setHighlights,
        saveSessionState, loadSessionState, getGlobalSettings, setGlobalSettings
    };

})(window.SF = window.SF || {});
