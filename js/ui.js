(function (SF) {
    'use strict';
    const { dom, state, showToast, updateTime } = SF.utils;
    const {
        getItemsByParent, addItem, deleteItemById, getDocumentById, putDocument,
        getAllItems, replaceAllItems, getHighlights, setHighlights,
        saveSessionState, toggleFavorite, recordLastAccessed, updateDocMetadata,
        getBrandingProfile, setBrandingProfile, seedDemoLessons, getDocProgress, setDocProgress
    } = SF.storage;

    let librarySelectionMode = false;
    const selectedLibraryFileIds = new Set();
    let currentLibraryFilter = 'all'; // 'all' | 'favorites' | 'recent' | 'class' | 'subject'
    let selectedClassFilter = '';
    let selectedSubjectFilter = '';
    let currentSortOrder = 'recent'; // 'recent' | 'name' | 'class' | 'created'

    let editingMetaDocId = null;
    let selectedImageMarker = null;
    let isInlineEditing = false;

    const classroom = {
        active: false,
        sections: [],
        sectionIndex: 0,
        pointer: false,
        requestedFullscreen: false
    };

    const whiteboard = {
        canvas: null,
        context: null,
        drawing: false,
        lastX: 0,
        lastY: 0,
        eraser: false
    };

    const LEARNING_LEVELS = {
        class4: { label: 'Class 4', removeSubordinateClauses: true, maxWordsPerSentence: 10 },
        class5: { label: 'Class 5', removeSubordinateClauses: true, maxWordsPerSentence: 14 },
        class6: { label: 'Class 6', removeSubordinateClauses: false, maxWordsPerSentence: 18 },
        class7: { label: 'Class 7', removeSubordinateClauses: false, maxWordsPerSentence: 24 },
        class89: { label: 'Class 8–9', removeSubordinateClauses: false, maxWordsPerSentence: 32 }
    };

    // =========================================================================
    // HISTORY / UNDO & REDO ENGINE
    // =========================================================================
    const historyState = {
        undoStack: [],
        redoStack: [],
        maxDepth: 50,
        currentDocId: null,
        debounceTimer: null
    };

    function initDocHistory(docId, initialText) {
        historyState.undoStack = [{ text: initialText || '', time: Date.now() }];
        historyState.redoStack = [];
        historyState.currentDocId = docId || 'active';
    }

    function recordHistory(newText, immediate = false) {
        if (!dom.textInput) return;
        const text = newText !== undefined ? newText : dom.textInput.value;
        const currentTop = historyState.undoStack[historyState.undoStack.length - 1];
        if (currentTop && currentTop.text === text) return;

        if (immediate) {
            clearTimeout(historyState.debounceTimer);
            historyState.undoStack.push({ text, time: Date.now() });
            if (historyState.undoStack.length > historyState.maxDepth) historyState.undoStack.shift();
            historyState.redoStack = [];
        } else {
            clearTimeout(historyState.debounceTimer);
            historyState.debounceTimer = setTimeout(() => {
                const latestTop = historyState.undoStack[historyState.undoStack.length - 1];
                if (!latestTop || latestTop.text !== text) {
                    historyState.undoStack.push({ text, time: Date.now() });
                    if (historyState.undoStack.length > historyState.maxDepth) historyState.undoStack.shift();
                    historyState.redoStack = [];
                }
            }, 350);
        }
    }

    function undo() {
        if (!dom.textInput || historyState.undoStack.length <= 1) {
            showToast('Nothing to undo');
            return;
        }
        clearTimeout(historyState.debounceTimer);
        const current = historyState.undoStack.pop();
        historyState.redoStack.push(current);
        const previous = historyState.undoStack[historyState.undoStack.length - 1];
        if (previous) {
            dom.textInput.value = previous.text;
            renderVisualEditorContent(previous.text);
            saveDocument(true);
            updateReaderContent();
            showToast('↩ Undo');
        }
    }

    function redo() {
        if (!dom.textInput || historyState.redoStack.length === 0) {
            showToast('Nothing to redo');
            return;
        }
        clearTimeout(historyState.debounceTimer);
        const next = historyState.redoStack.pop();
        historyState.undoStack.push(next);
        dom.textInput.value = next.text;
        renderVisualEditorContent(next.text);
        saveDocument(true);
        updateReaderContent();
        showToast('↪ Redo');
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function formatDate(isoStr) {
        if (!isoStr) return '';
        try {
            const date = new Date(isoStr);
            if (isNaN(date.getTime())) return '';
            return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        } catch (e) {
            return '';
        }
    }

    // --- Learning level copy simplification helpers ---
    function protectLessonBlocks(content) {
        const protectedBlocks = [];
        const masked = content
            .replace(/\[\[TABLE\]\][\s\S]*?\[\[\/TABLE\]\]/g, block => { protectedBlocks.push(block); return `__PROTECTED_BLOCK_${protectedBlocks.length - 1}__`; })
            .replace(/\[\[QUIZ\]\][\s\S]*?\[\[\/QUIZ\]\]/g, block => { protectedBlocks.push(block); return `__PROTECTED_BLOCK_${protectedBlocks.length - 1}__`; })
            .replace(/\[\[IMAGE\|[^\]]+\]\]/g, block => { protectedBlocks.push(block); return `__PROTECTED_BLOCK_${protectedBlocks.length - 1}__`; })
            .replace(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\\\(.*?\\\)|(?<!\\)\$.*?(?<!\\)\$)/g, block => { protectedBlocks.push(block); return `__PROTECTED_BLOCK_${protectedBlocks.length - 1}__`; });
        return { masked, protectedBlocks };
    }

    function simplifyLine(line, config) {
        let simplified = line;
        if (config.removeSubordinateClauses) {
            simplified = simplified.replace(/,\s*(which|who|whom|whose|where|when|although|because)\b[^,.!?]+/gi, '');
        }
        return simplified;
    }

    function makeLevelCopy(content, level) {
        const config = LEARNING_LEVELS[level];
        if (!config) return content;
        const { masked, protectedBlocks } = protectLessonBlocks(content);
        const lines = masked.split('\n').map(line => {
            if (/^(\[H\]|\[Q\]|#|- |\d+\.)/.test(line) || line.includes('__PROTECTED_BLOCK_')) return line;
            return simplifyLine(line, config);
        });
        let result = lines.join('\n');
        protectedBlocks.forEach((block, index) => { result = result.replace(`__PROTECTED_BLOCK_${index}__`, block); });
        return result;
    }

    function tableHtmlToBlock(html) {
        if (!html || !html.includes('<table')) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const rows = Array.from(doc.querySelectorAll('tr')).map(tr => Array.from(tr.querySelectorAll('th, td')).map(cell => cell.textContent.replace(/[\t\r\n]+/g, ' ').trim()).join('\t'));
        return rows.length ? `[[TABLE]]\n${rows.join('\n')}\n[[/TABLE]]` : null;
    }

    function imageUrlFromTransfer(dataTransfer) {
        if (!dataTransfer) return null;
        const uri = dataTransfer.getData('text/uri-list');
        if (uri && /^https?:\/\//i.test(uri.trim())) return uri.trim();
        const html = dataTransfer.getData('text/html');
        if (html) {
            const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
            if (match && /^https?:\/\//i.test(match[1])) return match[1];
        }
        const text = dataTransfer.getData('text/plain').trim();
        return /^(https?:|data:image\/)/i.test(text) ? text : null;
    }

    function imageFileFromTransfer(dataTransfer) {
        if (!dataTransfer) return null;
        if (dataTransfer.files && dataTransfer.files.length) {
            const file = Array.from(dataTransfer.files).find(f => f.type && f.type.startsWith('image/'));
            if (file) return file;
        }
        if (dataTransfer.items && dataTransfer.items.length) {
            for (let i = 0; i < dataTransfer.items.length; i++) {
                const item = dataTransfer.items[i];
                if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
                    const f = item.getAsFile();
                    if (f) return f;
                }
            }
        }
        return null;
    }

    function fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function downscaleImage(file, maxDimension = 256, quality = 0.85) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let width = img.width;
                    let height = img.height;
                    if (width > maxDimension || height > maxDimension) {
                        if (width > height) {
                            height = Math.round((height * maxDimension) / width);
                            width = maxDimension;
                        } else {
                            width = Math.round((width * maxDimension) / height);
                            height = maxDimension;
                        }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    try {
                        const dataUrl = canvas.toDataURL('image/webp', quality);
                        resolve(dataUrl);
                    } catch (_) {
                        const dataUrl = canvas.toDataURL('image/png');
                        resolve(dataUrl);
                    }
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    async function processImageFile(file, maxDim = 900) {
        if (!file) return '';
        try {
            return await downscaleImage(file, maxDim, 0.85);
        } catch (e) {
            return await fileToDataUrl(file);
        }
    }

    function updateBrandLogoPreviewUI(url) {
        const preview = document.getElementById('brand-logo-preview');
        const placeholder = document.getElementById('brand-logo-placeholder');
        if (!preview || !placeholder) return;
        if (url && url.trim()) {
            preview.src = url.trim();
            preview.style.display = 'block';
            placeholder.style.display = 'none';
        } else {
            preview.src = '';
            preview.style.display = 'none';
            placeholder.style.display = 'block';
        }
    }

    // =========================================================================
    // UNIFIED VISUAL NOTE EDITOR (Interactive Document Canvas)
    // =========================================================================

    function makeImageMarker(url, width = 420, shape = 'rounded') {
        return `[[IMAGE|${url}|${width}|${shape}]]`;
    }

    function initVisualEditor() {
        const editor = document.getElementById('visual-editor-container');
        if (!editor || !dom.textInput) return;

        editor.setAttribute('contenteditable', 'true');
        editor.setAttribute('spellcheck', 'true');
        editor.dataset.placeholder = 'Paste lesson notes, exam questions, or markdown text here...';

        editor.addEventListener('input', () => {
            syncToCanonicalText();
        });

        editor.addEventListener('paste', async (event) => {
            const tableBlock = tableHtmlToBlock(event.clipboardData.getData('text/html'));
            const imageFile = imageFileFromTransfer(event.clipboardData);
            const imageUrl = imageUrlFromTransfer(event.clipboardData);

            if (imageFile) {
                event.preventDefault();
                try {
                    const url = await processImageFile(imageFile);
                    insertImageAtCursor(url);
                } catch (_) {
                    showToast('Could not read image');
                }
            } else if (imageUrl) {
                event.preventDefault();
                insertImageAtCursor(imageUrl);
            } else if (tableBlock) {
                event.preventDefault();
                insertTextAtCursor(null, tableBlock);
                showToast('Table layout preserved');
            }
        });

        editor.addEventListener('dragover', (event) => {
            if (imageFileFromTransfer(event.dataTransfer) || imageUrlFromTransfer(event.dataTransfer)) {
                event.preventDefault();
            }
        });

        editor.addEventListener('drop', async (event) => {
            const file = imageFileFromTransfer(event.dataTransfer);
            const url = imageUrlFromTransfer(event.dataTransfer);
            if (!file && !url) return;
            event.preventDefault();
            try {
                const imgUrl = file ? await processImageFile(file) : url;
                insertImageAtCursor(imgUrl);
            } catch (_) {
                showToast('Could not read dropped image');
            }
        });

        renderVisualEditorContent(dom.textInput.value || '');
    }

    function renderVisualEditorContent(content) {
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || typeof document.createElement !== 'function') return;
        const editor = document.getElementById('visual-editor-container');
        if (!editor || typeof editor.appendChild !== 'function') return;

        const rawMarkdown = content !== undefined ? content : (dom.textInput ? dom.textInput.value : '');
        editor.innerHTML = '';

        const GLOBAL_IMAGE_MARKER_REGEX = /(\[\[IMAGE\|[^|]+\|\d+\|(?:rounded|square|circle|hexagon|star|transparent|emoji)\]\])/g;
        const parts = (rawMarkdown || '').split(GLOBAL_IMAGE_MARKER_REGEX);

        parts.forEach(part => {
            if (!part && part !== '') return;
            const match = part.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
            if (match) {
                const card = createImageCardElement(match[1], match[2], match[3]);
                editor.appendChild(card);
            } else {
                const lines = part.split('\n');
                lines.forEach((line) => {
                    const div = document.createElement('div');
                    div.className = 'editor-line';
                    if (line === '') {
                        div.innerHTML = '<br>';
                    } else {
                        div.textContent = line;
                    }
                    editor.appendChild(div);
                });
            }
        });

        if (!editor.children.length) {
            const div = document.createElement('div');
            div.className = 'editor-line';
            div.innerHTML = '<br>';
            editor.appendChild(div);
        }
    }

    function createImageCardElement(url, width = 420, shape = 'rounded') {
        const card = document.createElement('figure');
        card.className = `editor-image-card ${shape}`;
        card.setAttribute('contenteditable', 'false');
        card.dataset.imageUrl = url;
        card.dataset.imageWidth = width;
        card.dataset.imageShape = shape;

        const previewWrap = document.createElement('div');
        previewWrap.className = 'editor-image-preview-wrap';
        const img = document.createElement('img');
        img.src = url;
        img.style.width = `${Math.min(1000, Math.max(120, Number(width)))}px`;
        img.alt = 'Note image';
        previewWrap.appendChild(img);
        card.appendChild(previewWrap);

        const controls = document.createElement('div');
        controls.className = 'editor-image-controls';

        const badge = document.createElement('span');
        badge.className = 'editor-image-badge';
        badge.textContent = `🖼️ ${width}px • ${shape}`;
        controls.appendChild(badge);

        const btnSmaller = document.createElement('button');
        btnSmaller.type = 'button';
        btnSmaller.className = 'editor-img-btn';
        btnSmaller.textContent = '−';
        btnSmaller.title = 'Make smaller (−40px)';
        btnSmaller.onclick = (e) => {
            e.stopPropagation();
            let currentW = Number(card.dataset.imageWidth) || 420;
            let newW = Math.max(120, currentW - 40);
            card.dataset.imageWidth = newW;
            img.style.width = `${newW}px`;
            badge.textContent = `🖼️ ${newW}px • ${card.dataset.imageShape}`;
            syncToCanonicalText();
        };
        controls.appendChild(btnSmaller);

        const btnLarger = document.createElement('button');
        btnLarger.type = 'button';
        btnLarger.className = 'editor-img-btn';
        btnLarger.textContent = '+';
        btnLarger.title = 'Make larger (+40px)';
        btnLarger.onclick = (e) => {
            e.stopPropagation();
            let currentW = Number(card.dataset.imageWidth) || 420;
            let newW = Math.min(1000, currentW + 40);
            card.dataset.imageWidth = newW;
            img.style.width = `${newW}px`;
            badge.textContent = `🖼️ ${newW}px • ${card.dataset.imageShape}`;
            syncToCanonicalText();
        };
        controls.appendChild(btnLarger);

        const SHAPES = ['rounded', 'square', 'circle', 'hexagon', 'star', 'transparent', 'emoji'];
        const btnShape = document.createElement('button');
        btnShape.type = 'button';
        btnShape.className = 'editor-img-btn';
        btnShape.textContent = '◯ Shape';
        btnShape.title = 'Cycle image shape';
        btnShape.onclick = (e) => {
            e.stopPropagation();
            const currShape = card.dataset.imageShape || 'rounded';
            const nextIdx = (SHAPES.indexOf(currShape) + 1) % SHAPES.length;
            const nextShape = SHAPES[nextIdx];
            SHAPES.forEach(s => card.classList.remove(s));
            card.classList.add(nextShape);
            card.dataset.imageShape = nextShape;
            badge.textContent = `🖼️ ${card.dataset.imageWidth}px • ${nextShape}`;
            syncToCanonicalText();
        };
        controls.appendChild(btnShape);

        const btnDelete = document.createElement('button');
        btnDelete.type = 'button';
        btnDelete.className = 'editor-img-btn del';
        btnDelete.textContent = '✕';
        btnDelete.title = 'Remove image from note';
        btnDelete.onclick = (e) => {
            e.stopPropagation();
            card.remove();
            syncToCanonicalText();
            saveDocument(true);
            showToast('Image removed');
        };
        controls.appendChild(btnDelete);

        card.appendChild(controls);
        return card;
    }

    function syncToCanonicalText() {
        const editor = document.getElementById('visual-editor-container');
        if (!editor || !dom.textInput) return;

        const NodeObj = typeof Node !== 'undefined' ? Node : { TEXT_NODE: 3, ELEMENT_NODE: 1 };

        const extractNodeText = (node) => {
            if (!node) return '';
            if (node.nodeType === NodeObj.TEXT_NODE) {
                return node.textContent;
            }
            if (node.nodeType === NodeObj.ELEMENT_NODE) {
                if (node.classList && node.classList.contains('editor-image-card')) {
                    const url = (node.dataset && node.dataset.imageUrl) || '';
                    const width = (node.dataset && node.dataset.imageWidth) || '420';
                    const shape = (node.dataset && node.dataset.imageShape) || 'rounded';
                    return `\n[[IMAGE|${url}|${width}|${shape}]]\n`;
                }
                if (node.tagName === 'BR') return '\n';
                let childText = '';
                if (node.childNodes) {
                    for (let child of node.childNodes) {
                        childText += extractNodeText(child);
                    }
                }
                if (node.tagName === 'DIV' || node.tagName === 'P' || /^H[1-6]$/.test(node.tagName)) {
                    return childText + '\n';
                }
                return childText;
            }
            return '';
        };

        let fullText = '';
        if (editor.childNodes && editor.childNodes.length) {
            for (let node of editor.childNodes) {
                fullText += extractNodeText(node);
            }
            const canonical = fullText.replace(/\n{3,}/g, '\n\n').trim();
            dom.textInput.value = canonical;
            recordHistory(canonical, false);
        }
    }

    function insertImageAtCursor(imageUrl, width = 420, shape = 'rounded') {
        const editor = document.getElementById('visual-editor-container');
        if (!editor) return;

        editor.focus();
        const sel = window.getSelection();
        let range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

        if (!range || !editor.contains(range.commonAncestorContainer)) {
            range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
        }

        const card = createImageCardElement(imageUrl, width, shape);
        range.insertNode(card);

        const nextLine = document.createElement('div');
        nextLine.className = 'editor-line';
        nextLine.innerHTML = '<br>';
        card.insertAdjacentElement('afterend', nextLine);

        const newRange = document.createRange();
        newRange.setStart(nextLine, 0);
        newRange.collapse(true);
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(newRange);
        }

        syncToCanonicalText();
        saveDocument(true);
        showToast('Image inserted into note');
    }

    function insertTextAtCursor(textarea, text) {
        const editor = document.getElementById('visual-editor-container');
        if (!editor) {
            if (textarea) {
                const start = textarea.selectionStart || 0;
                const end = textarea.selectionEnd || 0;
                textarea.value = textarea.value.substring(0, start) + text + textarea.value.substring(end);
                textarea.selectionStart = textarea.selectionEnd = start + text.length;
            }
            return;
        }

        editor.focus();
        const sel = window.getSelection();
        let range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

        if (!range || !editor.contains(range.commonAncestorContainer)) {
            range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
        }

        const textNode = document.createTextNode(text);
        range.deleteContents();
        range.insertNode(textNode);

        const newRange = document.createRange();
        newRange.setStartAfter(textNode);
        newRange.collapse(true);
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(newRange);
        }

        syncToCanonicalText();
    }

    function replaceSelectedImage(width, shape) {
        if (!selectedImageMarker || !dom.textInput) return;
        const match = selectedImageMarker.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
        if (!match) return;
        const [, url, oldWidth, oldShape] = match;
        const nextWidth = width !== null && width !== undefined ? width : oldWidth;
        const nextShape = shape !== null && shape !== undefined ? shape : oldShape;
        const updated = makeImageMarker(url, nextWidth, nextShape);
        recordHistory(dom.textInput.value, true);
        dom.textInput.value = dom.textInput.value.replace(selectedImageMarker, updated);
        selectedImageMarker = updated;
        recordHistory(dom.textInput.value, true);
        renderVisualEditorContent(dom.textInput.value);
        saveDocument(true);
        updateReaderContent();

        const widthInput = document.getElementById('image-width');
        const shapeSelect = document.getElementById('image-shape');
        const widthLabel = document.getElementById('image-width-val');
        if (widthInput) widthInput.value = nextWidth;
        if (widthLabel) widthLabel.textContent = `${nextWidth}px`;
        if (shapeSelect) shapeSelect.value = nextShape;
    }

    function insertImageInEditor(marker) {
        const match = marker.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
        if (match) {
            insertImageAtCursor(match[1], Number(match[2]), match[3]);
        } else {
            insertTextAtCursor(null, `\n${marker}\n`);
            syncToCanonicalText();
            saveDocument(true);
        }
    }

    function insertEditorFormatting(prefix, wrap = '') {
        const editor = document.getElementById('visual-editor-container');
        if (!editor) return;

        editor.focus();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;

        const selectedText = sel.toString();
        const replacement = wrap ? `${wrap}${selectedText || 'text'}${wrap}` : `${prefix}${selectedText || 'text'}`;

        insertTextAtCursor(null, replacement);
    }

    function placeImageMarker(marker, event) {
        if (!dom.textInput) return;
        recordHistory(dom.textInput.value, true);

        // Collect all positioned elements in DOM order from the reader
        const allEls = Array.from(document.querySelectorAll(
            '#reader-body-content [data-raw], #reader-body-content [data-image-marker]'
        ));

        let targetElement = null;
        let insertBefore = false;

        if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
            // Walk each rendered element to find which one is closest to the drop point
            let bestEl = null;
            let bestDist = Infinity;
            for (const el of allEls) {
                const r = el.getBoundingClientRect();
                // Skip elements not visible
                if (r.height === 0) continue;
                const midY = r.top + r.height / 2;
                const dist = Math.abs(event.clientY - midY);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestEl = el;
                }
            }
            if (bestEl) {
                targetElement = bestEl;
                const r = bestEl.getBoundingClientRect();
                insertBefore = event.clientY < r.top + r.height / 2;
            }
        }

        const lines = dom.textInput.value.split('\n');

        if (!targetElement) {
            // No target found — append to end
            dom.textInput.value = `${dom.textInput.value.trimEnd()}\n\n${marker}\n`;
            recordHistory(dom.textInput.value, true);
            return;
        }

        // data-raw holds the EXACT original source line (HTML-attribute-escaped)
        // Unescape it to match against the raw source lines
        const dataRaw = targetElement.dataset.raw || '';
        const dataImageMarker = targetElement.dataset.imageMarker || '';

        // Unescape HTML entities in data-raw to match raw source
        const unescapeAttr = (s) => s
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>');

        const rawKey = unescapeAttr(dataRaw) || dataImageMarker;

        let targetIndex = -1;
        if (rawKey) {
            // Exact match first
            targetIndex = lines.findIndex(line => line === rawKey);
            // Then prefix match (handles cases where line has extra whitespace)
            if (targetIndex === -1) {
                targetIndex = lines.findIndex(line => line.trim() === rawKey.trim());
            }
            // Substring match as last resort
            if (targetIndex === -1 && rawKey.length > 4) {
                targetIndex = lines.findIndex(line => line.includes(rawKey.slice(0, 40)));
            }
        }

        if (targetIndex === -1) {
            dom.textInput.value = `${dom.textInput.value.trimEnd()}\n\n${marker}\n`;
        } else {
            lines.splice(insertBefore ? targetIndex : targetIndex + 1, 0, marker);
            dom.textInput.value = lines.join('\n');
        }
        recordHistory(dom.textInput.value, true);
        renderVisualEditorContent(dom.textInput.value);
    }

    // --- Whiteboard functions ---
    function canvasPoint(event) {
        const rect = whiteboard.canvas.getBoundingClientRect();
        const scaleX = whiteboard.canvas.width / rect.width;
        const scaleY = whiteboard.canvas.height / rect.height;
        return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
    }

    function saveWhiteboard() {
        if (!whiteboard.canvas) return;
        state.whiteboardData = whiteboard.canvas.toDataURL();
        saveDocument(true);
    }

    function loadWhiteboardImage(dataUrl) {
        if (!whiteboard.context || !dataUrl) return;
        const image = new Image();
        image.onload = () => {
            whiteboard.context.clearRect(0, 0, whiteboard.canvas.width, whiteboard.canvas.height);
            whiteboard.context.drawImage(image, 0, 0);
        };
        image.src = dataUrl;
    }

    function resizeWhiteboard() {
        if (!whiteboard.canvas) return;
        const data = whiteboard.canvas.toDataURL();
        const ratio = Math.max(1, window.devicePixelRatio || 1);
        whiteboard.canvas.width = window.innerWidth * ratio;
        whiteboard.canvas.height = window.innerHeight * ratio;
        whiteboard.context = whiteboard.canvas.getContext('2d');
        whiteboard.context.lineCap = 'round';
        whiteboard.context.lineJoin = 'round';
        if (data && data !== 'data:,') loadWhiteboardImage(data);
        else if (state.whiteboardData) loadWhiteboardImage(state.whiteboardData);
    }

    function toggleWhiteboard(show) {
        const panel = document.getElementById('whiteboard-panel');
        if (!panel) return;
        const next = typeof show === 'boolean' ? show : !panel.classList.contains('active');
        panel.classList.toggle('active', next);
        if (next) {
            resizeWhiteboard();
            if (state.whiteboardData) loadWhiteboardImage(state.whiteboardData);
        }
    }

    // --- Download / Backup Helpers ---
    function downloadFile(content, filename, type) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function updateLibrarySelectionUI() {
        const countEl = document.getElementById('library-selection-count');
        const batchDownloadBtn = document.getElementById('library-batch-download-btn');
        const batchDeleteBtn = document.getElementById('library-batch-delete-btn');
        const selectBtn = document.getElementById('library-select-btn');
        const hasSelection = selectedLibraryFileIds.size > 0;
        if (countEl) {
            countEl.textContent = `${selectedLibraryFileIds.size} selected`;
            countEl.style.display = librarySelectionMode ? 'inline' : 'none';
        }
        if (batchDownloadBtn) {
            batchDownloadBtn.disabled = !hasSelection;
            batchDownloadBtn.style.display = librarySelectionMode ? 'inline-block' : 'none';
        }
        if (batchDeleteBtn) {
            batchDeleteBtn.disabled = !hasSelection;
            batchDeleteBtn.style.display = librarySelectionMode ? 'inline-block' : 'none';
        }
        if (selectBtn) {
            selectBtn.textContent = librarySelectionMode ? 'Cancel' : 'Select Files';
            selectBtn.classList.toggle('primary-btn', librarySelectionMode);
        }
        if (dom.libraryList) dom.libraryList.classList.toggle('library-selecting', librarySelectionMode);
    }

    async function clearBackground() {
        const styleEl = document.getElementById('custom-bg-style');
        if (styleEl) styleEl.remove();
        dom.body.classList.remove('has-custom-bg');
        if (SF.storage.setSettingValue) {
            await SF.storage.setSettingValue('custom_bg', '');
        }
        showToast('Background cleared');
    }

    async function downloadSelectedLibraryFiles() {
        const allItems = await getAllItems();
        const selected = allItems.filter(item => selectedLibraryFileIds.has(item.id));
        selected.forEach(item => {
            downloadFile(item.content || '', `${item.name || 'Untitled'}.txt`, 'text/plain');
        });
        showToast(`Exported ${selected.length} lessons`);
    }

    async function deleteSelectedLibraryFiles() {
        if (!confirm(`Delete ${selectedLibraryFileIds.size} selected items permanently?`)) return;
        for (const id of selectedLibraryFileIds) {
            await deleteItemById(id);
        }
        selectedLibraryFileIds.clear();
        librarySelectionMode = false;
        loadLibrary();
        showToast('Selected items deleted');
    }

    async function downloadLibraryBackup() {
        const items = await getAllItems();
        const branding = getBrandingProfile();
        const backup = {
            version: 8,
            app: 'StudyFlow Reader',
            exportedAt: new Date().toISOString(),
            branding,
            items
        };
        downloadFile(JSON.stringify(backup, null, 2), `studyflow-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
        showToast('Backup downloaded');
    }

    async function restoreLibraryBackup(file) {
        try {
            const raw = await file.text();
            const data = JSON.parse(raw);
            if (!data || !Array.isArray(data.items)) throw new Error('Invalid StudyFlow backup JSON file.');
            if (!confirm(`Restore ${data.items.length} items from this backup? This will replace your current library.`)) return;
            await replaceAllItems(data.items);
            if (data.branding) await setBrandingProfile(data.branding);
            loadLibrary();
            showToast('Library restored successfully!');
        } catch (err) {
            console.error('Restore error:', err);
            showToast('Failed to restore backup file.');
        }
    }

    // --- Navigation & Screens ---
    function switchScreen(screenName, isBack = false) {
        if (!dom.screens || !dom.screens[screenName]) return;
        if (!isBack && state.navStack[state.navStack.length - 1] !== screenName) {
            state.navStack.push(screenName);
        }
        Object.keys(dom.screens).forEach(key => {
            if (dom.screens[key]) dom.screens[key].classList.toggle('active', key === screenName);
        });

        if (screenName === 'editor') {
            renderVisualEditorContent(dom.textInput ? dom.textInput.value : '');
        } else if (screenName === 'reading') {
            syncToCanonicalText();
            updateReaderContent();
        }

        if (screenName !== 'reading' && SF.scroll && typeof SF.scroll.pauseScroll === 'function') {
            SF.scroll.pauseScroll();
        } else if (screenName === 'reading' && SF.parser && typeof SF.parser.renderLaTeX === 'function') {
            SF.parser.renderLaTeX();
        }

        saveSessionState(screenName, state.currentDocId, state.currentFolderId, state.folderPath);
    }

    function goBack() {
        if (state.navStack.length > 1) {
            state.navStack.pop();
            const prev = state.navStack[state.navStack.length - 1];
            switchScreen(prev, true);
        } else {
            switchScreen('library', true);
        }
    }

    // --- Library Loading & Rendering ---
    async function loadLibrary() {
        if (!state.db || !dom.libraryList) return;
        dom.libraryList.innerHTML = '';
        updateLibrarySelectionUI();

        // 1. "New Lesson" Action Card
        const createDocCard = document.createElement('div');
        createDocCard.className = 'item-card create-btn-card';
        createDocCard.innerHTML = `<span class="icon">➕</span><div class="name">New Lesson</div>`;
        createDocCard.onclick = () => {
            state.currentDocId = null;
            if (dom.docTitleInput) dom.docTitleInput.value = '';
            if (dom.textInput) dom.textInput.value = '';
            const cInput = document.getElementById('doc-class');
            const sInput = document.getElementById('doc-subject');
            const chInput = document.getElementById('doc-chapter');
            const tInput = document.getElementById('doc-topic');
            if (cInput) cInput.value = selectedClassFilter || '';
            if (sInput) sInput.value = selectedSubjectFilter || '';
            if (chInput) chInput.value = '';
            if (tInput) tInput.value = '';
            state.whiteboardData = null;
            state.navStack = ['library'];
            switchScreen('editor');
        };
        dom.libraryList.appendChild(createDocCard);

        // 2. "New Folder" Action Card
        if (currentLibraryFilter === 'all') {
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
        }

        // Fetch all items
        const allItems = await getAllItems();
        
        // Self-healing check: if currentFolderId is not 'root', verify folder actually exists
        if (state.currentFolderId && state.currentFolderId !== 'root') {
            const folderExists = allItems.some(i => (i.id === state.currentFolderId || String(i.id) === String(state.currentFolderId)) && i.type === 'folder');
            if (!folderExists) {
                state.currentFolderId = 'root';
                state.folderPath = [];
            }
        }

        populateFilterDropdowns(allItems);

        // Build Search Index
        if (SF.search && typeof SF.search.buildIndex === 'function') {
            SF.search.buildIndex(allItems.filter(i => i.type === 'file'));
        }

        // Filter items according to current tab & filters
        let items = [];
        if (currentLibraryFilter === 'favorites') {
            items = allItems.filter(i => i.isFavorite && i.type === 'file');
        } else if (currentLibraryFilter === 'recent') {
            items = allItems.filter(i => i.type === 'file')
                .sort((a, b) => new Date(b.lastAccessedAt || b.updatedAt || 0) - new Date(a.lastAccessedAt || a.updatedAt || 0))
                .slice(0, 20);
        } else if (currentLibraryFilter === 'class') {
            items = allItems.filter(i => i.type === 'file');
            if (selectedClassFilter) items = items.filter(i => (i.classLevel || 'General') === selectedClassFilter);
        } else if (currentLibraryFilter === 'subject') {
            items = allItems.filter(i => i.type === 'file');
            if (selectedSubjectFilter) items = items.filter(i => (i.subject || 'General Studies') === selectedSubjectFilter);
        } else {
            // 'all' tab -> scoped by current parent folder
            items = await getItemsByParent(state.currentFolderId);
            if (selectedClassFilter) items = items.filter(i => i.type === 'folder' || (i.classLevel || 'General') === selectedClassFilter);
            if (selectedSubjectFilter) items = items.filter(i => i.type === 'folder' || (i.subject || 'General Studies') === selectedSubjectFilter);
        }

        // Apply Sorting
        items.sort((a, b) => {
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            if (currentSortOrder === 'name') return (a.name || '').localeCompare(b.name || '');
            if (currentSortOrder === 'class') return (a.classLevel || '').localeCompare(b.classLevel || '');
            if (currentSortOrder === 'created') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
            return new Date(b.updatedAt || b.lastAccessedAt || 0) - new Date(a.updatedAt || a.lastAccessedAt || 0);
        });

        if (items.length === 0 && (currentLibraryFilter === 'favorites' || currentLibraryFilter === 'recent' || selectedClassFilter || selectedSubjectFilter)) {
            const emptyNotice = document.createElement('div');
            emptyNotice.className = 'empty-state';
            emptyNotice.style.gridColumn = '1 / -1';
            emptyNotice.innerHTML = `
                <div style="font-size: 1.5rem; margin-bottom: 6px;">📂</div>
                <div style="font-weight: 600; margin-bottom: 4px;">No lessons match this filter</div>
                <div style="font-size: 0.84rem; opacity: 0.75; margin-bottom: 12px;">Switch back to All Lessons to view all materials.</div>
                <button class="btn secondary-btn" id="lib-reset-filter-btn" style="padding: 6px 14px; font-size: 0.82rem;">Show All Lessons</button>
            `;
            dom.libraryList.appendChild(emptyNotice);
            const resetBtn = document.getElementById('lib-reset-filter-btn');
            if (resetBtn) resetBtn.onclick = () => {
                currentLibraryFilter = 'all';
                selectedClassFilter = '';
                selectedSubjectFilter = '';
                document.querySelectorAll('.lib-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
                const cSelect = document.getElementById('lib-class-filter');
                const sSelect = document.getElementById('lib-subject-filter');
                if (cSelect) cSelect.value = '';
                if (sSelect) sSelect.value = '';
                loadLibrary();
            };
        } else {
            items.forEach(renderItem);
        }

        updateBreadcrumb();

        const syncBtn = document.getElementById('connect-fs-btn');
        if (syncBtn && state.directoryHandle) {
            syncBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> PC Linked';
            syncBtn.style.borderColor = 'var(--accent-color)';
            syncBtn.style.color = 'var(--accent-color)';
        }
    }

    function populateFilterDropdowns(allItems) {
        const classSelect = document.getElementById('lib-class-filter');
        const subjectSelect = document.getElementById('lib-subject-filter');
        if (!classSelect || !subjectSelect) return;

        const classes = new Set();
        const subjects = new Set();

        allItems.forEach(i => {
            if (i.type === 'file') {
                if (i.classLevel) classes.add(i.classLevel);
                if (i.subject) subjects.add(i.subject);
            }
        });

        const currentClassVal = classSelect.value;
        const currentSubVal = subjectSelect.value;

        classSelect.innerHTML = '<option value="">All Classes / Grades</option>' +
            Array.from(classes).sort().map(c => `<option value="${escapeAttr(c)}" ${c === currentClassVal ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');

        subjectSelect.innerHTML = '<option value="">All Subjects</option>' +
            Array.from(subjects).sort().map(s => `<option value="${escapeAttr(s)}" ${s === currentSubVal ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('');
    }

    function renderItem(item) {
        if (!dom.libraryList) return;
        const card = document.createElement('div');
        card.className = 'item-card';
        const selected = selectedLibraryFileIds.has(item.id);
        card.classList.toggle('selected', selected);

        if (item.type === 'folder') {
            card.innerHTML = `
                <div class="card-top-row">
                    <span style="font-size: 2rem;">📁</span>
                    <button class="card-mini-btn delete-mini" data-id="${item.id}" title="Delete folder">✖</button>
                </div>
                <div class="card-main-info">
                    <div class="card-title">${escapeHtml(item.name)}</div>
                    <div class="card-chapter-topic">Folder container</div>
                </div>
                <div class="card-footer-info">
                    <span>Folder</span>
                </div>
            `;
        } else {
            const classBadge = item.classLevel ? `<span class="card-badge class-badge">${escapeHtml(item.classLevel)}</span>` : '';
            const subjectBadge = item.subject ? `<span class="card-badge subject-badge">${escapeHtml(item.subject)}</span>` : '';
            const subtitle = item.chapter || item.topic ? `${item.chapter || ''}${item.chapter && item.topic ? ' • ' : ''}${item.topic || ''}` : 'Click to view & teach';
            const wordCount = (item.content || '').trim().split(/\s+/).filter(Boolean).length;

            card.innerHTML = `
                <input class="select-item" type="checkbox" ${selected ? 'checked' : ''} aria-label="Select ${escapeAttr(item.name)}">
                <div class="card-top-row">
                    <div class="card-badges">
                        ${classBadge}
                        ${subjectBadge}
                    </div>
                    <button class="card-fav-btn ${item.isFavorite ? 'is-favorite' : ''}" data-fav-id="${item.id}" title="${item.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}">★</button>
                </div>
                <div class="card-main-info">
                    <div class="card-title">${escapeHtml(item.name)}</div>
                    <div class="card-chapter-topic">${escapeHtml(subtitle)}</div>
                </div>
                <div class="card-footer-info">
                    <span>${formatDate(item.updatedAt || item.createdAt)} • ${wordCount}w</span>
                    <div class="card-action-btns">
                        <button class="card-mini-btn meta-mini" data-id="${item.id}" title="Edit lesson classification">🏷️</button>
                        <button class="card-mini-btn delete-mini" data-id="${item.id}" title="Delete lesson">✖</button>
                    </div>
                </div>
            `;
        }

        card.onclick = async (e) => {
            const favBtn = e.target.closest('.card-fav-btn');
            if (favBtn) {
                e.stopPropagation();
                const newStatus = await toggleFavorite(item.id);
                favBtn.classList.toggle('is-favorite', newStatus);
                if (currentLibraryFilter === 'favorites') loadLibrary();
                return;
            }

            const metaBtn = e.target.closest('.meta-mini');
            if (metaBtn) {
                e.stopPropagation();
                openMetadataModal(item.id);
                return;
            }

            const delBtn = e.target.closest('.delete-mini');
            if (delBtn) {
                e.stopPropagation();
                deleteItem(item.id);
                return;
            }

            if (librarySelectionMode && item.type === 'file') {
                if (selectedLibraryFileIds.has(item.id)) selectedLibraryFileIds.delete(item.id);
                else selectedLibraryFileIds.add(item.id);
                card.classList.toggle('selected', selectedLibraryFileIds.has(item.id));
                const checkbox = card.querySelector('.select-item');
                if (checkbox) checkbox.checked = selectedLibraryFileIds.has(item.id);
                updateLibrarySelectionUI();
                return;
            }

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
            card.style.gridColumn = '1 / -1';
            card.style.minHeight = 'auto';

            const classBadge = res.classLevel ? `<span class="card-badge class-badge">${escapeHtml(res.classLevel)}</span>` : '';
            const subjectBadge = res.subject ? `<span class="card-badge subject-badge">${escapeHtml(res.subject)}</span>` : '';

            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                    <div>
                        <div class="card-badges" style="margin-bottom:6px;">${classBadge} ${subjectBadge}</div>
                        <div class="card-title" style="color:var(--accent-color); font-size:1.15rem;">${escapeHtml(res.title || 'Untitled')}</div>
                    </div>
                    ${res.isFavorite ? '<span style="color:#f59e0b; font-size:1.2rem;">★</span>' : ''}
                </div>
                <div style="font-size:0.88rem; opacity:0.85; line-height:1.45;">${res.snippet}</div>
            `;
            card.onclick = async () => {
                const doc = await getDocumentById(parseInt(res.id, 10));
                if (doc) openDocument(doc);
            };
            dom.libraryList.appendChild(card);
        });
    }

    async function deleteItem(id) {
        if (!confirm('Delete this item permanently?')) return;
        await deleteItemById(id);
        loadLibrary();
        showToast('Item deleted');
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
            applyBackground(base64);
            if (SF.storage.setSettingValue) {
                await SF.storage.setSettingValue('custom_bg', base64);
                showToast('Background updated');
            }
        };
        reader.readAsDataURL(file);
    }

    function applyBackground(base64) {
        if (!base64) return;
        let styleEl = document.getElementById('custom-bg-style');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'custom-bg-style';
            document.head.appendChild(styleEl);
        }
        styleEl.innerHTML = `body::before { background-image: url('${base64}') !important; }`;
        dom.body.classList.add('has-custom-bg');
    }

    // --- Reader Content & Branding Rendering ---
    function renderReaderBranding() {
        const container = document.getElementById('reader-branding-container');
        if (!container) return;
        const branding = getBrandingProfile();
        if (!branding.schoolName && !branding.teacherName) {
            container.innerHTML = '';
            return;
        }

        const logoHtml = branding.logoUrl
            ? `<img src="${escapeAttr(branding.logoUrl)}" alt="Logo" class="branding-logo-img">`
            : '';

        container.innerHTML = `
            <div class="reader-branding-bar">
                <div class="reader-branding-left">
                    ${logoHtml}
                    <div>
                        <div class="branding-school-name">${escapeHtml(branding.schoolName)}</div>
                        <div class="branding-teacher-meta">${escapeHtml(branding.teacherName)} ${branding.titleRole ? `• ${escapeHtml(branding.titleRole)}` : ''}</div>
                    </div>
                </div>
                <div>
                    <div class="branding-tagline">${escapeHtml(branding.tagline || branding.academicYear || '')}</div>
                </div>
            </div>
        `;
    }

    function updateReaderContent() {
        if (!dom.textInput) return;
        const bodyContainer = document.getElementById('reader-body-content');
        if (!bodyContainer) return;

        renderReaderBranding();

        if (typeof SF.parser.parseContent === 'function') {
            bodyContainer.innerHTML = SF.parser.parseContent(dom.textInput.value);
        }

        const titleEl = document.getElementById('reader-doc-title');
        if (titleEl && dom.docTitleInput) {
            titleEl.textContent = dom.docTitleInput.value || 'Untitled Lesson';
        }

        generateOutline();
        renderHighlights();
        refreshClassroomSections();
        setupReaderMedia();

        const words = (dom.textInput.value || '').trim().split(/\s+/).filter(Boolean).length;
        const wordEl = document.getElementById('word-count');
        const timeEl = document.getElementById('reading-time');
        if (wordEl) wordEl.textContent = words;
        if (timeEl) timeEl.textContent = Math.ceil(words / 200);

        if (typeof SF.parser.renderLaTeX === 'function') SF.parser.renderLaTeX();
    }

    function setupReaderMedia() {
        const container = document.getElementById('reader-body-content') || dom.readerContent;
        if (!container || typeof container.querySelectorAll !== 'function') return;

        const SHAPES = ['rounded', 'square', 'circle', 'hexagon', 'star', 'transparent', 'emoji'];

        container.querySelectorAll('.reader-image').forEach(figure => {
            const marker = figure.dataset.imageMarker;
            if (!marker) return;

            figure.setAttribute('draggable', 'true');
            figure.ondragstart = (event) => {
                event.dataTransfer.setData('application/x-studyflow-image', marker);
                event.dataTransfer.setData('text/plain', marker);
                event.dataTransfer.effectAllowed = 'move';
            };

            figure.onclick = (event) => {
                const btn = event.target.closest('[data-image-action]');
                if (btn) return;
                event.stopPropagation();
                container.querySelectorAll('.reader-image.selected').forEach(el => el.classList.remove('selected'));
                figure.classList.add('selected');
                selectedImageMarker = figure.dataset.imageMarker || marker;
                const match = selectedImageMarker.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
                if (match) {
                    const widthInput = document.getElementById('image-width');
                    const shapeSelect = document.getElementById('image-shape');
                    const widthLabel = document.getElementById('image-width-val');
                    if (widthInput) widthInput.value = match[2];
                    if (widthLabel) widthLabel.textContent = `${match[2]}px`;
                    if (shapeSelect) shapeSelect.value = match[3];
                }
            };

            // Bind inline buttons on the image in Reader Mode (- / + / Shape)
            figure.querySelectorAll('[data-image-action]').forEach(btn => {
                btn.onclick = (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    selectedImageMarker = figure.dataset.imageMarker || marker;
                    const match = selectedImageMarker.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
                    if (!match) return;

                    const action = btn.dataset.imageAction;
                    const currentWidth = Number(match[2]);
                    const currentShape = match[3];

                    if (action === 'smaller') {
                        const newWidth = Math.max(120, currentWidth - 40);
                        replaceSelectedImage(newWidth, null);
                        showToast(`Image: ${newWidth}px`);
                    } else if (action === 'larger') {
                        const newWidth = Math.min(1000, currentWidth + 40);
                        replaceSelectedImage(newWidth, null);
                        showToast(`Image: ${newWidth}px`);
                    } else if (action === 'shape') {
                        const nextIdx = (SHAPES.indexOf(currentShape) + 1) % SHAPES.length;
                        const nextShape = SHAPES[nextIdx];
                        replaceSelectedImage(null, nextShape);
                        showToast(`Shape: ${nextShape}`);
                    }
                };
            });
        });
    }

    function generateOutline() {
        if (!dom.outlineList || !dom.readerContent) return;
        dom.outlineList.innerHTML = '';
        const headings = dom.readerContent.querySelectorAll('.detected-heading, .detected-question, h1, h2, h3');
        if (!headings.length) {
            dom.outlineList.innerHTML = '<div class="empty-state">No headings or questions detected.</div>';
            return;
        }
        headings.forEach((h, index) => {
            h.id = `outline-target-${index}`;
            const item = document.createElement('div');
            item.className = 'outline-item';
            item.style.cssText = 'padding: 8px 12px; margin-bottom: 6px; border-radius: 6px; cursor: pointer; background: var(--input-bg); font-size: 0.85rem; border-left: 3px solid var(--accent-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
            item.textContent = h.textContent;
            item.onclick = () => {
                h.scrollIntoView({ behavior: 'smooth', block: 'start' });
            };
            dom.outlineList.appendChild(item);
        });
    }

    // --- Classroom Mode Functions ---
    function updateClassroomLabel() {
        const label = document.getElementById('classroom-section-label');
        if (!label) return;
        const current = classroom.sections[classroom.sectionIndex];
        label.textContent = current ? current.textContent.trim().slice(0, 24) : 'Lesson';
    }

    function refreshClassroomSections() {
        if (!dom.readerContent) return;
        classroom.sections = Array.from(dom.readerContent.querySelectorAll('h1, h2, h3, .detected-heading, .quiz-card, .table-wrap'));
        classroom.sectionIndex = 0;
        updateClassroomLabel();
    }

    function goToClassroomSection(change) {
        if (!classroom.sections.length) return;
        classroom.sectionIndex = Math.max(0, Math.min(classroom.sections.length - 1, classroom.sectionIndex + change));
        const target = classroom.sections[classroom.sectionIndex];
        if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            updateClassroomLabel();
        }
    }

    function setClassroomPointer(enabled) {
        classroom.pointer = enabled;
        dom.body.classList.toggle('pointer-active', enabled);
        const btn = document.getElementById('classroom-pointer-btn');
        if (btn) btn.classList.toggle('primary-btn', enabled);
    }

    function setClassroomMode(enabled) {
        classroom.active = enabled;
        dom.body.classList.toggle('classroom-mode', enabled);
        if (enabled) {
            refreshClassroomSections();
            if (!document.fullscreenElement && !classroom.requestedFullscreen) {
                classroom.requestedFullscreen = true;
                document.documentElement.requestFullscreen().catch(() => {});
            }
        } else {
            setClassroomPointer(false);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
            classroom.requestedFullscreen = false;
        }
    }

    // --- Document Open / Save / Metadata ---
    async function openDocument(item) {
        if (!item) return;
        state.currentDocId = item.id;
        if (dom.docTitleInput) dom.docTitleInput.value = item.name || '';
        if (dom.textInput) dom.textInput.value = item.content || '';
        initDocHistory(item.id, item.content || '');
        state.whiteboardData = item.whiteboard || null;

        const cInput = document.getElementById('doc-class');
        const sInput = document.getElementById('doc-subject');
        const chInput = document.getElementById('doc-chapter');
        const tInput = document.getElementById('doc-topic');
        if (cInput) cInput.value = item.classLevel || '';
        if (sInput) sInput.value = item.subject || '';
        if (chInput) chInput.value = item.chapter || '';
        if (tInput) tInput.value = item.topic || '';

        await recordLastAccessed(item.id);

        renderVisualEditorContent(item.content || '');
        updateReaderContent();
        switchScreen('reading');

        // Restore scroll position
        if (dom.scrollContainer) {
            const savedPos = getDocProgress(item.id);
            dom.scrollContainer.scrollTop = savedPos || item.readingProgress || 0;
        }
    }

    let isSaving = false;
    async function saveDocument(silent = false) {
        if (isSaving || !dom.textInput) return;
        isSaving = true;

        syncToCanonicalText();
        const name = (dom.docTitleInput && dom.docTitleInput.value.trim()) ? dom.docTitleInput.value.trim() : 'Untitled Lesson';
        const content = dom.textInput.value;
        const isNew = !state.currentDocId;
        const parentId = state.currentFolderId || 'root';

        const classLevel = document.getElementById('doc-class') ? document.getElementById('doc-class').value.trim() : '';
        const subject = document.getElementById('doc-subject') ? document.getElementById('doc-subject').value.trim() : '';
        const chapter = document.getElementById('doc-chapter') ? document.getElementById('doc-chapter').value.trim() : '';
        const topic = document.getElementById('doc-topic') ? document.getElementById('doc-topic').value.trim() : '';

        try {
            if (isNew) {
                const newId = await addItem({
                    name, content, whiteboard: state.whiteboardData, type: 'file', parentId,
                    classLevel: classLevel || 'General', subject: subject || 'General Studies', chapter, topic
                });
                state.currentDocId = newId;
            } else {
                const existing = await getDocumentById(state.currentDocId);
                await putDocument({
                    ...(existing || {}),
                    id: parseInt(state.currentDocId, 10),
                    name,
                    content,
                    whiteboard: state.whiteboardData,
                    type: 'file',
                    parentId: existing ? existing.parentId : parentId,
                    classLevel: classLevel || (existing ? existing.classLevel : 'General'),
                    subject: subject || (existing ? existing.subject : 'General Studies'),
                    chapter: chapter !== undefined ? chapter : (existing ? existing.chapter : ''),
                    topic: topic !== undefined ? topic : (existing ? existing.topic : '')
                });
            }

            localStorage.setItem('studyflow_current_doc_id', state.currentDocId);

            if (state.directoryHandle && SF.sync && typeof SF.sync.syncToPC === 'function') {
                try {
                    await SF.sync.syncToPC(name, content, state.currentDocId);
                    if (!silent) showToast('Saved & Synced to PC');
                } catch (syncErr) {
                    if (!silent) showToast('Saved Locally');
                }
            } else {
                if (!silent) showToast('Lesson Saved');
            }

            if (isNew) loadLibrary();
        } catch (error) {
            console.error('Save failed:', error);
            showToast('Error saving lesson');
        } finally {
            setTimeout(() => { isSaving = false; }, 400);
        }
    }

    // --- Modal Management ---
    function openMetadataModal(docId) {
        editingMetaDocId = docId || state.currentDocId;
        if (!editingMetaDocId) return;

        getDocumentById(editingMetaDocId).then(doc => {
            if (!doc) return;
            document.getElementById('meta-title-input').value = doc.name || '';
            document.getElementById('meta-class-input').value = doc.classLevel || '';
            document.getElementById('meta-subject-input').value = doc.subject || '';
            document.getElementById('meta-chapter-input').value = doc.chapter || '';
            document.getElementById('meta-topic-input').value = doc.topic || '';
            document.getElementById('meta-tags-input').value = Array.isArray(doc.tags) ? doc.tags.join(', ') : '';
            document.getElementById('meta-fav-toggle').checked = Boolean(doc.isFavorite);

            document.getElementById('meta-modal').classList.remove('hidden');
        });
    }

    function openBrandingModal() {
        const p = getBrandingProfile();
        document.getElementById('brand-teacher-name').value = p.teacherName || '';
        document.getElementById('brand-school-name').value = p.schoolName || '';
        document.getElementById('brand-title-role').value = p.titleRole || '';
        document.getElementById('brand-academic-year').value = p.academicYear || '';
        document.getElementById('brand-tagline').value = p.tagline || '';
        document.getElementById('brand-logo-url').value = p.logoUrl || '';
        updateBrandLogoPreviewUI(p.logoUrl || '');

        document.getElementById('branding-modal').classList.remove('hidden');
    }

    function openExportModal() {
        document.getElementById('export-modal').classList.remove('hidden');
    }

    function closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.add('hidden');
    }

    // --- Advanced Export Suite Implementation ---
    function exportDocument(format) {
        const title = (dom.docTitleInput ? dom.docTitleInput.value : '') || 'StudyFlow Lesson';
        const content = (dom.textInput ? dom.textInput.value : '') || '';
        const branding = getBrandingProfile();

        if (format === 'pdf-notes') {
            closeModal('export-modal');
            dom.body.classList.remove('worksheet-mode');
            window.print();
        } else if (format === 'worksheet') {
            closeModal('export-modal');
            dom.body.classList.add('worksheet-mode');
            window.print();
            setTimeout(() => { dom.body.classList.remove('worksheet-mode'); }, 1000);
        } else if (format === 'raw-txt') {
            closeModal('export-modal');
            downloadFile(content, `${title}.txt`, 'text/plain');
            showToast('Exported as text');
        } else if (format === 'standalone-html') {
            closeModal('export-modal');
            generateStandaloneHtml(title, content, branding);
        }
    }

    function generateStandaloneHtml(title, rawContent, branding) {
        const parsedBody = SF.parser ? SF.parser.parseContent(rawContent) : escapeHtml(rawContent);
        const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | ${escapeHtml(branding.schoolName || 'StudyFlow')}</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js"></script>
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js"></script>
    <style>
        :root {
            --bg-color: #0d1117;
            --text-color: #e6edf3;
            --accent-color: #3b82f6;
            --heading-color: #58a6ff;
            --input-bg: rgba(255, 255, 255, 0.05);
            --glass-border: rgba(255, 255, 255, 0.12);
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg-color); color: var(--text-color); line-height: 1.65; padding: 40px 20px; }
        .container { max-width: 860px; margin: 0 auto; }
        .branding-header { border: 1px solid var(--glass-border); padding: 18px 24px; border-radius: 12px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; background: var(--input-bg); }
        .school-name { font-size: 1.25rem; font-weight: 800; color: var(--heading-color); }
        .teacher-info { font-size: 0.88rem; opacity: 0.8; }
        h1, h2, h3 { color: var(--heading-color); margin: 1.8em 0 0.8em; border-bottom: 1px solid var(--glass-border); padding-bottom: 0.3em; }
        p { margin-bottom: 1.2em; font-size: 1.1rem; }
        .quiz-card { border: 1px solid var(--glass-border); border-left: 5px solid var(--accent-color); padding: 1.2em; border-radius: 12px; margin: 1.8em 0; background: rgba(59, 130, 246, 0.08); }
        .quiz-label { font-size: 0.75rem; font-weight: 800; text-transform: uppercase; color: var(--accent-color); margin-bottom: 0.5em; letter-spacing: 0.08em; }
        .quiz-question { font-weight: 700; margin-bottom: 0.8em; font-size: 1.05rem; }
        .quiz-options { display: grid; gap: 8px; margin-bottom: 12px; }
        .quiz-option { padding: 10px 14px; border: 1px solid var(--glass-border); border-radius: 8px; background: var(--input-bg); color: var(--text-color); cursor: pointer; text-align: left; font: inherit; }
        .quiz-option.selected { border-color: var(--accent-color); background: rgba(59, 130, 246, 0.2); }
        .quiz-reveal-btn { padding: 8px 16px; border: 1px solid var(--glass-border); border-radius: 8px; background: var(--accent-color); color: #fff; cursor: pointer; font-weight: 600; }
        .quiz-answer { margin-top: 12px; padding: 10px 14px; border-radius: 8px; background: rgba(34, 197, 94, 0.15); color: #4ade80; }
        .study-table { width: 100%; border-collapse: collapse; margin: 1.5em 0; border: 1px solid var(--glass-border); }
        .study-table th, .study-table td { padding: 10px 14px; border: 1px solid var(--glass-border); text-align: left; }
        .study-table th { background: rgba(59, 130, 246, 0.18); color: var(--heading-color); }
        @media print { body { background: #fff !important; color: #000 !important; } h1, h2, h3, .school-name { color: #000 !important; } }
    </style>
</head>
<body>
    <div class="container">
        <header class="branding-header">
            <div>
                <div class="school-name">${escapeHtml(branding.schoolName || 'StudyFlow Lesson')}</div>
                <div class="teacher-info">${escapeHtml(branding.teacherName || '')} ${branding.titleRole ? `• ${escapeHtml(branding.titleRole)}` : ''}</div>
            </div>
            <div style="font-size: 0.85rem; opacity: 0.7;">${escapeHtml(branding.academicYear || '')}</div>
        </header>
        <main>
            <h1>${escapeHtml(title)}</h1>
            ${parsedBody}
        </main>
    </div>
    <script>
        document.addEventListener('DOMContentLoaded', () => {
            if (typeof renderMathInElement === 'function') {
                renderMathInElement(document.body, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\\\(', right: '\\\\)', display: false }, { left: '\\\\[', right: '\\\\]', display: true }] });
            }
            document.querySelectorAll('.quiz-option').forEach(btn => {
                btn.onclick = () => {
                    btn.parentElement.querySelectorAll('.quiz-option').forEach(b => b.classList.remove('selected'));
                    btn.classList.add('selected');
                };
            });
            document.querySelectorAll('.quiz-reveal-btn').forEach(btn => {
                btn.onclick = () => {
                    const ans = btn.parentElement.querySelector('.quiz-answer');
                    if (ans) {
                        ans.hidden = !ans.hidden;
                        btn.textContent = ans.hidden ? 'Reveal answer' : 'Hide answer';
                    }
                };
            });
        });
    </script>
</body>
</html>`;
        downloadFile(htmlDoc, `${title} — StudyFlow Lesson.html`, 'text/html');
        showToast('Shareable standalone HTML exported');
    }

    // --- Import Processor (.txt, .md, .pdf, .docx, images) ---
    async function processImportedFile(file) {
        if (!file) return;
        const name = file.name.replace(/\.[^.]+$/, '');
        const ext = (file.name.split('.').pop() || '').toLowerCase();

        // 1. Image import
        if (file.type.startsWith('image/')) {
            const dataUrl = await fileToDataUrl(file);
            const marker = makeImageMarker(dataUrl);
            if (dom.screens.editor.classList.contains('active') && dom.textInput) {
                insertImageInEditor(marker);
            } else {
                await addItem({ name: `${name} (Image)`, content: marker, type: 'file', parentId: state.currentFolderId });
                loadLibrary();
                showToast(`Imported ${file.name}`);
            }
            return;
        }

        // 2. Plain Text / Markdown
        if (ext === 'txt' || ext === 'md' || ext === 'markdown' || file.type.includes('text')) {
            const content = await file.text();
            if (dom.screens.editor.classList.contains('active') && dom.textInput) {
                dom.textInput.value = content;
                if (dom.docTitleInput && !dom.docTitleInput.value) dom.docTitleInput.value = name;
                showToast('Text imported into editor');
            } else {
                await addItem({ name, content, type: 'file', parentId: state.currentFolderId });
                loadLibrary();
                showToast(`Imported lesson: ${name}`);
            }
            return;
        }

        // 3. Word Document (.docx)
        if (ext === 'docx') {
            try {
                if (window.mammoth && typeof window.mammoth.convertToHtml === 'function') {
                    const arrayBuffer = await file.arrayBuffer();
                    const result = await window.mammoth.convertToHtml({ arrayBuffer });
                    let text = result.value || '';
                    text = text.replace(/<h1>(.*?)<\/h1>/gi, '\n[H] $1\n')
                        .replace(/<h2>(.*?)<\/h2>/gi, '\n[H] $1\n')
                        .replace(/<h3>(.*?)<\/h3>/gi, '\n[H] $1\n')
                        .replace(/<p>(.*?)<\/p>/gi, '\n$1\n')
                        .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
                        .replace(/<em>(.*?)<\/em>/gi, '*$1*')
                        .replace(/<br\s*\/?>/gi, '\n');

                    if (dom.screens.editor.classList.contains('active') && dom.textInput) {
                        dom.textInput.value = text;
                        if (dom.docTitleInput) dom.docTitleInput.value = name;
                        showToast('.docx imported');
                    } else {
                        await addItem({ name, content: text, type: 'file', parentId: state.currentFolderId });
                        loadLibrary();
                        showToast(`Imported DOCX: ${name}`);
                    }
                    return;
                }
            } catch (err) {
                console.warn('Mammoth DOCX parsing failed, falling back:', err);
            }
        }

        // 4. PDF Document (.pdf)
        if (ext === 'pdf') {
            try {
                if (window.pdfjsLib) {
                    const arrayBuffer = await file.arrayBuffer();
                    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
                    let fullText = `[H] ${name}\n\n`;
                    for (let i = 1; i <= pdf.numPages; i++) {
                        const page = await pdf.getPage(i);
                        const textContent = await page.getTextContent();
                        const pageText = textContent.items.map(item => item.str).join(' ');
                        fullText += `[H] Page ${i}\n${pageText}\n\n`;
                    }
                    if (dom.screens.editor.classList.contains('active') && dom.textInput) {
                        dom.textInput.value = fullText;
                        if (dom.docTitleInput) dom.docTitleInput.value = name;
                        showToast('PDF content extracted');
                    } else {
                        await addItem({ name, content: fullText, type: 'file', parentId: state.currentFolderId });
                        loadLibrary();
                        showToast(`Imported PDF: ${name}`);
                    }
                    return;
                }
            } catch (err) {
                console.warn('PDF extraction failed:', err);
            }
        }

        // Fallback: try raw text read
        try {
            const raw = await file.text();
            if (raw) {
                await addItem({ name, content: raw, type: 'file', parentId: state.currentFolderId });
                loadLibrary();
                showToast(`Imported file: ${name}`);
            }
        } catch (e) {
            showToast(`Could not read ${file.name}`);
        }
    }

    // --- Highlights & Quotes Rendering ---
    function getAllDocumentHighlights() {
        const text = (dom.textInput && dom.textInput.value) ? dom.textInput.value : '';
        const extracted = [];
        
        // 1. Extract inline markdown highlights ==color|text== and ==text==
        const inlineRegex = /==(?:(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\|)?([^=\n]+)==/g;
        let match;
        let idx = 0;
        while ((match = inlineRegex.exec(text)) !== null) {
            extracted.push({
                type: 'inline',
                rawMatch: match[0],
                color: match[1] || '#facc15',
                text: match[2],
                index: idx++
            });
        }

        // 2. Combine with any legacy/manually saved quotes
        const legacy = getHighlights(state.currentDocId);
        legacy.forEach(q => {
            if (!extracted.some(e => e.text === q)) {
                extracted.push({
                    type: 'quote',
                    rawMatch: q,
                    color: 'var(--accent-color)',
                    text: q,
                    index: idx++
                });
            }
        });

        return extracted;
    }

    function renderHighlights() {
        if (!dom.highlightsListEl) return;
        const list = getAllDocumentHighlights();
        dom.highlightsListEl.innerHTML = list.length
            ? list.map((h, i) => `
                <div class="highlight-item" onclick="jumpToHighlight(${i})" style="background:var(--input-bg); padding:10px; border-radius:8px; margin-bottom:10px; border-left:4px solid ${h.color}; cursor:pointer; position:relative; transition: background 0.2s;">
                    <div style="font-size:0.85rem; padding-right:24px; line-height:1.4; color:var(--text-color);">
                        <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${h.color}; margin-right:6px;"></span>
                        "${escapeHtml(h.text)}"
                    </div>
                    <span onclick="event.stopPropagation(); deleteHighlightItem(${i})" title="Remove highlight" style="position:absolute; top:8px; right:8px; opacity:0.6; cursor:pointer; font-size:0.85rem;">✖</span>
                </div>
            `).join('')
            : '<div class="empty-state">No quotes or highlights saved.</div>';
    }

    window.jumpToHighlight = (idx) => {
        const list = getAllDocumentHighlights();
        const item = list[idx];
        if (!item || !dom.readerContent) return;
        
        const marks = Array.from(dom.readerContent.querySelectorAll('.user-inline-highlight, .user-highlight'));
        const target = marks.find(m => m.textContent.includes(item.text)) || document.getElementById(`hl-target-${idx}`);
        if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const origBoxShadow = target.style.boxShadow;
            target.style.boxShadow = `0 0 0 4px ${item.color}, 0 0 15px rgba(255,255,255,0.8)`;
            setTimeout(() => { target.style.boxShadow = origBoxShadow; }, 1600);
        }
    };

    window.deleteHighlightItem = (idx) => {
        const list = getAllDocumentHighlights();
        const item = list[idx];
        if (!item) return;

        if (item.type === 'inline' && dom.textInput) {
            recordHistory(dom.textInput.value, true);
            dom.textInput.value = dom.textInput.value.replace(item.rawMatch, item.text);
            recordHistory(dom.textInput.value, true);
            saveDocument(true);
            updateReaderContent();
            showToast('Highlight removed');
        } else {
            const legacy = getHighlights(state.currentDocId);
            const lIdx = legacy.indexOf(item.text);
            if (lIdx !== -1) legacy.splice(lIdx, 1);
            setHighlights(state.currentDocId, legacy);
            updateReaderContent();
            showToast('Quote removed');
        }
    };

    window.deleteHighlight = window.deleteHighlightItem;

    // --- Selection Menu Popup ---
    function showSelectionMenu(rect, text) {
        hideSelectionMenu();
        if (!text || !text.trim()) return;

        state.selectionMenu = document.createElement('div');
        state.selectionMenu.className = 'selection-menu';

        let x = rect.left + rect.width / 2;
        let y = rect.top - 10;

        state.selectionMenu.innerHTML = `
            <button type="button" class="btn secondary-btn" id="sm-copy" title="Copy text">📋</button>
            <button type="button" class="btn secondary-btn" id="sm-cut" title="Cut text">✂️</button>
            <button type="button" class="btn secondary-btn" id="sm-edit" title="Replace/Edit">✏️</button>
            <div class="selection-menu-divider"></div>
            <button type="button" class="btn secondary-btn" id="sm-bold" title="Bold"><b>B</b></button>
            <button type="button" class="btn secondary-btn" id="sm-italic" title="Italic"><i>I</i></button>
            <button type="button" class="btn secondary-btn" id="sm-underline" title="Underline"><u>U</u></button>
            <div class="selection-menu-divider"></div>
            <button type="button" class="btn secondary-btn" id="sm-h" title="Make Heading">H</button>
            <button type="button" class="btn secondary-btn" id="sm-q" title="Make Question">?</button>
            <div class="selection-menu-divider"></div>
            <div class="selection-hl-group" title="Inline Highlight Color">
                <button type="button" class="btn sm-hl-dot" data-color="#facc15" style="background:#facc15;" title="Yellow Highlight"></button>
                <button type="button" class="btn sm-hl-dot" data-color="#4ade80" style="background:#4ade80;" title="Green Highlight"></button>
                <button type="button" class="btn sm-hl-dot" data-color="#f472b6" style="background:#f472b6;" title="Pink Highlight"></button>
                <button type="button" class="btn sm-hl-dot" data-color="#60a5fa" style="background:#60a5fa;" title="Blue Highlight"></button>
                <button type="button" class="btn sm-hl-dot" data-color="#c084fc" style="background:#c084fc;" title="Purple Highlight"></button>
                <button type="button" class="btn sm-hl-dot" data-color="#fb923c" style="background:#fb923c;" title="Orange Highlight"></button>
            </div>
        `;

        // Prevent mousedown from collapsing selection
        state.selectionMenu.addEventListener('mousedown', (e) => {
            e.stopPropagation();
        });

        dom.body.appendChild(state.selectionMenu);

        const menuRect = state.selectionMenu.getBoundingClientRect();
        if (x - menuRect.width / 2 < 10) x = menuRect.width / 2 + 10;
        if (x + menuRect.width / 2 > window.innerWidth - 10) x = window.innerWidth - menuRect.width / 2 - 10;
        if (y - menuRect.height < 10) y = rect.bottom + menuRect.height + 10;

        state.selectionMenu.style.left = `${x}px`;
        state.selectionMenu.style.top = `${y - menuRect.height}px`;
        state.selectionMenu.style.transform = `translateX(-50%)`;

        const escapeRegex = (s) => (s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        const modifyRawText = (formatType, color = '#facc15', toastMsg = '') => {
            if (!dom.textInput) return;
            const content = dom.textInput.value || '';
            const cleanSel = text.trim();
            if (!cleanSel) return;

            let updatedContent = content;

            if (formatType === 'highlight') {
                const existingHlMatch = content.match(new RegExp(`==(#?[a-zA-Z0-9]+)\\|(${escapeRegex(cleanSel)})==`));
                if (existingHlMatch) {
                    updatedContent = content.replace(existingHlMatch[0], `==${color}|${cleanSel}==`);
                } else {
                    const idx = content.indexOf(cleanSel);
                    if (idx !== -1) {
                        updatedContent = content.substring(0, idx) + `==${color}|${cleanSel}==` + content.substring(idx + cleanSel.length);
                    }
                }
            } else if (formatType === 'bold') {
                const existingBoldMatch = content.match(new RegExp(`\\*\\*(${escapeRegex(cleanSel)})\\*\\*`));
                if (existingBoldMatch) {
                    updatedContent = content.replace(existingBoldMatch[0], cleanSel);
                } else {
                    const idx = content.indexOf(cleanSel);
                    if (idx !== -1) {
                        updatedContent = content.substring(0, idx) + `**${cleanSel}**` + content.substring(idx + cleanSel.length);
                    }
                }
            } else if (formatType === 'italic') {
                const existingItalicMatch = content.match(new RegExp(`(?<!\\*)\\*(${escapeRegex(cleanSel)})\\*(?!\\*)`));
                if (existingItalicMatch) {
                    updatedContent = content.replace(existingItalicMatch[0], cleanSel);
                } else {
                    const idx = content.indexOf(cleanSel);
                    if (idx !== -1) {
                        updatedContent = content.substring(0, idx) + `*${cleanSel}*` + content.substring(idx + cleanSel.length);
                    }
                }
            } else if (formatType === 'underline') {
                const existingUnderlineMatch = content.match(new RegExp(`\\[u\\](${escapeRegex(cleanSel)})\\[\\/u\\]`));
                if (existingUnderlineMatch) {
                    updatedContent = content.replace(existingUnderlineMatch[0], cleanSel);
                } else {
                    const idx = content.indexOf(cleanSel);
                    if (idx !== -1) {
                        updatedContent = content.substring(0, idx) + `[u]${cleanSel}[/u]` + content.substring(idx + cleanSel.length);
                    }
                }
            } else if (formatType === 'cut') {
                const idx = content.indexOf(cleanSel);
                if (idx !== -1) {
                    updatedContent = content.substring(0, idx) + content.substring(idx + cleanSel.length);
                }
            } else if (formatType === 'replace') {
                const newText = prompt('Replace selected text with:', cleanSel);
                if (newText === null) return;
                const idx = content.indexOf(cleanSel);
                if (idx !== -1) {
                    updatedContent = content.substring(0, idx) + newText + content.substring(idx + cleanSel.length);
                }
            }

            if (updatedContent !== content) {
                recordHistory(dom.textInput.value, true);
                dom.textInput.value = updatedContent;
                recordHistory(dom.textInput.value, true);
                renderVisualEditorContent(dom.textInput.value);
                saveDocument(true);
                updateReaderContent();
                if (toastMsg) showToast(toastMsg);
            }
            hideSelectionMenu();
            const sel = window.getSelection();
            if (sel) sel.removeAllRanges();
        };

        const applyPrefix = (prefix, label) => {
            if (!dom.textInput) return;
            const content = dom.textInput.value || '';
            const cleanSel = text.trim();
            const lines = content.split('\n');
            let replaced = false;

            for (let i = 0; i < lines.length; i++) {
                if (lines[i].includes(cleanSel)) {
                    const stripped = lines[i].replace(/^(\#{1,6}\s*|\[[HQT]\]\s*|\-\s*|\*\s*|\d+\.\s*)/, '').trim();
                    lines[i] = `${prefix}${stripped}`;
                    replaced = true;
                    break;
                }
            }

            if (replaced) {
                const updatedContent = lines.join('\n');
                recordHistory(dom.textInput.value, true);
                dom.textInput.value = updatedContent;
                recordHistory(dom.textInput.value, true);
                renderVisualEditorContent(dom.textInput.value);
                saveDocument(true);
                updateReaderContent();
                showToast(label || 'Format applied');
            }
            hideSelectionMenu();
            const sel = window.getSelection();
            if (sel) sel.removeAllRanges();
        };

        // Attach event handlers safely using menu scope
        state.selectionMenu.querySelectorAll('.sm-hl-dot').forEach(dot => {
            dot.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const color = dot.dataset.color || '#facc15';
                modifyRawText('highlight', color, 'Highlighted');
            };
        });

        const btnCopy = state.selectionMenu.querySelector('#sm-copy');
        if (btnCopy) {
            btnCopy.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                navigator.clipboard.writeText(text);
                showToast('Copied to clipboard');
                hideSelectionMenu();
                const sel = window.getSelection();
                if (sel) sel.removeAllRanges();
            };
        }

        const btnCut = state.selectionMenu.querySelector('#sm-cut');
        if (btnCut) {
            btnCut.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                navigator.clipboard.writeText(text);
                modifyRawText('cut', null, 'Text cut & deleted');
            };
        }

        const btnEdit = state.selectionMenu.querySelector('#sm-edit');
        if (btnEdit) {
            btnEdit.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                modifyRawText('replace', null, 'Text replaced');
            };
        }

        const btnBold = state.selectionMenu.querySelector('#sm-bold');
        if (btnBold) {
            btnBold.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                modifyRawText('bold', null, 'Bold applied');
            };
        }

        const btnItalic = state.selectionMenu.querySelector('#sm-italic');
        if (btnItalic) {
            btnItalic.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                modifyRawText('italic', null, 'Italic applied');
            };
        }

        const btnUnderline = state.selectionMenu.querySelector('#sm-underline');
        if (btnUnderline) {
            btnUnderline.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                modifyRawText('underline', null, 'Underline applied');
            };
        }

        const btnH = state.selectionMenu.querySelector('#sm-h');
        if (btnH) {
            btnH.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                applyPrefix('[H] ', 'Heading applied');
            };
        }

        const btnQ = state.selectionMenu.querySelector('#sm-q');
        if (btnQ) {
            btnQ.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                applyPrefix('[Q] ', 'Question applied');
            };
        }
    }

    function hideSelectionMenu() {
        if (state.selectionMenu) {
            state.selectionMenu.remove();
            state.selectionMenu = null;
        }
    }

    document.addEventListener('mousedown', (e) => {
        if (state.selectionMenu && !state.selectionMenu.contains(e.target)) {
            if (window.getSelection().toString().trim() === '') {
                hideSelectionMenu();
            }
        }
    });

    // --- UI Event Wireup ---
    function bind(id, attach) {
        const el = document.getElementById(id);
        if (el) attach(el);
        return el;
    }

    function initUIEvents() {
        initVisualEditor();

        // 1. Draggable Classroom Clock
        const clock = document.getElementById('classroom-clock');
        if (clock) {
            let dragOffsetX = 0;
            let dragOffsetY = 0;
            clock.addEventListener('pointerdown', event => {
                const rect = clock.getBoundingClientRect();
                dragOffsetX = event.clientX - rect.left;
                dragOffsetY = event.clientY - rect.top;
                clock.classList.add('dragging');
                clock.setPointerCapture(event.pointerId);
            });
            clock.addEventListener('pointermove', event => {
                if (!clock.classList.contains('dragging')) return;
                const left = Math.max(0, Math.min(window.innerWidth - clock.offsetWidth, event.clientX - dragOffsetX));
                const top = Math.max(0, Math.min(window.innerHeight - clock.offsetHeight, event.clientY - dragOffsetY));
                clock.style.left = `${left}px`;
                clock.style.top = `${top}px`;
                clock.style.right = 'auto';
                clock.dataset.positioned = 'true';
            });
            ['pointerup', 'pointercancel'].forEach(type => clock.addEventListener(type, () => {
                if (!clock.classList.contains('dragging')) return;
                clock.classList.remove('dragging');
                if (SF.tools && typeof SF.tools.saveGlobalSettings === 'function') SF.tools.saveGlobalSettings();
            }));
        }

        // 2. Library Filter Tabs (All, Favorites, Recent, Class, Subject)
        document.querySelectorAll('.lib-tab-btn').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.lib-tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentLibraryFilter = btn.dataset.filter || 'all';
                loadLibrary();
            };
        });

        // 3. Class & Subject Filter Dropdowns & Sorting
        bind('lib-class-filter', el => {
            el.onchange = () => {
                selectedClassFilter = el.value;
                loadLibrary();
            };
        });
        bind('lib-subject-filter', el => {
            el.onchange = () => {
                selectedSubjectFilter = el.value;
                loadLibrary();
            };
        });
        bind('lib-sort-select', el => {
            el.onchange = () => {
                currentSortOrder = el.value;
                loadLibrary();
            };
        });

        // 4. Search Engine binding
        bind('library-search', el => {
            if (SF.search && SF.search.debounce) {
                el.oninput = SF.search.debounce((e) => {
                    const query = e.target.value.trim();
                    if (!query) {
                        loadLibrary();
                        return;
                    }
                    const results = SF.search.query(query, {
                        favoritesOnly: currentLibraryFilter === 'favorites',
                        classLevel: selectedClassFilter,
                        subject: selectedSubjectFilter
                    });
                    renderSearchResults(results);
                }, 200);
            }
        });

        // 5. Multi-File Import binding
        bind('import-multi-file-input', el => {
            el.onchange = async () => {
                if (el.files && el.files.length) {
                    for (const file of Array.from(el.files)) {
                        await processImportedFile(file);
                    }
                }
                el.value = '';
            };
        });
        bind('file-input', el => {
            el.onchange = async () => {
                const file = el.files && el.files[0];
                if (file) await processImportedFile(file);
                el.value = '';
            };
        });
        bind('editor-image-input', el => {
            el.onchange = async () => {
                const file = el.files && el.files[0];
                if (file) {
                    try {
                        const url = await processImageFile(file);
                        insertImageAtCursor(url);
                    } catch (_) {
                        showToast('Could not read that image');
                    }
                }
                el.value = '';
            };
        });

        // 6. Drag-and-drop onto Library Container (Batch Import)
        const libraryContainer = document.querySelector('.library-container');
        if (libraryContainer) {
            libraryContainer.addEventListener('dragover', (e) => {
                if (e.dataTransfer && e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    libraryContainer.classList.add('drag-over');
                }
            });
            libraryContainer.addEventListener('dragleave', (e) => {
                if (!libraryContainer.contains(e.relatedTarget)) {
                    libraryContainer.classList.remove('drag-over');
                }
            });
            libraryContainer.addEventListener('drop', async (e) => {
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                    e.preventDefault();
                    libraryContainer.classList.remove('drag-over');
                    for (const file of Array.from(e.dataTransfer.files)) {
                        await processImportedFile(file);
                    }
                }
            });
        }

        // 7. Image and Table Drag-and-Drop / Paste in Editor and Reader
        if (dom.textInput) {
            dom.textInput.addEventListener('paste', async event => {
                const tableBlock = tableHtmlToBlock(event.clipboardData.getData('text/html'));
                const imageFile = imageFileFromTransfer(event.clipboardData);
                const imageUrl = imageUrlFromTransfer(event.clipboardData);
                if (imageFile) {
                    event.preventDefault();
                    try {
                        const url = await processImageFile(imageFile);
                        insertImageInEditor(makeImageMarker(url));
                    } catch (_) {
                        showToast('Could not read image');
                    }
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
            dom.textInput.addEventListener('drop', async event => {
                const file = imageFileFromTransfer(event.dataTransfer);
                const url = imageUrlFromTransfer(event.dataTransfer);
                if (!file && !url) return;
                event.preventDefault();
                try {
                    const imgUrl = file ? await processImageFile(file) : url;
                    insertImageInEditor(makeImageMarker(imgUrl));
                } catch (_) {
                    showToast('Could not read image');
                }
            });
        }

        // Global Paste Listener (ensures pasting images in reading mode always works)
        window.addEventListener('paste', async (event) => {
            const activeEl = document.activeElement;
            const isTextEditor = activeEl && (activeEl.id === 'text-input' || activeEl.id === 'inline-editor');
            const isOtherInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') && !isTextEditor;
            if (isOtherInput) return;

            const file = imageFileFromTransfer(event.clipboardData);
            const url = imageUrlFromTransfer(event.clipboardData);
            if (!file && !url) return;

            // If reading screen is active:
            if (dom.screens && dom.screens.reading && dom.screens.reading.classList.contains('active')) {
                event.preventDefault();
                if (!dom.textInput) return;
                try {
                    const imgUrl = file ? await processImageFile(file) : url;
                    const marker = makeImageMarker(imgUrl);
                    recordHistory(dom.textInput.value, true);
                    dom.textInput.value = `${dom.textInput.value.trimEnd()}\n\n${marker}\n`;
                    selectedImageMarker = marker;
                    recordHistory(dom.textInput.value, true);
                    saveDocument(true);
                    updateReaderContent();
                    showToast('Image pasted into lesson — drag it to reposition');
                } catch (_) {
                    showToast('Could not paste image');
                }
            }
        });

        if (dom.scrollContainer) {
            dom.scrollContainer.addEventListener('dragover', event => {
                // Only intercept image-related drags
                const types = event.dataTransfer ? Array.from(event.dataTransfer.types) : [];
                const isImageDrag = types.includes('application/x-studyflow-image') ||
                                    types.includes('Files') ||
                                    types.includes('text/uri-list') ||
                                    types.includes('text/html');
                if (!isImageDrag) return;
                event.preventDefault();
                dom.scrollContainer.classList.add('image-drag-over');
                event.dataTransfer.dropEffect = types.includes('application/x-studyflow-image') ? 'move' : 'copy';
                const bounds = dom.scrollContainer.getBoundingClientRect();
                if (event.clientY < bounds.top + 85) dom.scrollContainer.scrollTop -= 18;
                if (event.clientY > bounds.bottom - 85) dom.scrollContainer.scrollTop += 18;
                // Highlight drop target
                const container = document.getElementById('reader-body-content') || dom.readerContent;
                if (container) container.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
                const overEl = document.elementFromPoint(event.clientX, event.clientY);
                const nearestEl = overEl ? overEl.closest('[data-raw], [data-image-marker], .reader-image, p, h1, h2, h3, .quiz-card') : null;
                if (nearestEl) nearestEl.classList.add('drop-target');
            });

            dom.scrollContainer.addEventListener('dragleave', event => {
                if (!dom.scrollContainer.contains(event.relatedTarget)) {
                    dom.scrollContainer.classList.remove('image-drag-over');
                    const container = document.getElementById('reader-body-content') || dom.readerContent;
                    if (container) {
                        container.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
                    }
                }
            });

            dom.scrollContainer.addEventListener('drop', async event => {
                event.preventDefault();
                dom.scrollContainer.classList.remove('image-drag-over');
                const container = document.getElementById('reader-body-content') || dom.readerContent;
                if (container) {
                    container.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
                }
                if (!dom.textInput) return;

                const movedMarker = event.dataTransfer.getData('application/x-studyflow-image') || (event.dataTransfer.getData('text/plain') && event.dataTransfer.getData('text/plain').startsWith('[[IMAGE|') ? event.dataTransfer.getData('text/plain') : '');
                const url = imageUrlFromTransfer(event.dataTransfer);
                const imageFile = imageFileFromTransfer(event.dataTransfer);

                if (!movedMarker && !url && !imageFile) return;

                if (movedMarker) {
                    recordHistory(dom.textInput.value, true);
                    dom.textInput.value = dom.textInput.value.replace(movedMarker, '').replace(/\n{3,}/g, '\n\n');
                    placeImageMarker(movedMarker, event);
                    saveDocument(true);
                    updateReaderContent();
                    showToast('Image repositioned');
                } else {
                    try {
                        const imgUrl = imageFile ? await processImageFile(imageFile) : url;
                        const marker = makeImageMarker(imgUrl);
                        placeImageMarker(marker, event);
                        selectedImageMarker = marker;
                        saveDocument(true);
                        updateReaderContent();
                        showToast('Image placed — click it to resize or change shape');
                    } catch (_) {
                        showToast('Could not process dropped image');
                    }
                }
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

        // 8. Student Learning Level Copy feature
        bind('create-level-copy-btn', el => {
            el.onclick = async () => {
                const levelSelect = document.getElementById('learning-level-select');
                const level = levelSelect ? levelSelect.value : 'class6';
                if (level === 'original') { showToast('You are already viewing the original lesson'); return; }
                if (!dom.textInput || !dom.textInput.value.trim()) { showToast('Add lesson content first'); return; }
                const config = LEARNING_LEVELS[level];
                if (!config) return;
                try {
                    await saveDocument(true);
                    const name = `${(dom.docTitleInput && dom.docTitleInput.value) || 'Untitled'} — ${config.label}`;
                    const content = makeLevelCopy(dom.textInput.value, level);
                    await addItem({
                        name, content, whiteboard: null, type: 'file', parentId: state.currentFolderId || 'root',
                        classLevel: config.label, subject: (document.getElementById('doc-subject') ? document.getElementById('doc-subject').value : 'General'),
                        chapter: (document.getElementById('doc-chapter') ? document.getElementById('doc-chapter').value : ''),
                        topic: (document.getElementById('doc-topic') ? document.getElementById('doc-topic').value : ''),
                        learningLevel: level, sourceDocumentId: state.currentDocId
                    });
                    showToast(`${config.label} copy saved in library`);
                } catch (error) {
                    console.error('Level copy failed:', error);
                    showToast('Could not create level copy');
                }
            };
        });

        // 9. Edit Document button in Reading Mode Toolbar
        bind('inline-edit-btn', el => {
            el.onclick = () => {
                switchScreen('editor');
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
                        const readerContent = document.getElementById('reader-content');
                        if (readerContent) readerContent.style.display = 'block';
                        if (editBtn) {
                            editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
                        }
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

        // 10. Teacher & School Profile Modal bindings
        bind('branding-profile-btn', el => {
            el.onclick = () => {
                const tm = document.getElementById('home-tools-menu');
                if (tm) tm.classList.add('hidden');
                openBrandingModal();
            };
        });
        bind('brand-logo-file-input', el => {
            el.onchange = async () => {
                const file = el.files && el.files[0];
                if (file) {
                    try {
                        const downscaled = await downscaleImage(file, 256, 0.85);
                        const urlInput = document.getElementById('brand-logo-url');
                        if (urlInput) urlInput.value = downscaled;
                        updateBrandLogoPreviewUI(downscaled);
                        showToast('Logo image optimized & loaded');
                    } catch (err) {
                        showToast('Could not process logo image');
                    }
                }
            };
        });
        bind('brand-logo-url', el => {
            el.oninput = () => { updateBrandLogoPreviewUI(el.value); };
        });
        bind('brand-logo-clear-btn', el => {
            el.onclick = () => {
                const urlInput = document.getElementById('brand-logo-url');
                const fileInput = document.getElementById('brand-logo-file-input');
                if (urlInput) urlInput.value = '';
                if (fileInput) fileInput.value = '';
                updateBrandLogoPreviewUI('');
                showToast('Logo removed');
            };
        });
        bind('branding-save-btn', el => {
            el.onclick = async () => {
                const profile = {
                    teacherName: document.getElementById('brand-teacher-name').value.trim(),
                    schoolName: document.getElementById('brand-school-name').value.trim(),
                    titleRole: document.getElementById('brand-title-role').value.trim(),
                    academicYear: document.getElementById('brand-academic-year').value.trim(),
                    tagline: document.getElementById('brand-tagline').value.trim(),
                    logoUrl: document.getElementById('brand-logo-url').value.trim()
                };
                await setBrandingProfile(profile);
                closeModal('branding-modal');
                renderReaderBranding();
                showToast('Teacher & School profile saved!');
            };
        });

        // 11. Home Page Studio Tools & Settings Dropdown Menu
        const toolsBtn = document.getElementById('home-tools-btn');
        const toolsMenu = document.getElementById('home-tools-menu');
        if (toolsBtn && toolsMenu) {
            toolsBtn.onclick = (e) => {
                e.stopPropagation();
                const isHidden = toolsMenu.classList.contains('hidden');
                toolsMenu.classList.toggle('hidden', !isHidden);
                toolsBtn.setAttribute('aria-expanded', String(isHidden));
            };
            document.addEventListener('click', (e) => {
                if (!toolsMenu.contains(e.target) && e.target !== toolsBtn) {
                    toolsMenu.classList.add('hidden');
                    toolsBtn.setAttribute('aria-expanded', 'false');
                }
            });
        }
        bind('bg-file-input', el => {
            el.onchange = (e) => {
                handleBgUpload(e);
                if (toolsMenu) toolsMenu.classList.add('hidden');
            };
        });
        bind('clear-bg-menu-btn', el => {
            el.onclick = () => {
                clearBackground();
                if (toolsMenu) toolsMenu.classList.add('hidden');
            };
        });

        // 12. Demo Lessons Loader
        bind('demo-lessons-btn', el => {
            el.onclick = async () => {
                if (toolsMenu) toolsMenu.classList.add('hidden');
                if (!confirm('Load sample interactive lessons (Science, Math & Physics) into your library?')) return;
                await seedDemoLessons();
                loadLibrary();
                showToast('Demo lessons loaded!');
            };
        });

        // 12. Metadata Properties Modal bindings
        bind('editor-meta-btn', el => { el.onclick = () => openMetadataModal(state.currentDocId); });
        bind('meta-save-btn', el => {
            el.onclick = async () => {
                if (!editingMetaDocId) return;
                const meta = {
                    name: document.getElementById('meta-title-input').value.trim(),
                    classLevel: document.getElementById('meta-class-input').value.trim(),
                    subject: document.getElementById('meta-subject-input').value.trim(),
                    chapter: document.getElementById('meta-chapter-input').value.trim(),
                    topic: document.getElementById('meta-topic-input').value.trim(),
                    tags: document.getElementById('meta-tags-input').value.split(',').map(t => t.trim()).filter(Boolean),
                    isFavorite: document.getElementById('meta-fav-toggle').checked
                };
                await updateDocMetadata(editingMetaDocId, meta);
                closeModal('meta-modal');
                loadLibrary();
                showToast('Lesson properties updated');
            };
        });

        document.querySelectorAll('.modal-close-btn').forEach(btn => {
            btn.onclick = () => {
                const modalId = btn.dataset.modal;
                if (modalId) closeModal(modalId);
            };
        });

        // 13. Export Suite Modal bindings
        bind('export-suite-btn', el => { el.onclick = openExportModal; });
        bind('export-pdf-btn', el => { el.onclick = () => exportDocument('pdf-notes'); });
        bind('export-worksheet-btn', el => { el.onclick = () => exportDocument('worksheet'); });
        bind('export-standalone-html-btn', el => { el.onclick = () => exportDocument('standalone-html'); });
        bind('export-raw-txt-btn', el => { el.onclick = () => exportDocument('raw-txt'); });

        // 14. Editor Formatting Tools
        document.querySelectorAll('[data-editor-wrap]').forEach(button => {
            button.onclick = () => insertEditorFormatting('', button.dataset.editorWrap);
        });
        document.querySelectorAll('[data-editor-prefix]').forEach(button => {
            button.onclick = () => insertEditorFormatting(button.dataset.editorPrefix);
        });
        bind('insert-table-btn', el => {
            el.onclick = () => insertTextAtCursor(dom.textInput, '\n[[TABLE]]\nTopic\tConcept\tFormula / Details\nOptics\tRefraction\tn = sin(i) / sin(r)\n[[/TABLE]]\n');
        });
        bind('insert-image-url-editor-btn', el => {
            el.onclick = () => {
                const url = prompt('Paste a direct image URL (https://…):');
                if (url && /^(https?:|data:image\/)/i.test(url.trim())) insertImageInEditor(makeImageMarker(url.trim()));
            };
        });
        bind('insert-math-btn', el => {
            el.onclick = () => {
                insertTextAtCursor(dom.textInput, '\n\\[ x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} \\]\n');
                showToast('Formula inserted');
            };
        });
        bind('insert-quiz-btn', el => {
            el.onclick = () => {
                const type = prompt('Quiz type: 1 = Multiple choice, 2 = True/False, 3 = Short answer', '1');
                const question = prompt('Question:', 'Write your question here');
                if (!question) return;
                let block = `\n[[QUIZ]]\nQ: ${question}\n`;
                if (type === '1') {
                    const options = ['A', 'B', 'C', 'D'].map(letter => prompt(`Option ${letter}:`, letter === 'A' ? 'Correct option' : 'Option text'));
                    if (options.some(option => option === null)) return;
                    block += options.map((option, index) => `${String.fromCharCode(65 + index)}) ${option}`).join('\n') + '\n';
                } else if (type === '2') {
                    block += 'A) True\nB) False\n';
                }
                const answer = prompt('Answer to reveal:', type === '2' ? 'True' : 'Write the answer here');
                if (answer === null) return;
                insertTextAtCursor(dom.textInput, `${block}A: ${answer}\n[[/QUIZ]]\n`);
                showToast('Quiz question added');
            };
        });

        // 15. Whiteboard Panel & Classroom Presentation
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
                el.textContent = whiteboard.eraser ? 'Large Eraser' : 'Eraser';
            };
        });
        bind('whiteboard-clear-btn', el => {
            el.onclick = () => {
                if (!whiteboard.context || !confirm('Clear lesson whiteboard?')) return;
                whiteboard.context.clearRect(0, 0, whiteboard.canvas.width, whiteboard.canvas.height);
                saveWhiteboard();
            };
        });

        // Classroom Pointer Tracking
        document.addEventListener('mousemove', event => {
            if (!classroom.active || !classroom.pointer) return;
            const pointer = document.getElementById('classroom-pointer');
            if (pointer) { pointer.style.left = `${event.clientX}px`; pointer.style.top = `${event.clientY}px`; }
        });

        bind('classroom-mode-btn', el => { el.onclick = () => setClassroomMode(!classroom.active); });
        bind('classroom-prev-btn', el => { el.onclick = () => goToClassroomSection(-1); });
        bind('classroom-next-btn', el => { el.onclick = () => goToClassroomSection(1); });
        bind('classroom-pointer-btn', el => { el.onclick = () => setClassroomPointer(!classroom.pointer); });
        bind('classroom-exit-btn', el => { el.onclick = () => setClassroomMode(false); });

        // Quiz and Interactive Reader Events
        if (dom.readerContent) {
            dom.readerContent.addEventListener('click', event => {
                const option = event.target.closest('.quiz-option');
                if (option) {
                    option.parentElement.querySelectorAll('.quiz-option').forEach(b => b.classList.remove('selected'));
                    option.classList.add('selected');
                    return;
                }
                const reveal = event.target.closest('.quiz-reveal-btn');
                if (reveal) {
                    const answer = reveal.parentElement.querySelector('.quiz-answer');
                    if (answer) {
                        const visible = !answer.hidden;
                        answer.hidden = visible;
                        reveal.textContent = visible ? 'Reveal answer' : 'Hide answer';
                    }
                    return;
                }
            });
        }

        // Textarea Input History Recording
        if (dom.textInput) {
            dom.textInput.addEventListener('input', () => {
                recordHistory(dom.textInput.value, false);
            });
        }

        // Selection & Clipboard
        if (dom.scrollContainer) {
            dom.scrollContainer.onmouseup = (e) => {
                if (e.button !== 0) return;
                setTimeout(() => {
                    const sel = window.getSelection();
                    const text = sel ? sel.toString().trim() : '';
                    if (text && sel.rangeCount > 0) {
                        const range = sel.getRangeAt(0);
                        const rect = range.getBoundingClientRect();
                        if (rect && rect.width > 0) {
                            showSelectionMenu(rect, text);
                        }
                    } else {
                        if (!state.selectionMenu || !state.selectionMenu.matches(':hover')) {
                            hideSelectionMenu();
                        }
                    }
                }, 20);
            };
            dom.scrollContainer.addEventListener('touchend', () => {
                setTimeout(() => {
                    const sel = window.getSelection();
                    const text = sel ? sel.toString().trim() : '';
                    if (text && sel.rangeCount > 0) {
                        const rect = sel.getRangeAt(0).getBoundingClientRect();
                        if (rect && rect.width > 0) {
                            showSelectionMenu(rect, text);
                        }
                    }
                }, 80);
            });
            dom.scrollContainer.addEventListener('scroll', () => {
                if (state.currentDocId && dom.screens.reading.classList.contains('active')) {
                    setDocProgress(state.currentDocId, dom.scrollContainer.scrollTop);
                }
            }, { passive: true });
        }

        // Basic Navigation Buttons
        bind('read-back-editor-btn', el => { el.onclick = () => switchScreen('editor'); });
        bind('read-go-library-btn', el => { el.onclick = () => { state.navStack = ['library']; switchScreen('library'); loadLibrary(); }; });
        bind('back-to-library', el => { el.onclick = () => goBack(); });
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
        bind('save-doc-btn', el => { el.onclick = () => saveDocument(false); });
        bind('new-doc-btn', el => {
            el.onclick = () => {
                state.currentDocId = null;
                if (dom.docTitleInput) dom.docTitleInput.value = '';
                if (dom.textInput) dom.textInput.value = '';
                initDocHistory('new_' + Date.now(), '');
                const cInput = document.getElementById('doc-class');
                const sInput = document.getElementById('doc-subject');
                const chInput = document.getElementById('doc-chapter');
                const tInput = document.getElementById('doc-topic');
                if (cInput) cInput.value = selectedClassFilter || '';
                if (sInput) sInput.value = selectedSubjectFilter || '';
                if (chInput) chInput.value = '';
                if (tInput) tInput.value = '';
                state.whiteboardData = null;
                state.navStack = ['library'];
                switchScreen('editor');
            };
        });
        bind('new-folder-btn', el => {
            el.onclick = async () => {
                const name = prompt('Folder Name:');
                if (name) { await addItem({ name, type: 'folder', parentId: state.currentFolderId }); loadLibrary(); }
            };
        });
        bind('connect-fs-btn', el => {
            el.onclick = () => {
                // Close the dropdown first (sync, no awaits)
                const tm = document.getElementById('home-tools-menu');
                if (tm) tm.classList.add('hidden');
                // pickAndConnect calls showDirectoryPicker as its very first await —
                // this must stay a non-async call so the browser user-gesture token
                // is still valid when showDirectoryPicker fires
                if (SF.sync && typeof SF.sync.pickAndConnect === 'function') {
                    SF.sync.pickAndConnect(loadLibrary);
                }
            };
        });
        bind('backup-library-btn', el => {
            el.onclick = () => {
                const tm = document.getElementById('home-tools-menu');
                if (tm) tm.classList.add('hidden');
                downloadLibraryBackup();
            };
        });
        bind('restore-library-input', el => {
            el.onchange = () => {
                const file = el.files && el.files[0];
                if (file) restoreLibraryBackup(file);
                el.value = '';
            };
        });
        bind('download-doc-btn', el => { el.onclick = () => exportDocument('raw-txt'); });
        bind('fullscreen-btn', el => {
            el.onclick = () => {
                if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
                else document.exitFullscreen().catch(() => {});
            };
        });

        // Batch selection tools
        bind('library-select-btn', el => {
            el.onclick = () => {
                librarySelectionMode = !librarySelectionMode;
                if (!librarySelectionMode) selectedLibraryFileIds.clear();
                loadLibrary();
            };
        });
        bind('library-batch-download-btn', el => { el.onclick = downloadSelectedLibraryFiles; });
        bind('library-batch-delete-btn', el => { el.onclick = deleteSelectedLibraryFiles; });

        // Tab switching in reader toolbar
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.onclick = () => {
                const target = btn.dataset.tab;
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
                btn.classList.add('active');
                const pane = document.getElementById(`tab-${target}`);
                if (pane) pane.classList.add('active');
            };
        });

        // Reader header button shares the established whiteboard lifecycle.
        bind('toggle-whiteboard-btn', el => { el.onclick = () => toggleWhiteboard(); });

        bind('toggle-focus-btn', el => {
            el.onclick = () => {
                state.isFocusMode = !state.isFocusMode;
                dom.body.classList.toggle('focus-mode', state.isFocusMode);
            };
        });

        // Quick offline lesson tools in Reader
        bind('lesson-overview-btn', el => {
            el.onclick = () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                if (dom.textInput.value.trimStart().startsWith('## Lesson Overview')) {
                    showToast('Lesson overview heading already exists');
                    return;
                }
                recordHistory(dom.textInput.value, true);
                dom.textInput.value = '## Lesson Overview\n\n' + dom.textInput.value;
                recordHistory(dom.textInput.value, true);
                saveDocument(true);
                updateReaderContent();
                showToast('Lesson overview heading added');
            };
        });
        bind('normalize-formatting-btn', el => {
            el.onclick = () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                const normalized = dom.textInput.value
                    .replace(/\r\n?/g, '\n')
                    .split('\n').map(line => line.trimEnd()).join('\n')
                    .replace(/\n{3,}/g, '\n\n')
                    .trim();
                if (normalized === dom.textInput.value) {
                    showToast('Text formatting is already normalized');
                    return;
                }
                recordHistory(dom.textInput.value, true);
                dom.textInput.value = normalized;
                recordHistory(dom.textInput.value, true);
                saveDocument(true);
                updateReaderContent();
                showToast('Formatting normalized');
            };
        });
        bind('add-practice-template-btn', el => {
            el.onclick = () => {
                if (!dom.textInput || !dom.textInput.value.trim()) return;
                recordHistory(dom.textInput.value, true);
                dom.textInput.value = dom.textInput.value + '\n\n[[QUIZ]]\nQ: Explain the primary principle covered in this lesson.\nA) State definition clearly\nB) Verify with formula\nA: A) State definition clearly\n[[/QUIZ]]\n';
                recordHistory(dom.textInput.value, true);
                saveDocument(true);
                updateReaderContent();
                showToast('Practice question template added');
            };
        });

        // Keyboard Shortcuts
        window.onkeydown = (e) => {
            const isCtrl = e.ctrlKey || e.metaKey;

            // Global Undo / Redo Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
            if (isCtrl) {
                if (e.key === 'z' || e.key === 'Z') {
                    if (!e.shiftKey) {
                        e.preventDefault();
                        undo();
                        return;
                    } else {
                        e.preventDefault();
                        redo();
                        return;
                    }
                } else if (e.key === 'y' || e.key === 'Y') {
                    e.preventDefault();
                    redo();
                    return;
                }
            }

            if (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && e.target.type === 'text')) return;
            if (classroom.active) {
                if (e.key === 'ArrowLeft') { e.preventDefault(); goToClassroomSection(-1); return; }
                if (e.key === 'ArrowRight') { e.preventDefault(); goToClassroomSection(1); return; }
                if (e.key.toLowerCase() === 'l') { e.preventDefault(); setClassroomPointer(!classroom.pointer); return; }
                if (e.key === 'Escape') { e.preventDefault(); setClassroomMode(false); return; }
            }
            if (e.key.toLowerCase() === 'p' && dom.screens.reading.classList.contains('active')) {
                e.preventDefault();
                setClassroomMode(!classroom.active);
                return;
            }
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
            if (e.key === 'Escape' && state.isFocusMode) {
                state.isFocusMode = false;
                dom.body.classList.remove('focus-mode');
            }
            if (e.key === 'f' || e.key === 'F') {
                if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
                else document.exitFullscreen().catch(() => {});
            }
        };
    }

    SF.ui = {
        switchScreen,
        goBack,
        loadLibrary,
        renderItem,
        renderSearchResults,
        deleteItem,
        updateBreadcrumb,
        handleBgUpload,
        applyBackground,
        clearBackground,
        updateReaderContent,
        generateOutline,
        renderHighlights,
        openDocument,
        saveDocument,
        exportDocument,
        openMetadataModal,
        openBrandingModal,
        openExportModal,
        initUIEvents,
        undo,
        redo,
        recordHistory,
        initDocHistory
    };

})(window.SF = window.SF || {});
