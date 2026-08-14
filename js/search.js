(function (SF) {
    'use strict';

    let searchIndex = [];

    // Helper to escape HTML characters in snippets
    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildIndex(documents) {
        if (!Array.isArray(documents)) {
            searchIndex = [];
            return;
        }
        searchIndex = documents.map(doc => {
            const rawContent = (doc.content || '').replace(/\[\[.*?\]\]/g, ' ').replace(/\[[HQT]\]/g, ' ');
            return {
                id: doc.id,
                title: doc.name || 'Untitled',
                classLevel: doc.classLevel || '',
                subject: doc.subject || '',
                chapter: doc.chapter || '',
                topic: doc.topic || '',
                tags: Array.isArray(doc.tags) ? doc.tags.join(' ') : '',
                content: rawContent,
                isFavorite: Boolean(doc.isFavorite),
                type: doc.type || 'file',
                updatedAt: doc.updatedAt || doc.createdAt || ''
            };
        });
    }

    function generateSnippet(content, queryTokens) {
        if (!content) return 'No content preview available.';
        const clean = content.replace(/\s+/g, ' ').trim();
        if (!queryTokens || queryTokens.length === 0) {
            return escapeHtml(clean.slice(0, 140)) + (clean.length > 140 ? '...' : '');
        }

        const lowerContent = clean.toLowerCase();
        let matchIdx = -1;

        for (const token of queryTokens) {
            const idx = lowerContent.indexOf(token.toLowerCase());
            if (idx !== -1) {
                matchIdx = idx;
                break;
            }
        }

        if (matchIdx === -1) {
            return escapeHtml(clean.slice(0, 140)) + (clean.length > 140 ? '...' : '');
        }

        const start = Math.max(0, matchIdx - 40);
        const end = Math.min(clean.length, matchIdx + 100);
        let snippet = (start > 0 ? '...' : '') + clean.slice(start, end) + (end < clean.length ? '...' : '');

        let escapedSnippet = escapeHtml(snippet);
        // Highlight query tokens
        queryTokens.forEach(token => {
            if (token.length > 1) {
                const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const regex = new RegExp(`(${escapedToken})`, 'gi');
                escapedSnippet = escapedSnippet.replace(regex, '<mark class="search-highlight">$1</mark>');
            }
        });

        return escapedSnippet;
    }

    function query(rawQuery, filters = {}) {
        const trimmed = (rawQuery || '').trim();
        if (!trimmed && !filters.classLevel && !filters.subject && !filters.favoritesOnly) {
            return searchIndex.map(doc => ({
                id: doc.id,
                title: doc.title,
                classLevel: doc.classLevel,
                subject: doc.subject,
                chapter: doc.chapter,
                topic: doc.topic,
                isFavorite: doc.isFavorite,
                snippet: generateSnippet(doc.content, []),
                score: 0
            }));
        }

        const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);

        const results = searchIndex.filter(doc => {
            if (filters.favoritesOnly && !doc.isFavorite) return false;
            if (filters.classLevel && doc.classLevel !== filters.classLevel) return false;
            if (filters.subject && doc.subject !== filters.subject) return false;
            return true;
        }).map(doc => {
            let score = 0;
            const lowerTitle = doc.title.toLowerCase();
            const lowerContent = doc.content.toLowerCase();
            const lowerSubject = doc.subject.toLowerCase();
            const lowerClass = doc.classLevel.toLowerCase();
            const lowerChapter = doc.chapter.toLowerCase();
            const lowerTopic = doc.topic.toLowerCase();
            const lowerTags = doc.tags.toLowerCase();

            if (tokens.length === 0) {
                return {
                    id: doc.id,
                    title: doc.title,
                    classLevel: doc.classLevel,
                    subject: doc.subject,
                    chapter: doc.chapter,
                    topic: doc.topic,
                    isFavorite: doc.isFavorite,
                    snippet: generateSnippet(doc.content, []),
                    score: 1
                };
            }

            tokens.forEach(token => {
                if (lowerTitle === token) score += 50;
                else if (lowerTitle.includes(token)) score += 20;

                if (lowerSubject.includes(token)) score += 15;
                if (lowerClass.includes(token)) score += 15;
                if (lowerChapter.includes(token)) score += 12;
                if (lowerTopic.includes(token)) score += 10;
                if (lowerTags.includes(token)) score += 10;

                if (lowerContent.includes(token)) {
                    score += 5;
                    const count = (lowerContent.match(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
                    score += Math.min(count, 10);
                }
            });

            return {
                id: doc.id,
                title: doc.title,
                classLevel: doc.classLevel,
                subject: doc.subject,
                chapter: doc.chapter,
                topic: doc.topic,
                isFavorite: doc.isFavorite,
                snippet: generateSnippet(doc.content, tokens),
                score
            };
        }).filter(item => item.score > 0);

        results.sort((a, b) => b.score - a.score);
        return results;
    }

    function debounce(fn, delay = 250) {
        let timer = null;
        return function (...args) {
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), delay);
        };
    }

    SF.search = {
        buildIndex,
        query,
        generateSnippet,
        debounce
    };

})(window.SF = window.SF || {});
