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
            .replace(/\[c=([^\]]+)\](.*?)\[\/c\]/gi, '<span style="color:$1">$2</span>')
            .replace(/==(?:(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\|)?([^=\n]+)==/g, (match, color, content) => {
                const bg = color ? color : 'var(--highlight-bg, #facc15)';
                const fg = '#0f172a';
                return `<mark class="user-inline-highlight" style="background-color:${bg};color:${fg};padding:0.1em 0.35em;border-radius:4px;">${content}</mark>`;
            });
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
        const plain = line.replace(/\*\*/g, '').trim();
        if (plain.endsWith('?') || /^(?:q\.?\s*\d+|question\s*\d+|ques\.?\s*\d+)\b/i.test(plain)) return false;
        const stripped = plain.replace(SUB_ITEM_RE, '').trim();
        if (QUESTION_START_RE.test(stripped) || QUESTION_PHRASES.some(p => plain.toLowerCase().includes(p) || stripped.toLowerCase().includes(p))) {
            return false;
        }
        return /^(?:ans\.?|answer:?|solution:?)\b/i.test(plain) || /^\*\*(?:given|using formula):?\*\*/i.test(line);
    }

    function isCalculationLabel(line) {
        const label = line.replace(/\*\*/g, '').trim().replace(/[,:]$/, '').toLowerCase();
        return ['given', 'we know that', 'now', 'therefore', 'solution', 'using formula', 'formula'].includes(label);
    }

    function isCalculationLine(line) {
        const plain = line.replace(/\*\*/g, '').trim();
        return /^(?:therefore|hence|so|answer|result)\b/i.test(plain) || /^[A-Za-z]\s*=/.test(plain) || /__LATEX_BLOCK_\d+__/.test(plain);
    }

    function normalizeChatGptMath(text) {
        // Some copied ChatGPT blocks lose the slash around display delimiters and
        // arrive as [ ...latex... ]. Restore only brackets that contain LaTeX.
        let normalized = text.replace(/^\[\s*\n([\s\S]*?)\n\s*\]$/gm, (match, formula) => {
            return /\\(?:frac|times|div|sqrt|sum|int|left|right|cdot|degree|mathrm|text|[a-zA-Z]+\{)/.test(formula) || /[A-Za-z0-9)]\s*=\s*[-+A-Za-z0-9.(]/.test(formula)
                ? `\\[\n${formula}\n\\]`
                : match;
        });
        // Protect complete display blocks before detecting standalone equations.
        const displayBlocks = [];
        normalized = normalized.replace(/\\\[[\s\S]*?\\\]/g, block => {
            displayBlocks.push(block);
            return `__DISPLAY_MATH_${displayBlocks.length - 1}__`;
        });
        // Render standalone calculation lines that ChatGPT supplies without any
        // $/\\( delimiters, e.g. F = \\frac{42 \\times 180}{100} + 32.
        normalized = normalized.replace(/^\s*((?:[A-Za-z]\s*=\s*)?[^\n]*\\(?:frac|times|div|sqrt|sum|int|cdot|pm|neq)\b[^\n]*)\s*$/gm, (match, formula) => {
            const trimmedFormula = formula.trim();
            if (trimmedFormula.startsWith('\\[') || trimmedFormula.startsWith('\\(') || trimmedFormula.startsWith('$')) return match;
            return `\\[${formula.trim()}\\]`;
        });
        displayBlocks.forEach((block, index) => { normalized = normalized.replace(`__DISPLAY_MATH_${index}__`, block); });
        return normalized;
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

    const EXAM_SECTION_START_RE = /^(group|section|part|set|unit|chapter|lesson|module|exercise|experiment|activity|practicum|paper|test)\b/i;
    const EXAM_CATEGORY_HEADING_RE = /^(very\s+short\s+answer|short\s+answer|long\s+answer|multiple\s+choice|objective\s+type|subjective\s+type|case\s+study|case\s+based|assertion\s*(&|and|-)?\s*reason|descriptive\s+questions?|practical\s+based|model\s+questions?|sample\s+questions?|general\s+instructions?|instructions?:)/i;
    const ATTEMPT_HEADING_RE = /^(attempt\s+(all|any\b|every)|answer\s+(all|any\b|the\s+following\s+groups?))/i;
    const MARKS_PATTERN_RE = /(?:\(\s*\d+\s*[x×*]\s*\d+\s*=\s*\d+[^)]*\)|\[\s*\d+\s*[x×*]\s*\d+\s*=\s*\d+[^\]]*\]|\(\s*\d+\s*(?:marks?|pts?|points?)\s*\)|\[\s*\d+\s*(?:marks?|pts?|points?)\s*\])/i;

    const QUESTION_PHRASES = [
        'give reason', 'give a reason', 'give reasons', 'give reasons for', 'give reasons why',
        'fill in the blank', 'fill in the blanks', 'fill in the missing',
        'true or false', 'true / false', 't/f',
        'tick the correct', 'tick the best', 'tick the alternative', 'tick (√)', 'tick (✓)',
        'choose the correct', 'choose the best', 'choose the alternative', 'select the correct', 'select the best',
        'multiple choice', 'match the following', 'match these', 'match column',
        'write short note', 'write a short note', 'write notes on',
        'calculate the', 'find the value', 'determine the', 'derive an expression', 'derive the formula',
        'state whether', 'justify your answer', 'explain briefly', 'explain why',
        'differentiate between', 'distinguish between', 'compare and contrast',
        'what is', 'how does', 'why does', 'describe the', 'based on the',
        'numerical problem', 'numerical problems', 'practice problems', 'short answer question', 'short answer questions',
        'answer the following', 'solve the following', 'state and explain', 'write the difference between',
        'prove that', 'show that'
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
    const SUB_ITEM_RE = /^(\([a-zA-Z0-9]{1,3}\)|[a-zA-Z0-9]{1,3}[\.\)])\s+/;
    const NUMERICAL_HEADING_RE = /^(\d+(\.\d+)*)\s+([A-Z][\w\s\-:]{2,80})$/;

    function classifyLine(trimmed, useHeadings, useQuestions) {
        // Explicit Markdown Headings (Gated strictly by useHeadings)
        if (useHeadings) {
            const mdHeadingMatch = trimmed.match(/^(#{1,6})\s*(.*)/);
            if (mdHeadingMatch) return { type: 'md-heading', level: mdHeadingMatch[1].length, text: mdHeadingMatch[2] };
        }

        const words = trimmed.split(/\s+/).filter(Boolean);
        const wordCount = words.length;
        const endsWithQMark = trimmed.endsWith('?');
        const endsWithTerminal = /[.!?]$/.test(trimmed);
        const startsBracket = /^[\({]/.test(trimmed);
        const startsCapital = /^[A-Z0-9]/.test(startsBracket ? trimmed.slice(1) : trimmed);
        const isOptionLabel = OPTION_LABEL_START_RE.test(trimmed);
        const lowerTrimmed = trimmed.toLowerCase();

        // 1. Major Exam & Structural Section Headings (e.g. "Group A: Tick (√) the best alternative... (3 x 1 = 3 Marks)")
        if (useHeadings && !endsWithQMark && !isOptionLabel) {
            // Group A, Section B, Part 1, Chapter 5, Unit 2
            if (EXAM_SECTION_START_RE.test(trimmed) && (wordCount <= 30 || MARKS_PATTERN_RE.test(trimmed) || trimmed.includes(':') || trimmed.includes('-'))) {
                return { type: 'heading' };
            }
            // Category headers like "Short Answer Questions (6 x 2 = 12 Marks)"
            if (EXAM_CATEGORY_HEADING_RE.test(trimmed) && wordCount <= 25) {
                return { type: 'heading' };
            }
            // Instructions like "Attempt all questions from Group A:"
            if (ATTEMPT_HEADING_RE.test(trimmed) && wordCount <= 25) {
                return { type: 'heading' };
            }
            // Standalone bold line
            if (trimmed.length > 2 && trimmed.length < 150 && trimmed.startsWith('**') && trimmed.endsWith('**')) {
                return { type: 'heading' };
            }
            // Numbered Section like 1.1 Introduction
            if (NUMERICAL_HEADING_RE.test(trimmed) && wordCount <= 12) {
                return { type: 'heading' };
            }
            // Short Title followed by colon
            if (wordCount <= 12 && !endsWithTerminal && startsCapital && trimmed.endsWith(':') && !QUESTION_START_RE.test(trimmed)) {
                return { type: 'heading' };
            }
            // All-caps or Title-case Header lines
            if (wordCount <= 10 && trimmed.length < 80 && !endsWithTerminal && startsCapital && !/[,;]$/.test(trimmed)) {
                const capWords = words.filter(w => /^[A-Z0-9($"'“]/.test(w)).length;
                if (capWords / wordCount >= 0.8) return { type: 'heading' };
            }
        }

        // 2. Question Detection (strictly gated by useQuestions)
        const stripped = trimmed.replace(SUB_ITEM_RE, '').trim();
        const lowerStripped = stripped.toLowerCase();
        const hasQuestionPhrase = QUESTION_PHRASES.some(phrase => lowerTrimmed.includes(phrase) || lowerStripped.includes(phrase));
        const isCommandQuestion = wordCount <= 45 && (QUESTION_START_RE.test(trimmed) || QUESTION_START_RE.test(stripped));
        const isColonQuestion = trimmed.endsWith(':') && wordCount <= 20 && (QUESTION_START_RE.test(trimmed) || QUESTION_START_RE.test(stripped) || hasQuestionPhrase || /problem|question|reason|calculate|derive|differentiate/i.test(trimmed));
        const isQuestionContent = endsWithQMark || isColonQuestion || hasQuestionPhrase || isCommandQuestion || NUMBERED_Q_RE.test(trimmed);
        const isTrueOption = isOptionLabel && !isQuestionContent;

        if (useQuestions && !isTrueOption) {
            // Explicit Question Prefix like Q1, Question 5, Ques. 2
            if (NUMBERED_Q_RE.test(trimmed)) return { type: 'question' };

            // Ends with a Question Mark (under 50 words)
            if (endsWithQMark && wordCount <= 50) return { type: 'question' };

            // Numbered/sub-item format (e.g., "5. Give reasons", "6. Numerical problems:", "a. State Ohm's law", "(i) Define density")
            if (hasQuestionPhrase && wordCount <= 45) return { type: 'question' };
            if (isCommandQuestion) return { type: 'question' };
            if (isColonQuestion) return { type: 'question' };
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
        specialProcessed = normalizeChatGptMath(specialProcessed);

        // Extract LaTeX first to protect it
        const latexBlocks = [];
        let processed = specialProcessed.replace(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\\\(.*?\\\)|(?<!\\)\$.*?(?<!\\)\$)/g, (match) => {
            latexBlocks.push(match);
            return `__LATEX_BLOCK_${latexBlocks.length - 1}__`;
        });
        
        // Split by exact lines so the editor maps 1-to-1 perfectly
        const lines = processed.split('\n');
        const currentHighlights = (typeof getHighlights === 'function' && state.currentDocId) ? (getHighlights(state.currentDocId) || []) : [];

        let html = lines.map((line, idx) => {
            const rawAttr = escapeAttr(line); // Store the EXACT original line for the inline editor
            
            let trimmed = line.trim();
            if (!trimmed) {
                return '';
            }
            if (/^-{3,}$/.test(trimmed)) return '<hr class="lesson-divider">';

            if (trimmed.startsWith('__SPECIAL_BLOCK_') && trimmed.endsWith('__') && !trimmed.includes(' ')) return trimmed;

            if (trimmed.startsWith('__LATEX_BLOCK_') && trimmed.endsWith('__') && !trimmed.includes(' ')) {
                const idxNum = trimmed.match(/\d+/);
                const block = idxNum ? latexBlocks[parseInt(idxNum[0])] : null;
                if (block && (block.startsWith('$$') || block.startsWith('\\['))) return trimmed;
            }

            // Check for manual overrides (respecting detection toggles)
            let forceType = null;
            let cleanSeg = trimmed;
            if (cleanSeg.startsWith('[H] ')) {
                cleanSeg = cleanSeg.slice(4);
                if (useHeadings) forceType = 'heading';
            } else if (cleanSeg.startsWith('[Q] ')) {
                cleanSeg = cleanSeg.slice(4);
                if (useQuestions) forceType = 'question';
            } else if (cleanSeg.startsWith('[T] ')) {
                cleanSeg = cleanSeg.slice(4);
                forceType = 'paragraph';
            }

            // Answer labels and calculation working are always normal lesson content,
            // never auto-headings.
            const answerLine = isAnswerLine(cleanSeg) || isCalculationLine(cleanSeg);
            const calculationLabel = isCalculationLabel(cleanSeg);
            const result = forceType ? { type: forceType } : (calculationLabel ? { type: 'calculation-label' } : (answerLine ? { type: 'answer' } : classifyLine(cleanSeg, useHeadings, useQuestions)));
            
            // Apply visual formatting ONLY to the display text, not the hidden data
            let displaySeg = (result.type === 'md-heading' ? result.text : cleanSeg);
            displaySeg = normalizeFormatting(displaySeg);
            
            // Safe Markdown & Color Conversion
            displaySeg = renderInline(displaySeg);

            if (currentHighlights.length > 0) {
                currentHighlights.forEach((h) => {
                    if (h && typeof h === 'string') {
                        const escapedH = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        displaySeg = displaySeg.replace(new RegExp(escapedH, 'g'), `<mark class="user-highlight">${h}</mark>`);
                    }
                });
            }

            // Inject into HTML (Notice data-raw holds the safe, unformatted original text)
            if (result.type === 'md-heading') return `<h${result.level} class="detected-heading" data-raw="${rawAttr}">${displaySeg}</h${result.level}>`;
            if (result.type === 'heading') return `<h2 class="detected-heading" data-raw="${rawAttr}">${displaySeg}</h2>`;
            if (result.type === 'question') return `<span class="detected-question" data-raw="${rawAttr}">${displaySeg}</span>`;
            if (result.type === 'calculation-label') return `<p class="calculation-label" data-raw="${rawAttr}">${displaySeg}</p>`;
            if (result.type === 'answer') return `<p class="lesson-answer" data-raw="${rawAttr}">${displaySeg}</p>`;
            return `<p data-raw="${rawAttr}">${displaySeg}</p>`;
            
        }).join('');

        latexBlocks.forEach((block, i) => html = html.split(`__LATEX_BLOCK_${i}__`).join(block));
        specialBlocks.forEach((block, i) => html = html.split(`__SPECIAL_BLOCK_${i}__`).join(block));
        return html;
    }

    function renderLaTeX(retryCount = 0) {
        const target = document.getElementById('reader-body-content') || dom.readerContent;
        if (!target) return;
        if (typeof renderMathInElement === 'function') {
            try {
                renderMathInElement(target, {
                    delimiters: [
                        { left: '$$', right: '$$', display: true },
                        { left: '$', right: '$', display: false },
                        { left: '\\(', right: '\\)', display: false },
                        { left: '\\[', right: '\\]', display: true }
                    ],
                    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
                    throwOnError: false,
                    strict: 'ignore'
                });
            } catch (err) {
                console.warn('KaTeX auto-render error:', err);
            }
            return;
        }
        if (retryCount < 30) {
            setTimeout(() => renderLaTeX(retryCount + 1), 200);
        }
    }

    SF.parser = { parseContent, renderLaTeX };

})(window.SF = window.SF || {});
