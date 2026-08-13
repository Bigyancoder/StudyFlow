(function (SF) {
    'use strict';
    const { dom, state, showToast } = SF.utils;
    const { getItemsByParent, addItem, deleteItemById, putDocument, setSettingValue, saveSessionState, getHighlights, setHighlights, getAllItems, replaceAllItems, getDocProgress, setDocProgress } = SF.storage;

    const GEMINI_API_KEY = "YOUR_API_KEY_HERE";

    function escapeHtml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    let selectedImageMarker = null;
    const classroom = { active: false, pointer: false, sections: [], index: 0, requestedFullscreen: false };
    const whiteboard = { drawing: false, eraser: false, context: null, canvas: null, lastX: 0, lastY: 0 };

    function tableHtmlToBlock(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const table = doc.querySelector('table');
        if (!table) return null;
        const rows = Array.from(table.querySelectorAll('tr')).map(row =>
            Array.from(row.querySelectorAll('th, td')).map(cell => cell.innerText.replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()).join('\t')
        ).filter(Boolean);
        return rows.length ? `[[TABLE]]\n${rows.join('\n')}\n[[/TABLE]]` : null;
    }

    function imageUrlFromTransfer(dataTransfer) {
        const html = dataTransfer.getData('text/html');
        if (html) {
            const image = new DOMParser().parseFromString(html, 'text/html').querySelector('img');
            if (image && image.src) return image.src;
        }
        const uri = dataTransfer.getData('text/uri-list').split('\n').find(line => line && !line.startsWith('#'));
        const text = dataTransfer.getData('text/plain').trim();
        const candidate = uri || text;
        return /^(https?:|data:image\/)/i.test(candidate) ? candidate : null;
    }

    function imageFileFromTransfer(dataTransfer) {
        return Array.from(dataTransfer.files || []).find(file => file.type && file.type.startsWith('image/')) || null;
    }

    function fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    }

    function makeImageMarker(url, width = 420, shape = 'rounded') {
        return `[[IMAGE|${url.replace(/\|/g, '%7C')}|${width}|${shape}]]`;
    }

    function insertTextAtCursor(textarea, text) {
        const start = textarea.selectionStart == null ? textarea.value.length : textarea.selectionStart;
        const end = textarea.selectionEnd == null ? textarea.value.length : textarea.selectionEnd;
        const before = textarea.value.slice(0, start);
        const after = textarea.value.slice(end);
        textarea.value = `${before}${before && !before.endsWith('\n') ? '\n' : ''}${text}${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
        textarea.selectionStart = textarea.selectionEnd = start + text.length + (before && !before.endsWith('\n') ? 1 : 0);
    }

    function replaceSelectedImage(width, shape) {
        if (!selectedImageMarker || !dom.textInput) return;
        const match = selectedImageMarker.match(/^\[\[IMAGE\|(.+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
        if (!match) return;
        const updated = makeImageMarker(match[1], width || Number(match[2]), shape || match[3]);
        dom.textInput.value = dom.textInput.value.replace(selectedImageMarker, updated);
        selectedImageMarker = updated;
        saveDocument(true);
        updateReaderContent();
    }

    function insertImageInEditor(marker) {
        if (!dom.textInput) return;
        insertTextAtCursor(dom.textInput, marker);
        selectedImageMarker = marker;
        showToast('Image added. It will appear in Reading mode.');
    }

    function insertEditorFormatting(prefix, wrap = '') {
        if (!dom.textInput) return;
        const start = dom.textInput.selectionStart;
        const end = dom.textInput.selectionEnd;
        const selected = dom.textInput.value.slice(start, end);
        const replacement = wrap ? `${wrap}${selected || 'text'}${wrap}` : `${prefix}${selected || 'text'}`;
        dom.textInput.setRangeText(replacement, start, end, 'select');
        dom.textInput.focus();
    }

    function canvasPoint(event) {
        const rect = whiteboard.canvas.getBoundingClientRect();
        return { x: (event.clientX - rect.left) * (whiteboard.canvas.width / rect.width), y: (event.clientY - rect.top) * (whiteboard.canvas.height / rect.height) };
    }

    function saveWhiteboard() {
        if (!whiteboard.canvas) return;
        state.whiteboardData = whiteboard.canvas.toDataURL('image/png');
        saveDocument(true);
    }

    function loadWhiteboardImage(dataUrl) {
        if (!dataUrl || !whiteboard.context) return;
        const image = new Image();
        image.onload = () => whiteboard.context.drawImage(image, 0, 0, whiteboard.canvas.width, whiteboard.canvas.height);
        image.src = dataUrl;
    }

    function resizeWhiteboard() {
        if (!whiteboard.canvas || !whiteboard.canvas.parentElement.classList.contains('active')) return;
        const previous = whiteboard.canvas.toDataURL();
        const ratio = Math.max(1, window.devicePixelRatio || 1);
        whiteboard.canvas.width = window.innerWidth * ratio;
        whiteboard.canvas.height = window.innerHeight * ratio;
        whiteboard.context = whiteboard.canvas.getContext('2d');
        whiteboard.context.lineCap = 'round'; whiteboard.context.lineJoin = 'round';
        loadWhiteboardImage(previous === 'data:,' ? state.whiteboardData : previous);
    }

    function toggleWhiteboard(show) {
        const panel = document.getElementById('whiteboard-panel');
        if (!panel) return;
        const open = show == null ? !panel.classList.contains('active') : show;
        panel.classList.toggle('active', open);
        if (open) resizeWhiteboard();
        else saveWhiteboard();
    }

    function downloadFile(content, filename, type) {
        const url = URL.createObjectURL(new Blob([content], { type }));
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function downloadLibraryBackup() {
        const items = await getAllItems();
        const highlights = Object.fromEntries(items.filter(item => item.type === 'file').map(item => [item.id, getHighlights(item.id)]));
        const backup = {
            app: 'StudyFlow', version: 1, exportedAt: new Date().toISOString(), items, highlights,
            settings: SF.storage.getGlobalSettings()
        };
        downloadFile(JSON.stringify(backup, null, 2), `studyflow-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
        showToast('Complete backup downloaded');
    }

    async function restoreLibraryBackup(file) {
        try {
            const backup = JSON.parse(await file.text());
            if (backup.app !== 'StudyFlow' || !Array.isArray(backup.items) || !backup.items.every(item => item && ['file', 'folder'].includes(item.type))) throw new Error('Invalid backup');
            if (!confirm(`Restore ${backup.items.length} library items? This replaces the current local library. Download a backup first if needed.`)) return;
            await replaceAllItems(backup.items);
            Object.entries(backup.highlights || {}).forEach(([id, values]) => setHighlights(id, Array.isArray(values) ? values : []));
            if (backup.settings && typeof backup.settings === 'object') SF.storage.setGlobalSettings(backup.settings);
            state.currentDocId = null;
            state.currentFolderId = 'root';
            state.folderPath = [];
            switchScreen('library');
            showToast('Backup restored successfully');
        } catch (error) {
            console.error('Restore failed:', error);
            showToast('That file is not a valid StudyFlow backup');
        }
    }

    function placeImageMarker(marker, event) {
        if (!dom.textInput || !dom.readerContent) return;
        const candidates = Array.from(dom.readerContent.querySelectorAll('.reader-image, [data-raw]')).filter(candidate =>
            !candidate.classList.contains('reader-image') || candidate.dataset.imageMarker !== marker
        );
        if (!candidates.length) {
            dom.textInput.value = `${dom.textInput.value.trimEnd()}\n${marker}`;
            return;
        }
        const pointElement = document.elementFromPoint(event.clientX, event.clientY);
        const directCandidate = pointElement ? pointElement.closest('.reader-image, [data-raw]') : null;
        const direct = directCandidate && (!directCandidate.classList.contains('reader-image') || directCandidate.dataset.imageMarker !== marker) ? directCandidate : null;
        const target = direct || candidates.reduce((nearest, candidate) => {
            const rect = candidate.getBoundingClientRect();
            const distance = Math.abs((rect.top + rect.bottom) / 2 - event.clientY);
            return !nearest || distance < nearest.distance ? { candidate, distance } : nearest;
        }, null).candidate;
        const token = target.classList.contains('reader-image') ? target.dataset.imageMarker : target.getAttribute('data-raw');
        const rect = target.getBoundingClientRect();
        const before = event.clientY < rect.top + rect.height / 2;
        dom.textInput.value = dom.textInput.value.replace(token, before ? `${marker}\n${token}` : `${token}\n${marker}`);
    }

    function setupReaderMedia() {
        if (!dom.readerContent || !dom.scrollContainer) return;
        const widthInput = document.getElementById('image-width');
        const shapeInput = document.getElementById('image-shape');
        const widthValue = document.getElementById('image-width-val');

        dom.readerContent.querySelectorAll('.reader-image').forEach(image => {
            image.addEventListener('click', () => {
                dom.readerContent.querySelectorAll('.reader-image').forEach(el => el.classList.remove('selected'));
                image.classList.add('selected');
                selectedImageMarker = image.dataset.imageMarker;
                const info = selectedImageMarker.match(/^\[\[IMAGE\|.+\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
                if (info && widthInput && shapeInput) {
                    widthInput.value = info[1]; shapeInput.value = info[2];
                    if (widthValue) widthValue.textContent = `${info[1]}px`;
                }
            });
            image.querySelectorAll('[data-image-action]').forEach(button => {
                button.addEventListener('click', event => {
                    event.stopPropagation();
                    const info = image.dataset.imageMarker.match(/^\[\[IMAGE\|.+\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
                    if (!info) return;
                    const action = button.dataset.imageAction;
                    if (action === 'smaller') replaceSelectedImage(Math.max(120, Number(info[1]) - 50));
                    if (action === 'larger') replaceSelectedImage(Math.min(1000, Number(info[1]) + 50));
                    if (action === 'shape') {
                        const shapes = ['rounded', 'square', 'circle', 'hexagon', 'star', 'transparent', 'emoji'];
                        replaceSelectedImage(null, shapes[(shapes.indexOf(info[2]) + 1) % shapes.length]);
                    }
                });
            });
            image.addEventListener('dragstart', event => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('application/x-studyflow-image', image.dataset.imageMarker);
            });
        });
    }

    function switchScreen(screenName, isBack = false) {
        if (screenName !== 'reading' && classroom.active) setClassroomMode(false);
        if (!isBack) {
            if (state.navStack[state.navStack.length - 1] !== screenName) {
                state.navStack.push(screenName);
            }
        }

        Object.keys(dom.screens).forEach(key => {
            if (dom.screens[key]) {
                dom.screens[key].classList.toggle('active', key === screenName);
            }
        });
        
        if (screenName !== 'reading' && SF.scroll && typeof SF.scroll.pauseScroll === 'function') {
            SF.scroll.pauseScroll();
        }
        
        saveSessionState(screenName, state.currentDocId, state.currentFolderId, state.folderPath);
        if (screenName === 'library') loadLibrary();
    }

    function goBack() {
        if (state.navStack.length > 1) {
            state.navStack.pop(); 
            const previousScreen = state.navStack[state.navStack.length - 1];
            switchScreen(previousScreen, true);
        } else {
            switchScreen('library', true);
        }
    }

    async function loadLibrary() {
        if (!state.db || !dom.libraryList) return;
        dom.libraryList.innerHTML = '';

        const createDocCard = document.createElement('div');
        createDocCard.className = 'item-card create-btn-card';
        createDocCard.innerHTML = `<span class="icon">➕</span><div class="name">New Document</div>`;
        createDocCard.onclick = () => { 
            state.currentDocId = null; 
            if(dom.docTitleInput) dom.docTitleInput.value = ''; 
            if(dom.textInput) dom.textInput.value = ''; 
            state.navStack = ['library'];
            switchScreen('editor'); 
        };
        dom.libraryList.appendChild(createDocCard);

        const createFolderCard = document.createElement('div');
        createFolderCard.className = 'item-card create-btn-card';
        createFolderCard.innerHTML = `<span class="icon">📁+</span><div class="name">New Folder</div>`;
        createFolderCard.onclick = async () => {
            const name = prompt('Folder Name:');
            if (!name) return;
            await addItem({ name, type: 'folder', parentId: state.currentFolderId });
            loadLibrary();
        };
        dom.libraryList.appendChild(createFolderCard);

        const items = await getItemsByParent(state.currentFolderId);
        items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
        items.forEach(renderItem);

        updateBreadcrumb();

        if (SF.search && typeof SF.search.buildIndex === 'function') {
            const allItems = await getAllItems();
            SF.search.buildIndex(allItems.filter(i => i.type === 'file'));
        }

        const syncBtn = document.getElementById('connect-fs-btn');
        if (syncBtn && state.directoryHandle) {
            syncBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> PC Linked';
            syncBtn.style.borderColor = 'var(--accent-color)';
            syncBtn.style.color = 'var(--accent-color)';
        }
    }

    function renderItem(item) {
        if (!dom.libraryList) return;
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
            <span class="icon">${item.type === 'folder' ? '📁' : '📄'}</span>
            <div class="name">${escapeHtml(item.name)}</div>
            <button class="delete-item" data-id="${item.id}" aria-label="Delete">✖</button>
        `;
        card.onclick = (e) => {
            if (e.target.classList.contains('delete-item')) { deleteItem(item.id); return; }
            if (item.type === 'folder') {
                state.folderPath.push({ id: state.currentFolderId, name: item.name });
                state.currentFolderId = item.id;
                loadLibrary();
                switchScreen('library');
            } else {
                openDocument(item);
            }
        };
        dom.libraryList.appendChild(card);
    }

    function renderSearchResults(results) {
        if (!dom.libraryList) return;
        dom.libraryList.innerHTML = '';
        if (results.length === 0) {
            dom.libraryList.innerHTML = '<div class="empty-state">No documents found matching your search.</div>';
            return;
        }
        results.forEach(res => {
            const card = document.createElement('div');
            card.className = 'item-card';
            card.style.gridColumn = "1 / -1"; 
            card.style.textAlign = "left";
            card.innerHTML = `
                <div style="display:flex; align-items:center; gap:15px;">
                    <span class="icon" style="margin:0; font-size:2rem;">📄</span>
                    <div>
                        <div class="name" style="font-size:1.1rem; color:var(--accent-color);">${escapeHtml(res.title || 'Untitled')}</div>
                        <div style="font-size:0.85rem; opacity:0.7; margin-top:5px;">${res.snippet}</div>
                    </div>
                </div>
            `;
            card.onclick = async () => {
                const doc = await SF.storage.getDocumentById(parseInt(res.id));
                if (doc) openDocument(doc);
            };
            dom.libraryList.appendChild(card);
        });
    }

    async function deleteItem(id) {
        if (!confirm('Delete this item permanently?')) return;
        await deleteItemById(id);
        loadLibrary();
    }

    function updateBreadcrumb() {
        if (!dom.breadcrumbContainer) return;
        dom.breadcrumbContainer.innerHTML = '';
        const homeSpan = document.createElement('span');
        homeSpan.textContent = 'Home';
        homeSpan.onclick = () => { state.currentFolderId = 'root'; state.folderPath = []; loadLibrary(); switchScreen('library'); };
        dom.breadcrumbContainer.appendChild(homeSpan);

        state.folderPath.forEach((f, i) => {
            const span = document.createElement('span');
            span.textContent = f.name;
            span.onclick = () => {
                state.folderPath = state.folderPath.slice(0, i + 1);
                state.currentFolderId = f.id;
                loadLibrary();
                switchScreen('library');
            };
            dom.breadcrumbContainer.appendChild(span);
        });
    }

    async function handleBgUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (event) => {
            const base64 = event.target.result;
            await setSettingValue('custom_bg', base64);
            applyBackground(base64);
        };
        reader.readAsDataURL(file);
    }

    function applyBackground(base64) {
        if (!base64) return dom.body.classList.remove('has-custom-bg');
        dom.body.classList.add('has-custom-bg');
        let style = document.getElementById('dynamic-bg-style');
        if (!style) {
            style = document.createElement('style');
            style.id = 'dynamic-bg-style';
            document.head.appendChild(style);
        }
        style.innerHTML = `body::before { background-image: url(${base64}) !important; opacity: 1 !important; }`;
    }

    function updateReaderContent() {
        if (!dom.readerContent || !dom.textInput || !SF.parser) return;
        
        const titleDisplay = document.getElementById('reader-doc-title');
        if (titleDisplay && dom.docTitleInput) {
            titleDisplay.textContent = dom.docTitleInput.value || 'Untitled';
        }

        dom.readerContent.innerHTML = SF.parser.parseContent(dom.textInput.value);
        enableInlineEditing();
        setupReaderMedia();
        generateOutline();
        if (classroom.active) refreshClassroomSections();
        if (typeof SF.parser.renderLaTeX === 'function') SF.parser.renderLaTeX();
        renderHighlights();
    }

    function enableInlineEditing() {
        if (!dom.readerContent) return;
        
        const blocks = dom.readerContent.querySelectorAll('[data-raw]');
        
        blocks.forEach(block => {
            block.style.cursor = 'text'; 
            block.title = "Click to edit";

            block.onclick = (e) => {
                if (window.getSelection().toString().length > 0) return;
                if (block.querySelector('textarea')) return;

                const rawText = block.getAttribute('data-raw');
                if (rawText == null) return;

                const textarea = document.createElement('textarea');
                textarea.className = 'inline-edit-box';
                textarea.value = rawText; 
                
                textarea.style.height = 'auto';
                
                block.innerHTML = '';
                block.appendChild(textarea);
                textarea.style.height = (textarea.scrollHeight + 20) + 'px';
                textarea.focus();

                const saveEdit = () => {
                    const newText = textarea.value;
                    if (newText !== rawText) {
                        if (dom.textInput) {
                            dom.textInput.value = dom.textInput.value.replace(rawText, newText);
                            saveDocument(true); 
                            updateReaderContent(); 
                            showToast('Edit Saved');
                        }
                    } else {
                        updateReaderContent(); 
                    }
                };

                textarea.onblur = saveEdit;
                textarea.onkeydown = (ev) => {
                    if (ev.key === 'Enter' && ev.shiftKey) {
                        ev.preventDefault();
                        textarea.blur(); 
                    }
                };
            };
        });
    }

    function generateOutline() {
        if (!dom.outlineList || !dom.readerContent) return;
        dom.outlineList.innerHTML = '';
        const targets = dom.readerContent.querySelectorAll('.detected-heading, .detected-question');
        if (targets.length === 0) return dom.outlineList.innerHTML = '<div class="empty-state">No outline items detected.</div>';
        targets.forEach((el, i) => {
            el.id = `jump-${i}`;
            const item = document.createElement('div');
            item.className = 'outline-item';
            item.style.cssText = "padding:8px; background:var(--input-bg); border-radius:6px; margin-bottom:5px; font-size:0.85rem; cursor:pointer;";
            item.textContent = el.textContent;
            item.onclick = () => el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            dom.outlineList.appendChild(item);
        });
    }

    function updateClassroomLabel() {
        const label = document.getElementById('classroom-section-label');
        if (!label) return;
        label.textContent = classroom.sections.length ? `Section ${classroom.index + 1} of ${classroom.sections.length}` : (dom.docTitleInput && dom.docTitleInput.value) || 'Lesson';
    }

    function refreshClassroomSections() {
        classroom.sections = dom.readerContent ? Array.from(dom.readerContent.querySelectorAll('.detected-heading, h1, h2, h3')) : [];
        if (!classroom.sections.length && dom.readerContent) classroom.sections = [dom.readerContent];
        classroom.index = Math.max(0, Math.min(classroom.index, classroom.sections.length - 1));
        updateClassroomLabel();
    }

    function goToClassroomSection(change) {
        if (!classroom.active) return;
        refreshClassroomSections();
        classroom.index = Math.max(0, Math.min(classroom.sections.length - 1, classroom.index + change));
        const section = classroom.sections[classroom.index];
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        updateClassroomLabel();
    }

    function setClassroomPointer(enabled) {
        classroom.pointer = enabled;
        dom.body.classList.toggle('pointer-active', enabled);
        const button = document.getElementById('classroom-pointer-btn');
        if (button) button.classList.toggle('active', enabled);
    }

    function setClassroomMode(enabled) {
        classroom.active = enabled;
        dom.body.classList.toggle('classroom-mode', enabled);
        dom.body.classList.toggle('clock-visible', enabled && document.getElementById('classroom-clock-toggle').checked);
        if (enabled) {
            if (SF.scroll && SF.scroll.pauseScroll) SF.scroll.pauseScroll();
            refreshClassroomSections();
            const top = dom.scrollContainer ? dom.scrollContainer.getBoundingClientRect().top : 0;
            classroom.index = classroom.sections.reduce((best, section, index) => Math.abs(section.getBoundingClientRect().top - top) < Math.abs(classroom.sections[best].getBoundingClientRect().top - top) ? index : best, 0);
            updateClassroomLabel();
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().then(() => { classroom.requestedFullscreen = true; }).catch(() => {});
            }
            showToast('Classroom Mode: use Left/Right to change sections, L for pointer');
        } else {
            setClassroomPointer(false);
            if (classroom.requestedFullscreen && document.fullscreenElement) document.exitFullscreen().catch(() => {});
            classroom.requestedFullscreen = false;
        }
    }

    function openDocument(item) {
        state.currentDocId = item.id;
        if(dom.docTitleInput) dom.docTitleInput.value = item.name;
        if(dom.textInput) dom.textInput.value = item.content || '';
        state.whiteboardData = item.whiteboard || null;
        state.navStack = ['library'];
        switchScreen('editor');
    }

    let isSaving = false;

    async function saveDocument(silent = false) {
        if (!state.db) {
            showToast("Database error: Cannot save");
            return;
        }
        
        if (isSaving) return; 
        isSaving = true;
        
        const isNew = !state.currentDocId || state.currentDocId === 'null';
        const name = dom.docTitleInput ? dom.docTitleInput.value || 'Untitled' : 'Untitled';
        const content = dom.textInput ? dom.textInput.value : '';
        const parentId = state.currentFolderId || 'root';
        
        try {
            if (isNew) {
                const newId = await addItem({ name, content, whiteboard: state.whiteboardData, type: 'file', parentId });
                state.currentDocId = newId; 
            } else {
                await putDocument({ id: parseInt(state.currentDocId), name, content, whiteboard: state.whiteboardData, type: 'file', parentId });
            }
            
            localStorage.setItem('studyflow_current_doc_id', state.currentDocId);
            
            if (state.directoryHandle && SF.sync && typeof SF.sync.syncToPC === 'function') {
                try {
                    await SF.sync.syncToPC(name, content, state.currentDocId);
                    if (!silent) showToast('Saved & Synced to PC');
                } catch (syncErr) {
                    console.warn("PC Sync failed during save:", syncErr);
                    if (!silent) showToast('Saved Locally (PC Sync Failed)');
                }
            } else {
                if (!silent) showToast('Document Saved');
            }
            
            if (isNew) loadLibrary();
            
        } catch (error) {
            console.error("Save failed:", error);
            showToast("Error saving document!");
        } finally {
            setTimeout(() => { isSaving = false; }, 500);
        }
    }

    async function askGemini(promptText, originalText) {
        if (!GEMINI_API_KEY || GEMINI_API_KEY === "YOUR_API_KEY_HERE") {
            showToast("Please add your Gemini API Key in ui.js!");
            return null;
        }
        if (!navigator.onLine) {
            showToast("AI requires an internet connection.");
            return null;
        }
        
        showToast("🤖 AI is processing...", 3000);
        
        try {
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: `You are an expert study assistant. \n\nInstruction: ${promptText}\n\nText:\n"""\n${originalText}\n"""\n\nReturn ONLY the final modified text. Do not include markdown formatting like \`\`\` or explanations.` }] }]
                })
            });
            
            const data = await response.json();
            if (data.candidates && data.candidates[0].content.parts[0].text) {
                return data.candidates[0].content.parts[0].text.trim();
            } else {
                throw new Error("Invalid response from Gemini");
            }
        } catch (err) {
            console.error(err);
            showToast("AI Request Failed.");
            return null;
        }
    }

    function showSelectionMenu(rect, text) {
        hideSelectionMenu();
        if (!text.trim()) return;

        state.selectionMenu = document.createElement('div');
        state.selectionMenu.className = 'selection-menu';
        
        let x = rect.left + rect.width / 2;
        let y = rect.top - 10; 

        state.selectionMenu.innerHTML = `
            <button class="btn secondary-btn" id="sm-copy" title="Copy">📋</button>
            <button class="btn secondary-btn" id="sm-cut" title="Cut/Delete">✂️</button>
            <button class="btn secondary-btn" id="sm-edit" title="Replace/Edit">✏️</button>
            <button class="btn secondary-btn" id="sm-insert" title="Insert Around">➕</button>
            <div class="selection-menu-divider"></div>
            <button class="btn secondary-btn" id="sm-bold" title="Bold"><b>B</b></button>
            <button class="btn secondary-btn" id="sm-italic" title="Italic"><i>I</i></button>
            <button class="btn secondary-btn" id="sm-underline" title="Underline"><u>U</u></button>
            <input type="color" id="sm-color" title="Text Color" style="width:28px;height:28px;border:none;border-radius:4px;cursor:pointer;background:transparent;padding:0;">
            <button class="btn secondary-btn" id="sm-clear" title="Clear Formatting">🧹</button>
            <div class="selection-menu-divider"></div>
            <button class="btn secondary-btn" id="sm-h" title="Make Heading">H</button>
            <button class="btn secondary-btn" id="sm-q" title="Make Question">?</button>
            <button class="btn secondary-btn" id="sm-t" title="Normal Text">T</button>
            <div class="selection-menu-divider"></div>
            <button class="btn primary-btn" id="sm-ai" title="AI Assistant" style="padding:4px 10px; font-size:0.8rem; border-radius:8px; background:#a855f7;">🤖 AI</button>
            <button class="btn primary-btn" id="sm-hl" title="Save Quote">✨ Highlight</button>
        `;
        
        dom.body.appendChild(state.selectionMenu);

        const menuRect = state.selectionMenu.getBoundingClientRect();
        if (x - menuRect.width / 2 < 10) x = menuRect.width / 2 + 10;
        if (x + menuRect.width / 2 > window.innerWidth - 10) x = window.innerWidth - menuRect.width / 2 - 10;
        if (y - menuRect.height < 10) y = rect.bottom + menuRect.height + 10; 

        state.selectionMenu.style.left = `${x}px`;
        state.selectionMenu.style.top = `${y - menuRect.height}px`;
        state.selectionMenu.style.transform = `translateX(-50%)`;

        const modifyRawText = (newText) => {
            if (!dom.textInput) return;
            dom.textInput.value = dom.textInput.value.replace(text, newText);
            saveDocument(true);
            updateReaderContent();
            hideSelectionMenu();
            window.getSelection().removeAllRanges();
        };

        const applyPrefix = (prefix) => {
            if (!dom.textInput) return;
            const lines = dom.textInput.value.split('\n');
            let replaced = false;
            for (let i = 0; i < lines.length; i++) {
                if (lines[i].includes(text)) {
                    lines[i] = prefix + lines[i].replace(/^\[[HQT]\]\s*/, '');
                    replaced = true;
                    break; 
                }
            }
            if (replaced) {
                dom.textInput.value = lines.join('\n');
                saveDocument(true);
                updateReaderContent();
                showToast('Format Updated');
            }
            hideSelectionMenu();
            window.getSelection().removeAllRanges();
        };

        document.getElementById('sm-copy').onclick = () => {
            navigator.clipboard.writeText(text);
            showToast('Copied to clipboard');
            hideSelectionMenu();
            window.getSelection().removeAllRanges();
        };
        
        document.getElementById('sm-cut').onclick = () => {
            navigator.clipboard.writeText(text);
            modifyRawText('');
            showToast('Text cut & deleted');
        };
        
        document.getElementById('sm-edit').onclick = () => {
            const newText = prompt('Replace selected text with:', text);
            if (newText !== null) modifyRawText(newText);
        };
        
        document.getElementById('sm-insert').onclick = () => {
            const before = prompt('Text to insert BEFORE selection:', '') || '';
            const after = prompt('Text to insert AFTER selection:', '') || '';
            if (before || after) modifyRawText(before + text + after);
        };
        
        document.getElementById('sm-bold').onclick = () => modifyRawText(`**${text}**`);
        document.getElementById('sm-italic').onclick = () => modifyRawText(`*${text}*`);
        document.getElementById('sm-underline').onclick = () => modifyRawText(`[u]${text}[/u]`);
        
        document.getElementById('sm-color').onchange = (e) => {
            modifyRawText(`[c=${e.target.value}]${text}[/c]`);
        };

        document.getElementById('sm-clear').onclick = () => {
            let clean = text
                .replace(/\*\*/g, '')
                .replace(/\*/g, '')
                .replace(/\[u\]/gi, '')
                .replace(/\[\/u\]/gi, '')
                .replace(/\[c=[^\]]+\]/gi, '')
                .replace(/\[\/c\]/gi, '');
            modifyRawText(clean);
            showToast('Formatting Cleared');
        };

        document.getElementById('sm-h').onclick = () => applyPrefix('[H] ');
        document.getElementById('sm-q').onclick = () => applyPrefix('[Q] ');
        document.getElementById('sm-t').onclick = () => applyPrefix('[T] ');

        document.getElementById('sm-ai').onclick = async () => {
            const promptText = prompt("What should AI do with this text? (e.g., 'Fix grammar', 'Summarize', 'Rewrite as bullet points')");
            if (!promptText) return;
            
            const newText = await askGemini(promptText, text);
            if (newText && dom.textInput) {
                dom.textInput.value = dom.textInput.value.replace(text, newText);
                saveDocument(true);
                updateReaderContent();
                showToast('AI Update Applied!');
            }
            hideSelectionMenu();
            window.getSelection().removeAllRanges();
        };

        document.getElementById('sm-hl').onclick = () => {
            const list = getHighlights(state.currentDocId);
            list.unshift(text);
            setHighlights(state.currentDocId, list);
            updateReaderContent();
            hideSelectionMenu();
            showToast('Snippet Saved to Quotes');
            window.getSelection().removeAllRanges();
        };
    }

    function hideSelectionMenu() {
        if (state.selectionMenu) { state.selectionMenu.remove(); state.selectionMenu = null; }
    }

    document.addEventListener('mousedown', (e) => {
        if (state.selectionMenu && !state.selectionMenu.contains(e.target)) {
            if (window.getSelection().toString().trim() === '') {
                hideSelectionMenu();
            }
        }
    });

    function renderHighlights() {
        if (!dom.highlightsListEl) return;
        const list = getHighlights(state.currentDocId);
        dom.highlightsListEl.innerHTML = list.length
            ? list.map((h, i) => `<div class="highlight-item" onclick="jumpToHighlight(${i})" style="background:var(--input-bg); padding:10px; border-radius:8px; margin-bottom:10px; border-left:3px solid var(--accent-color); cursor:pointer; position:relative;"><div style="font-size:0.85rem; padding-right:20px;">"${escapeHtml(h)}"</div><span onclick="event.stopPropagation(); deleteHighlight(${i})" style="position:absolute; top:8px; right:8px; opacity:0.5;">✖</span></div>`).join('')
            : '<div class="empty-state">No quotes saved.</div>';
    }

    window.jumpToHighlight = (idx) => {
        const target = document.getElementById(`hl-target-${idx}`);
        if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            target.style.backgroundColor = 'white'; target.style.color = 'black';
            setTimeout(() => { target.style.backgroundColor = ''; target.style.color = ''; }, 1500);
        }
    };

    window.deleteHighlight = (idx) => {
        const list = getHighlights(state.currentDocId);
        list.splice(idx, 1);
        setHighlights(state.currentDocId, list);
        updateReaderContent();
    };

    function bind(id, attach) {
        const el = document.getElementById(id);
        if (el) attach(el);
        return el;
    }

    function initUIEvents() {
        document.querySelectorAll('[data-editor-wrap]').forEach(button => {
            button.onclick = () => insertEditorFormatting('', button.dataset.editorWrap);
        });
        document.querySelectorAll('[data-editor-prefix]').forEach(button => {
            button.onclick = () => insertEditorFormatting(button.dataset.editorPrefix);
        });
        bind('insert-table-btn', el => { el.onclick = () => insertTextAtCursor(dom.textInput, '[[TABLE]]\nColumn 1\tColumn 2\nValue 1\tValue 2\n[[/TABLE]]'); });
        bind('insert-image-url-editor-btn', el => {
            el.onclick = () => {
                const url = prompt('Paste a direct image URL (https://…):');
                if (url && /^(https?:|data:image\/)/i.test(url.trim())) insertImageInEditor(makeImageMarker(url.trim()));
            };
        });
        bind('insert-quiz-btn', el => {
            el.onclick = () => {
                const type = prompt('Quiz type: 1 = Multiple choice, 2 = True/False, 3 = Short answer', '1');
                const question = prompt('Question:', 'Write your question here');
                if (!question) return;
                let block = `[[QUIZ]]\nQ: ${question}\n`;
                if (type === '1') {
                    const options = ['A', 'B', 'C', 'D'].map(letter => prompt(`Option ${letter}:`, letter === 'A' ? 'Correct option' : 'Option text'));
                    if (options.some(option => option === null)) return;
                    block += options.map((option, index) => `${String.fromCharCode(65 + index)}) ${option}`).join('\n') + '\n';
                } else if (type === '2') block += 'A) True\nB) False\n';
                const answer = prompt('Answer to reveal:', type === '2' ? 'True' : 'Write the answer here');
                if (answer === null) return;
                insertTextAtCursor(dom.textInput, `${block}A: ${answer}\n[[/QUIZ]]`);
                showToast('Offline quiz question added');
            };
        });

        const whiteboardPanel = document.getElementById('whiteboard-panel');
        whiteboard.canvas = document.getElementById('whiteboard-canvas');
        if (whiteboard.canvas) {
            const draw = event => {
                if (!whiteboard.drawing) return;
                const point = canvasPoint(event);
                const baseSize = Number(document.getElementById('whiteboard-size').value);
                const size = (whiteboard.eraser ? baseSize * 4 : baseSize) * Math.max(1, window.devicePixelRatio || 1);
                whiteboard.context.globalCompositeOperation = whiteboard.eraser ? 'destination-out' : 'source-over';
                whiteboard.context.strokeStyle = document.getElementById('whiteboard-color').value;
                whiteboard.context.lineWidth = size;
                whiteboard.context.beginPath();
                whiteboard.context.moveTo(whiteboard.lastX, whiteboard.lastY);
                whiteboard.context.lineTo(point.x, point.y);
                whiteboard.context.stroke();
                whiteboard.lastX = point.x; whiteboard.lastY = point.y;
            };
            whiteboard.canvas.addEventListener('pointerdown', event => {
                const point = canvasPoint(event);
                whiteboard.drawing = true; whiteboard.lastX = point.x; whiteboard.lastY = point.y;
                whiteboard.canvas.setPointerCapture(event.pointerId);
            });
            whiteboard.canvas.addEventListener('pointermove', draw);
            ['pointerup', 'pointercancel'].forEach(type => whiteboard.canvas.addEventListener(type, () => {
                if (whiteboard.drawing) { whiteboard.drawing = false; saveWhiteboard(); }
            }));
            window.addEventListener('resize', resizeWhiteboard);
        }
        bind('whiteboard-toggle-btn', el => { el.onclick = () => toggleWhiteboard(); });
        bind('whiteboard-close-btn', el => { el.onclick = () => toggleWhiteboard(false); });
        bind('whiteboard-eraser-btn', el => {
            el.onclick = () => {
                whiteboard.eraser = !whiteboard.eraser;
                if (whiteboardPanel) whiteboardPanel.classList.toggle('eraser', whiteboard.eraser);
                el.classList.toggle('active', whiteboard.eraser);
                el.textContent = whiteboard.eraser ? 'Large eraser' : 'Eraser';
            };
        });
        bind('whiteboard-clear-btn', el => {
            el.onclick = () => {
                if (!whiteboard.context || !confirm('Clear this lesson whiteboard?')) return;
                whiteboard.context.clearRect(0, 0, whiteboard.canvas.width, whiteboard.canvas.height);
                saveWhiteboard();
            };
        });

        document.addEventListener('mousemove', event => {
            if (!classroom.active || !classroom.pointer) return;
            const pointer = document.getElementById('classroom-pointer');
            if (pointer) { pointer.style.left = `${event.clientX}px`; pointer.style.top = `${event.clientY}px`; }
        });
        if (dom.readerContent) {
            dom.readerContent.addEventListener('click', event => {
                const option = event.target.closest('.quiz-option');
                if (option) {
                    option.parentElement.querySelectorAll('.quiz-option').forEach(button => button.classList.remove('selected'));
                    option.classList.add('selected');
                    return;
                }
                const reveal = event.target.closest('.quiz-reveal-btn');
                if (reveal) {
                    const answer = reveal.parentElement.querySelector('.quiz-answer');
                    const visible = !answer.hidden;
                    answer.hidden = visible;
                    reveal.textContent = visible ? 'Reveal answer' : 'Hide answer';
                }
            });
        }
        document.addEventListener('fullscreenchange', () => {
            if (classroom.active && !document.fullscreenElement) classroom.requestedFullscreen = false;
        });
        // Preserve real HTML tables when pasted from an AI/chat/browser into the notes editor.
        if (dom.textInput) {
            dom.textInput.addEventListener('paste', event => {
                const tableBlock = tableHtmlToBlock(event.clipboardData.getData('text/html'));
                const imageFile = imageFileFromTransfer(event.clipboardData);
                const imageUrl = imageUrlFromTransfer(event.clipboardData);
                if (imageFile) {
                    event.preventDefault();
                    fileToDataUrl(imageFile).then(url => insertImageInEditor(makeImageMarker(url))).catch(() => showToast('Could not read that image'));
                } else if (imageUrl) {
                    event.preventDefault();
                    insertImageInEditor(makeImageMarker(imageUrl));
                } else if (tableBlock) {
                    event.preventDefault();
                    insertTextAtCursor(dom.textInput, tableBlock);
                    showToast('Table layout preserved');
                }
            });
            dom.textInput.addEventListener('dragover', event => {
                if (imageFileFromTransfer(event.dataTransfer) || imageUrlFromTransfer(event.dataTransfer)) event.preventDefault();
            });
            dom.textInput.addEventListener('drop', event => {
                const file = imageFileFromTransfer(event.dataTransfer);
                const url = imageUrlFromTransfer(event.dataTransfer);
                if (!file && !url) return;
                event.preventDefault();
                if (file) fileToDataUrl(file).then(dataUrl => insertImageInEditor(makeImageMarker(dataUrl))).catch(() => showToast('Could not read that image'));
                else insertImageInEditor(makeImageMarker(url));
            });
        }

        bind('editor-image-input', el => {
            el.onchange = () => {
                const file = el.files && el.files[0];
                if (file) fileToDataUrl(file).then(url => insertImageInEditor(makeImageMarker(url))).catch(() => showToast('Could not read that image'));
                el.value = '';
            };
        });

        if (dom.scrollContainer) {
            dom.scrollContainer.addEventListener('paste', async event => {
                const file = imageFileFromTransfer(event.clipboardData);
                const url = imageUrlFromTransfer(event.clipboardData);
                if (!file && !url) return;
                event.preventDefault();
                if (!dom.textInput) return;
                const marker = makeImageMarker(file ? await fileToDataUrl(file) : url);
                dom.textInput.value = `${dom.textInput.value.trimEnd()}\n${marker}`;
                selectedImageMarker = marker;
                saveDocument(true);
                updateReaderContent();
                showToast('Image added — drag it to position it');
            });
            dom.scrollContainer.addEventListener('dragover', event => {
                if (imageUrlFromTransfer(event.dataTransfer) || imageFileFromTransfer(event.dataTransfer) || event.dataTransfer.types.includes('application/x-studyflow-image')) {
                    event.preventDefault();
                    dom.scrollContainer.classList.add('image-drag-over');
                    event.dataTransfer.dropEffect = event.dataTransfer.types.includes('application/x-studyflow-image') ? 'move' : 'copy';
                    const bounds = dom.scrollContainer.getBoundingClientRect();
                    if (event.clientY < bounds.top + 85) dom.scrollContainer.scrollTop -= 18;
                    if (event.clientY > bounds.bottom - 85) dom.scrollContainer.scrollTop += 18;
                    dom.readerContent.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
                    const pointElement = document.elementFromPoint(event.clientX, event.clientY);
                    const target = pointElement ? pointElement.closest('.reader-image, [data-raw]') : null;
                    if (target) target.classList.add('drop-target');
                }
            });
            dom.scrollContainer.addEventListener('dragleave', event => {
                if (!dom.scrollContainer.contains(event.relatedTarget)) dom.scrollContainer.classList.remove('image-drag-over');
            });
            dom.scrollContainer.addEventListener('drop', async event => {
                const movedMarker = event.dataTransfer.getData('application/x-studyflow-image');
                const url = imageUrlFromTransfer(event.dataTransfer);
                const imageFile = imageFileFromTransfer(event.dataTransfer);
                if (!movedMarker && !url && !imageFile) return;
                event.preventDefault();
                dom.scrollContainer.classList.remove('image-drag-over');
                dom.readerContent.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
                if (!dom.textInput) return;

                if (movedMarker) {
                    dom.textInput.value = dom.textInput.value.replace(movedMarker, '').replace(/\n{3,}/g, '\n\n');
                    placeImageMarker(movedMarker, event);
                    showToast('Image moved');
                } else {
                    const marker = makeImageMarker(imageFile ? await fileToDataUrl(imageFile) : url);
                    placeImageMarker(marker, event);
                    selectedImageMarker = marker;
                    showToast('Image placed — click it for resize and shape controls');
                }
                saveDocument(true);
                updateReaderContent();
            });
        }

        bind('add-image-url-btn', el => {
            el.onclick = () => {
                const url = prompt('Paste a direct image URL (https://…):');
                if (!url || !/^(https?:|data:image\/)/i.test(url.trim())) return;
                const marker = makeImageMarker(url.trim());
                if (dom.textInput) {
                    dom.textInput.value = `${dom.textInput.value.trimEnd()}\n${marker}`;
                    selectedImageMarker = marker;
                    saveDocument(true);
                    updateReaderContent();
                    showToast('Image added');
                }
            };
        });
        bind('image-width', el => {
            el.oninput = () => {
                const label = document.getElementById('image-width-val');
                if (label) label.textContent = `${el.value}px`;
            };
            el.onchange = () => replaceSelectedImage(Number(el.value));
        });
        bind('image-shape', el => { el.onchange = () => replaceSelectedImage(null, el.value); });

        // STEP 7: Track Scroll Position
        if (dom.scrollContainer) {
            dom.scrollContainer.addEventListener('scroll', () => {
                if (state.currentDocId && dom.screens.reading.classList.contains('active')) {
                    if (setDocProgress) setDocProgress(state.currentDocId, dom.scrollContainer.scrollTop);
                }
            }, { passive: true });
        }

        bind('library-search', el => {
            if(SF.search && SF.search.debounce) {
                el.oninput = SF.search.debounce((e) => {
                    const query = e.target.value.trim();
                    if (!query) { loadLibrary(); return; }
                    const results = SF.search.query(query);
                    renderSearchResults(results);
                }, 300);
            }
        });

        bind('connect-fs-btn', el => { el.onclick = () => { if (SF.sync && typeof SF.sync.connectFileSystem === 'function') SF.sync.connectFileSystem(loadLibrary); }; });
        bind('backup-library-btn', el => {
            el.onclick = () => downloadLibraryBackup().catch(error => {
                console.error('Backup failed:', error);
                showToast('Could not create backup');
            });
        });
        bind('restore-library-input', el => {
            el.onchange = () => {
                const file = el.files && el.files[0];
                if (file) restoreLibraryBackup(file);
                el.value = '';
            };
        });
        
        bind('new-folder-btn', el => {
            el.onclick = async () => {
                const name = prompt('Folder Name:');
                if (name) { await addItem({ name, type: 'folder', parentId: state.currentFolderId }); loadLibrary(); }
            };
        });
        
        bind('new-doc-btn', el => { 
            el.onclick = () => { 
                state.currentDocId = null; 
                if(dom.docTitleInput) dom.docTitleInput.value = ''; 
                if(dom.textInput) dom.textInput.value = ''; 
                state.whiteboardData = null;
                state.navStack = ['library'];
                switchScreen('editor'); 
            }; 
        });
        
        if (dom.homeBtn) dom.homeBtn.onclick = () => { state.currentFolderId = 'root'; state.folderPath = []; loadLibrary(); switchScreen('library'); };
        if (dom.homeBgUpload) dom.homeBgUpload.onchange = handleBgUpload;
        
        bind('save-doc-btn', el => { el.onclick = () => saveDocument(false); });
        bind('file-input', el => {
            el.onchange = () => {
                const file = el.files && el.files[0];
                if (!file || !dom.textInput) return;
                file.text().then(content => {
                    dom.textInput.value = content;
                    if (dom.docTitleInput && !dom.docTitleInput.value) dom.docTitleInput.value = file.name.replace(/\.[^.]+$/, '');
                    showToast('Text imported');
                }).catch(() => showToast('Could not read that file'));
                el.value = '';
            };
        });
        bind('download-doc-btn', el => {
            el.onclick = () => {
                if(!dom.textInput) return;
                const blob = new Blob([dom.textInput.value], { type: 'text/plain' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${dom.docTitleInput ? dom.docTitleInput.value || 'Untitled' : 'Untitled'}.txt`;
                a.click();
                showToast('File Exported');
            };
        });
        
        bind('back-to-library', el => { el.onclick = () => goBack(); });
        
        let isInlineEditing = false;
        bind('inline-edit-btn', el => { 
            el.onclick = () => {
                const readerContent = document.getElementById('reader-content');
                const inlineEditor = document.getElementById('inline-editor');
                const saveBtn = document.getElementById('read-save-btn');
                
                if (!readerContent || !inlineEditor || !dom.textInput) return;

                if (!isInlineEditing) {
                    inlineEditor.value = dom.textInput.value;
                    readerContent.style.display = 'none';
                    inlineEditor.style.display = 'block';
                    el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'; 
                    el.title = "Cancel Editing";
                    saveBtn.style.color = "#4ade80"; 
                    isInlineEditing = true;
                } else {
                    inlineEditor.style.display = 'none';
                    readerContent.style.display = 'block';
                    el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'; 
                    el.title = "Edit Inline";
                    saveBtn.style.color = "";
                    isInlineEditing = false;
                }
            }; 
        });

        bind('read-save-btn', el => { 
            el.onclick = () => {
                if (isInlineEditing) {
                    const inlineEditor = document.getElementById('inline-editor');
                    const editBtn = document.getElementById('inline-edit-btn');
                    if (inlineEditor && dom.textInput) {
                        dom.textInput.value = inlineEditor.value;
                        inlineEditor.style.display = 'none';
                        document.getElementById('reader-content').style.display = 'block';
                        
                        editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
                        el.style.color = "";
                        isInlineEditing = false;
                        
                        saveDocument(false);
                        updateReaderContent();
                    }
                } else {
                    saveDocument(false);
                }
            }; 
        });

        bind('read-download-btn', el => {
            el.onclick = () => {
                if(!dom.textInput) return;
                const blob = new Blob([dom.textInput.value], { type: 'text/plain' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${dom.docTitleInput ? dom.docTitleInput.value || 'Untitled' : 'Untitled'}.txt`;
                a.click();
                showToast('File Exported');
            };
        });

        bind('read-back-editor-btn', el => { el.onclick = () => switchScreen('editor'); });
        bind('read-go-library-btn', el => { el.onclick = () => { state.navStack = ['library']; switchScreen('library'); }; });
        bind('classroom-mode-btn', el => { el.onclick = () => setClassroomMode(!classroom.active); });
        bind('classroom-prev-btn', el => { el.onclick = () => goToClassroomSection(-1); });
        bind('classroom-next-btn', el => { el.onclick = () => goToClassroomSection(1); });
        bind('classroom-pointer-btn', el => { el.onclick = () => setClassroomPointer(!classroom.pointer); });
        bind('classroom-exit-btn', el => { el.onclick = () => setClassroomMode(false); });

        bind('ai-summarize-doc', el => {
            el.onclick = async () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                const newText = await askGemini("Summarize this entire document into key bullet points.", dom.textInput.value);
                if (newText) {
                    dom.textInput.value = dom.textInput.value + "\n\n[H] AI Summary\n" + newText;
                    saveDocument(true);
                    updateReaderContent();
                    showToast("Summary appended to document!");
                }
            };
        });

        bind('ai-fix-doc', el => {
            el.onclick = async () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                const newText = await askGemini("Fix all formatting, spelling, and grammar errors in this text. Do not summarize, just fix it.", dom.textInput.value);
                if (newText) {
                    dom.textInput.value = newText;
                    saveDocument(true);
                    updateReaderContent();
                    showToast("Document fixed!");
                }
            };
        });

        bind('ai-generate-q', el => {
            el.onclick = async () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                const newText = await askGemini("Generate 5 practice questions based on this text.", dom.textInput.value);
                if (newText) {
                    dom.textInput.value = dom.textInput.value + "\n\n[H] Practice Questions\n" + newText;
                    saveDocument(true);
                    updateReaderContent();
                    showToast("Questions appended to document!");
                }
            };
        });

        bind('exit-btn', el => { el.onclick = () => goBack(); });

        // STEP 7: Restore Scroll Position when clicking "Start Reading"
        bind('start-reading-btn', el => {
            el.onclick = () => {
                if (dom.textInput && dom.textInput.value.trim()) {
                    saveDocument(true);
                    updateReaderContent();
                    switchScreen('reading');
                    
                    if (dom.scrollContainer && getDocProgress) {
                        const savedPos = getDocProgress(state.currentDocId);
                        dom.scrollContainer.scrollTop = savedPos || 0;
                    }
                }
            };
        });

        // STEP 7: Wire up the "Save Progress" bookmark button
        bind('save-bookmark-btn', el => {
            el.onclick = () => {
                if (state.currentDocId && dom.scrollContainer && setDocProgress) {
                    setDocProgress(state.currentDocId, dom.scrollContainer.scrollTop);
                    showToast('Reading Progress Saved!');
                }
            };
        });

        document.querySelectorAll('.tab-btn').forEach(btn => btn.onclick = () => {
            document.querySelectorAll('.tab-btn, .tab-pane').forEach(el => el.classList.remove('active'));
            btn.classList.add('active');
            const pane = document.getElementById(`tab-${btn.dataset.tab}`);
            if (pane) pane.classList.add('active');
        });

        window.onkeydown = (e) => {
            if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
            if (classroom.active) {
                if (e.key === 'ArrowLeft') { e.preventDefault(); goToClassroomSection(-1); return; }
                if (e.key === 'ArrowRight') { e.preventDefault(); goToClassroomSection(1); return; }
                if (e.key.toLowerCase() === 'l') { e.preventDefault(); setClassroomPointer(!classroom.pointer); return; }
                if (e.key === 'Escape') { e.preventDefault(); setClassroomMode(false); return; }
            }
            if (e.key.toLowerCase() === 'p' && dom.screens.reading.classList.contains('active')) { e.preventDefault(); setClassroomMode(!classroom.active); return; }
            if (e.key === ' ') {
                e.preventDefault();
                if (SF.scroll && SF.scroll.startScroll) state.isScrolling ? SF.scroll.pauseScroll() : SF.scroll.startScroll();
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                state.scrollSpeed = Math.min(100, state.scrollSpeed + 1);
                if (SF.scroll && typeof SF.scroll.updateSpeedUI === 'function') SF.scroll.updateSpeedUI();
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                state.scrollSpeed = Math.max(1, state.scrollSpeed - 1);
                if (SF.scroll && typeof SF.scroll.updateSpeedUI === 'function') SF.scroll.updateSpeedUI();
            }
            if (e.key === 'Escape' && state.isFocusMode) { state.isFocusMode = false; dom.body.classList.remove('focus-mode'); }
            if (e.key === 'f' || e.key === 'F') { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{}); else document.exitFullscreen(); }
        };

        bind('fullscreen-btn', el => { el.onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{}); else document.exitFullscreen(); }; });
        bind('nav-fullscreen-btn', el => { el.onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{}); else document.exitFullscreen(); }; });
        
        bind('toggle-focus-btn', el => { el.onclick = () => { state.isFocusMode = !state.isFocusMode; dom.body.classList.toggle('focus-mode', state.isFocusMode); }; });
        bind('print-btn', el => { el.onclick = () => window.print(); });
        
        if (dom.scrollContainer) {
            dom.scrollContainer.onmouseup = () => {
                const sel = window.getSelection();
                const text = sel.toString().trim();
                if (text) {
                    const rect = sel.getRangeAt(0).getBoundingClientRect();
                    showSelectionMenu(rect, text);
                } else {
                    setTimeout(() => {
                        if (!state.selectionMenu || !state.selectionMenu.matches(':hover')) {
                            hideSelectionMenu();
                        }
                    }, 100);
                }
            };
        }
    }

    SF.ui = {
        switchScreen, goBack, loadLibrary, renderItem, deleteItem, updateBreadcrumb,
        handleBgUpload, applyBackground, updateReaderContent, generateOutline,
        openDocument, saveDocument, showSelectionMenu, hideSelectionMenu, renderHighlights,
        initUIEvents
    };

})(window.SF = window.SF || {});
