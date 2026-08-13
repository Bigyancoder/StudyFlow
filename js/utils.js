(function (SF) {
    'use strict';

    // --- Cached DOM References ---
    const dom = {};

    function initDom() {
        dom.screens = {
            library: document.getElementById('setup-screen'),
            editor: document.getElementById('editor-screen'),
            reading: document.getElementById('reading-screen')
        };
        dom.libraryList = document.getElementById('library-list');
        dom.breadcrumbContainer = document.getElementById('library-breadcrumb');
        dom.backBtn = document.getElementById('lib-back-btn');
        dom.homeBtn = document.getElementById('lib-home-btn');
        dom.homeBgUpload = document.getElementById('home-bg-upload');
        dom.textInput = document.getElementById('text-input');
        dom.docTitleInput = document.getElementById('doc-title');
        dom.readerContent = document.getElementById('reader-content');
        dom.scrollContainer = document.getElementById('reader-scroll-container');
        dom.outlineList = document.getElementById('outline-list');
        dom.highlightsListEl = document.getElementById('highlights-list');
        dom.toast = document.getElementById('toast');
        dom.root = document.documentElement;
        dom.body = document.body;

        // Accessibility for notifications
        if (dom.toast && !dom.toast.hasAttribute('aria-live')) {
            dom.toast.setAttribute('aria-live', 'polite');
        }
    }

    // --- Shared Mutable State ---
    const state = {
        db: null,
        currentFolderId: 'root',
        folderPath: [],
        currentDocId: null,
        
        // NEW: Robust Navigation Stack
        // Tracks exactly how the user moves so 'Back' always goes to the logical previous screen
        navStack: ['library'], 
        
        isScrolling: false,
        scrollSpeed: 50,
        animationFrameId: null,
        isFocusMode: false,
        mouseTimeout: null,
        selectionMenu: null,
        highlights: [],
        preciseScrollPos: 0,
        directoryHandle: null,
        whiteboardData: null
    };

    // --- Generic Helpers ---
    let toastTimeoutId = null;

    function showToast(msg, duration = 2500) {
        if (!dom.toast) {
            console.warn('[StudyFlow Toast]:', msg);
            return;
        }
        dom.toast.textContent = msg;
        dom.toast.classList.remove('hidden');
        
        clearTimeout(toastTimeoutId);
        toastTimeoutId = setTimeout(() => dom.toast.classList.add('hidden'), duration);
    }

    function updateTime() {
        const options = { hour: '2-digit', minute: '2-digit', hour12: dom.body ? dom.body.dataset.clock24 !== 'true' : false };
        const time = new Date().toLocaleTimeString([], options);
        ['current-time', 'classroom-clock'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = time;
        });
    }

    SF.utils = { dom, state, initDom, showToast, updateTime };

})(window.SF = window.SF || {});
