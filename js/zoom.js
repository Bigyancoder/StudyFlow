(function (SF) {
    'use strict';
    const { dom } = SF.utils;

    function initZoomEvents() {
        window.addEventListener('wheel', (e) => {
            if (e.ctrlKey) {
                // Only zoom if on reading or editor screen
                if (!dom.screens || (!dom.screens.reading?.classList.contains('active') && !dom.screens.editor?.classList.contains('active'))) {
                    return;
                }
                e.preventDefault();
                const rawFontSize = parseInt(getComputedStyle(dom.root).getPropertyValue('--font-size'), 10);
                const currentSize = isNaN(rawFontSize) ? 22 : rawFontSize;
                const newSize = Math.max(12, Math.min(200, currentSize + (e.deltaY > 0 ? -2 : 2)));
                dom.root.style.setProperty('--font-size', newSize + 'px');
                const fsInput = document.getElementById('font-size');
                const fsVal = document.getElementById('font-size-val');
                if (fsInput) fsInput.value = newSize;
                if (fsVal) fsVal.textContent = newSize + 'px';
                if (SF.tools && typeof SF.tools.saveGlobalSettings === 'function') {
                    SF.tools.saveGlobalSettings();
                }
            }
        }, { passive: false });
    }

    SF.zoom = { initZoomEvents };

})(window.SF = window.SF || {});
