(function (SF) {
    'use strict';
    const { dom } = SF.utils;

    function initZoomEvents() {
        window.addEventListener('wheel', (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                let newSize = Math.max(12, Math.min(200, parseInt(getComputedStyle(dom.root).getPropertyValue('--font-size')) + (e.deltaY > 0 ? -2 : 2)));
                dom.root.style.setProperty('--font-size', newSize + 'px');
                document.getElementById('font-size').value = newSize;
                document.getElementById('font-size-val').textContent = newSize + 'px';
                SF.tools.saveGlobalSettings();
            }
        }, { passive: false });
    }

    SF.zoom = { initZoomEvents };

})(window.SF = window.SF || {});
