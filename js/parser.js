(function (SF) {
    'use strict';
    const { state, dom } = SF.utils;
    const { getHighlights } = SF.storage;

    // Helper to safely store raw text in HTML attributes without breaking them
    function escapeAttr(str) {
        return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function escapeHtml(str) {
        return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function parseTableBlock(block) {
        const rows = block.trim().split('\n').filter(Boolean).map(row => row.split('\t'));
        if (!rows.length) return '';
        const cells = (row, tag) => row.map(cell => `<${tag}>${renderInline(cell)}</${tag}>`).join('');
        const head = `<thead><tr>${cells(rows[0], 'th')}</tr></thead>`;
        const body = rows.slice(1).map(row => `<tr>${cells(row, 'td')}</tr>`).join('');
        return `<div class="table-wrap"><table class="study-table">${head}<tbody>${body}</tbody></table></div>`;
    }

    function renderInline(value) {
        return escapeHtml(value)
            .replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\[u\](.*?)\[\/u\]/gi, '<u>$1</u>')
            .replace(/\[c=([^\]]+)\](.*?)\[\/c\]/gi, '<span style="color:$1">$2</span>');
    }

    function parseImageMarker(marker) {
        const match = marker.match(/^\[\[IMAGE\|([^|]+)\|(\d+)\|(rounded|square|circle|hexagon|star|transparent|emoji)\]\]$/);
        if (!match) return '';
        const [, src, width, shape] = match;
        return `<figure class="reader-image ${shape}" draggable="true" data-image-marker="${escapeAttr(marker)}" title="Drag to move. Click for controls."><img src="${escapeAttr(src)}" alt="Study note image" style="width:${Math.min(1000, Math.max(120, Number(width)))}px"><figcaption><span>Drag to place between paragraphs</span><span class="image-inline-controls" aria-label="Image controls"><button type="button" data-image-action="smaller" title="Make smaller">−</button><button type="button" data-image-action="larger" title="Make larger">+</button><button type="button" data-image-action="shape" title="Change shape">◯</button></span></figcaption></figure>`;
    }

    function parseQuizBlock(block) {
        const lines = block.trim().split('\n').map(line => line.trim()).filter(Boolean);
        const question = (lines.find(line => line.startsWith('Q:')) || 'Q: Question').slice(2).trim();
        const answer = (lines.find(line => line.startsWith('A:')) || 'A: Answer').slice(2).trim();
        const options = lines.filter(line => /^[A-D]\)/.test(line));
        return `<section class="quiz-card"><div class="quiz-label">Practice question</div><div class="quiz-question">${escapeHtml(question)}</div>${options.length ? `<div class="quiz-options">${options.map(option => `<button type="button" class="quiz-option">${escapeHtml(option)}</button>`).join('')}</div>` : ''}<button type="button" class="btn secondary-btn quiz-reveal-btn">Reveal answer</button><div class="quiz-answer" hidden><strong>Answer:</strong> ${escapeHtml(answer)}</div></section>`;
    }

    function convertMarkdownTables(text, specialBlocks) {
        const lines = text.split('\n');
        const divider = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
        const cells = line => {
            const trimmed = line.trim().replace(/^\||\|$/g, '');
            return trimmed.split('|').map(cell => cell.trim().replace(/\\\|/g, '|'));
        };
        const output = [];
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes('|') && divider.test(lines[i + 1] || '')) {
                const rows = [cells(lines[i])];
                i += 2;
                while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
                    rows.push(cells(lines[i]));
                    i++;
                }
                i--;
                specialBlocks.push(parseTableBlock(rows.map(row => row.join('\t')).join('\n')));
                output.push(`__SPECIAL_BLOCK_${specialBlocks.length - 1}__`);
            } else {
                output.push(lines[i]);
            }
        }
        return output.join('\n');
    }

    function isAnswerLine(line) {
        return /^(?:\*\*)?[a-z]\.(?:\*\*)?\s+/i.test(line) || /^\*\*(?:given|using formula):?\*\*/i.test(line);
    }

    // =====================================================================
    // Formatting auto-fix
    // =====================================================================

    const MARKER_SRC = '\\(?(?:\\d{1,3}|[ivxIVX]{1,4}|[A-Za-z])[\\)\\.]';
    const LINE_START_MARKER_RE = new RegExp(`^(\\s*)(${MARKER_SRC})(?=[A-Za-z])`);
    const MARKER_TIGHT_SPACE_RE = new RegExp(`(${MARKER_SRC})(?=[A-Za-z])`, 'g');
    const OPTION_LABEL_START_RE = /^(\(?[A-Ea-e][\)\.]\s|\(?[ivxIVX]{1,4}[\)\.]\s)/;

    function fixLineStartSpacing(line) {
        return line.replace(LINE_START_MARKER_RE, '$1$2 ');
    }

    function ensureSpaceAfterMarkers(line) {
        return line.split('\n').map(seg => seg.replace(MARKER_TIGHT_SPACE_RE, '$1 ')).join('\n');
    }

    function normalizeFormatting(line) {
        let out = fixLineStartSpacing(line);
        out = ensureSpaceAfterMarkers(out);
        return out;
    }

    // =====================================================================
    // ADVANCED Auto-heading / Auto-question detection engine
    // =====================================================================

    const QUESTION_PHRASES = [
        'give reason', 'give a reason', 'give reasons', 
        'fill in the blank', 'fill in the blanks', 'fill in the missing',
        'true or false', 'true / false', 't/f',
        'choose the correct', 'choose the best', 'select the correct',
        'multiple choice', 'match the following', 'match these',
        'write short note', 'write a short note', 'write notes on',
        'calculate the', 'find the value', 'determine the',
        'state whether', 'justify your answer', 'explain briefly',
        'differentiate between', 'distinguish between', 'compare and contrast',
        'what is', 'how does', 'why does', 'describe the', 'based on the'
    ];

    const QUESTION_START_WORDS = [
        'what', 'how', 'why', 'who', 'whom', 'whose', 'which', 'when', 'where',
        'define', 'explain', 'describe', 'discuss', 'differentiate', 'distinguish',
        'compare', 'contrast', 'justify', 'illustrate', 'outline', 'state', 'give',
        'list', 'mention', 'write', 'name', 'identify', 'enumerate', 'elaborate',
        'analyze', 'analyse', 'evaluate', 'prove', 'derive', 'calculate', 'solve',
        'find', 'determine', 'show', 'draw', 'label', 'match', 'fill', 'choose',
        'select', 'complete', 'arrange', 'classify', 'convert', 'account', 'verify',
        'establish', 'deduce', 'infer', 'predict', 'comment', 'support', 'summarize',
        'summarise', 'suggest', 'reason', 'assert', 'interpret', 'sketch', 'trace',
        'tabulate', 'categorize', 'categorise', 'note', 'observe', 'recall', 'translate',
        'tick', 'underline', 'correct'
    ];
    
    const QUESTION_START_RE = new RegExp(`^(${QUESTION_START_WORDS.join('|')})\\b`, 'i');
    const NUMBERED_Q_RE = /^(q\.?\s*\d+|question\s*\d+|ques\.?\s*\d+)\b/i;
    const LIST_MARKER_RE = /^[\(\[]?[a-zA-Z0-9]{1,4}[\)\.\]]\s*/;
    const SECTION_WORD_RE = /^(chapter|unit|topic|lesson|section|part|module|exercise)\b/i;

    function classifyLine(trimmed, useHeadings, useQuestions) {
        const mdHeadingMatch = trimmed.match(/^(#{1,6})\s*(.*)/);
        if (mdHeadingMatch) return { type: 'md-heading', level: mdHeadingMatch[1].length, text: mdHeadingMatch[2] };

        const words = trimmed.split(/\s+/).filter(Boolean);
        const wordCount = words.length;
        const endsWithQMark = trimmed.endsWith('?');
        const endsWithTerminal = /[.!?]$/.test(trimmed);
        const startsBracket = /^[\({]/.test(trimmed);
        const startsCapital = /^[A-Z0-9]/.test(startsBracket ? trimmed.slice(1) : trimmed);
        const isOptionLabel = OPTION_LABEL_START_RE.test(trimmed);
        const lowerTrimmed = trimmed.toLowerCase();

        if (useQuestions && !isOptionLabel) {
            const stripped = trimmed.replace(LIST_MARKER_RE, '').trim();
            if (endsWithQMark) return { type: 'question' };
            if (NUMBERED_Q_RE.test(trimmed)) return { type: 'question' };
            
            const hasQuestionPhrase = QUESTION_PHRASES.some(phrase => lowerTrimmed.includes(phrase));
            if (hasQuestionPhrase && wordCount <= 40) return { type: 'question' };

            const isCommandQuestion = wordCount <= 40 && (QUESTION_START_RE.test(trimmed) || QUESTION_START_RE.test(stripped));
            if (isCommandQuestion) return { type: 'question' };
        }

        if (useHeadings && !endsWithQMark && !isOptionLabel) {
            if (trimmed.length > 2 && trimmed.length < 150 && trimmed.startsWith('**') && trimmed.endsWith('**')) return { type: 'heading' };
            if (wordCount <= 15 && SECTION_WORD_RE.test(trimmed)) return { type: 'heading' };
            if (wordCount <= 12 && !endsWithTerminal && startsCapital && trimmed.endsWith(':')) return { type: 'heading' };
            if (wordCount <= 10 && trimmed.length < 80 && !endsWithTerminal && startsCapital && !/[,;]$/.test(trimmed)) {
                const capWords = words.filter(w => /^[A-Z0-9($"'“]/.test(w)).length;
                if (capWords / wordCount >= 0.8) return { type: 'heading' };
            }
        }

        return { type: 'paragraph' };
    }

    // =====================================================================
    // HTML Generation & Rendering
    // =====================================================================

    function parseContent(text) {
        const headingToggleEl = document.getElementById('auto-heading-toggle');
        const questionToggleEl = document.getElementById('auto-question-toggle');
        const useHeadings = headingToggleEl ? headingToggleEl.checked : true;
        const useQuestions = questionToggleEl ? questionToggleEl.checked : true;

        // Extract saved table blocks and image blocks before line-based formatting.
        const specialBlocks = [];
        let specialProcessed = text.replace(/\[\[TABLE\]\]\n([\s\S]*?)\n\[\[\/TABLE\]\]/g, (match, tableData) => {
            specialBlocks.push(parseTableBlock(tableData));
            return `__SPECIAL_BLOCK_${specialBlocks.length - 1}__`;
        }).replace(/^\[\[IMAGE\|[^\n]+\]\]$/gm, match => {
            specialBlocks.push(parseImageMarker(match));
            return `__SPECIAL_BLOCK_${specialBlocks.length - 1}__`;
        }).replace(/\[\[QUIZ\]\]\n([\s\S]*?)\n\[\[\/QUIZ\]\]/g, (match, quizData) => {
            specialBlocks.push(parseQuizBlock(quizData));
            return `__SPECIAL_BLOCK_${specialBlocks.length - 1}__`;
        });
        specialProcessed = convertMarkdownTables(specialProcessed, specialBlocks);

        // Extract LaTeX first to protect it
        const latexBlocks = [];
        let processed = specialProcessed.replace(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\\\(.*?\\\)|(?<!\\)\$.*?(?<!\\)\$)/g, (match) => {
            latexBlocks.push(match);
            return `__LATEX_BLOCK_${latexBlocks.length - 1}__`;
        });
        
        // Split by exact lines so the editor maps 1-to-1 perfectly
        const lines = processed.split('\n');

        let html = lines.map(line => {
            const rawAttr = escapeAttr(line); // Store the EXACT original line for the inline editor
            
            let trimmed = line.trim();
            if (!trimmed) return '<br>';
            if (/^-{3,}$/.test(trimmed)) return '<hr class="lesson-divider">';

            if (trimmed.startsWith('__SPECIAL_BLOCK_') && trimmed.endsWith('__') && !trimmed.includes(' ')) return trimmed;

            if (trimmed.startsWith('__LATEX_BLOCK_') && trimmed.endsWith('__') && !trimmed.includes(' ')) {
                const idx = trimmed.match(/\d+/);
                const block = idx ? latexBlocks[parseInt(idx[0])] : null;
                if (block && (block.startsWith('$$') || block.startsWith('\\['))) return trimmed;
            }

            // Check for manual overrides
            let forceType = null;
            let cleanSeg = trimmed;
            if (cleanSeg.startsWith('[H] ')) { forceType = 'heading'; cleanSeg = cleanSeg.slice(4); }
            else if (cleanSeg.startsWith('[Q] ')) { forceType = 'question'; cleanSeg = cleanSeg.slice(4); }
            else if (cleanSeg.startsWith('[T] ')) { forceType = 'paragraph'; cleanSeg = cleanSeg.slice(4); }

            // Answer labels and calculation working are always normal lesson content,
            // never auto-headings.
            const answerLine = isAnswerLine(cleanSeg) || /__LATEX_BLOCK_\d+__/.test(cleanSeg);
            const result = forceType ? { type: forceType } : (answerLine ? { type: 'answer' } : classifyLine(cleanSeg, useHeadings, useQuestions));
            
            // Apply visual formatting ONLY to the display text, not the hidden data
            let displaySeg = (result.type === 'md-heading' ? result.text : cleanSeg);
            displaySeg = normalizeFormatting(displaySeg);
            
            // Safe Markdown & Color Conversion
            displaySeg = renderInline(displaySeg);

            const currentHighlights = getHighlights(state.currentDocId);
            currentHighlights.forEach((h, i) => {
                displaySeg = displaySeg.replace(new RegExp(h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), `<mark class="user-highlight" id="hl-target-${i}">${h}</mark>`);
            });

            // Inject into HTML (Notice data-raw holds the safe, unformatted original text)
            if (result.type === 'md-heading') return `<h${result.level} class="detected-heading" data-raw="${rawAttr}">${displaySeg}</h${result.level}>`;
            if (result.type === 'heading') return `<h2 class="detected-heading" data-raw="${rawAttr}">${displaySeg}</h2>`;
            if (result.type === 'question') return `<span class="detected-question" data-raw="${rawAttr}">${displaySeg}</span>`;
            if (result.type === 'answer') return `<p class="lesson-answer" data-raw="${rawAttr}">${displaySeg}</p>`;
            return `<p data-raw="${rawAttr}">${displaySeg}</p>`;
            
        }).join('');

        latexBlocks.forEach((block, i) => html = html.split(`__LATEX_BLOCK_${i}__`).join(block));
        specialBlocks.forEach((block, i) => html = html.split(`__SPECIAL_BLOCK_${i}__`).join(block));
        return html;
    }

    function renderLaTeX() {
        if (typeof renderMathInElement === 'function' && dom.readerContent) {
            renderMathInElement(dom.readerContent, {
                delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }],
                throwOnError: false
            });
        }
    }

    SF.parser = { parseContent, renderLaTeX };

})(window.SF = window.SF || {});
