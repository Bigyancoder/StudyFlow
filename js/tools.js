(function (SF) {
    'use strict';
    const { dom, state } = SF.utils;
    const { getGlobalSettings, setGlobalSettings, getSettingValue } = SF.storage;

    function saveGlobalSettings() {
        const s = {
            theme: document.getElementById('theme-select').value,
            width: document.getElementById('text-width').value,
            blur: document.getElementById('bg-blur').value,
            speed: state.scrollSpeed,
            hColor: document.getElementById('heading-color-picker').value,
            pColor: document.getElementById('para-color-picker').value,
            fontSize: document.getElementById('font-size').value,
            classroomClockVisible: document.getElementById('classroom-clock-toggle').checked,
            clock24: document.getElementById('clock-24h-toggle').checked
        };
        setGlobalSettings(s);
    }

    function loadGlobalSettings() {
        const s = getGlobalSettings();
        if (s.theme) { dom.root.setAttribute('data-theme', s.theme); document.getElementById('theme-select').value = s.theme; }
        if (s.width) { dom.root.style.setProperty('--text-width', s.width + 'px'); document.getElementById('text-width').value = s.width; document.getElementById('width-val').textContent = s.width + 'px'; }
        if (s.blur) { dom.root.style.setProperty('--bg-blur', s.blur + 'px'); document.getElementById('bg-blur').value = s.blur; document.getElementById('blur-val').textContent = s.blur + 'px'; }
        if (s.speed) { state.scrollSpeed = parseInt(s.speed); SF.scroll.updateSpeedUI(); }
        if (s.hColor) { dom.root.style.setProperty('--heading-color', s.hColor); document.getElementById('heading-color-picker').value = s.hColor; }
        if (s.pColor) { dom.root.style.setProperty('--para-color', s.pColor); document.getElementById('para-color-picker').value = s.pColor; }
        if (s.fontSize) { dom.root.style.setProperty('--font-size', s.fontSize + 'px'); document.getElementById('font-size').value = s.fontSize; document.getElementById('font-size-val').textContent = s.fontSize + 'px'; }
        const clockVisible = s.classroomClockVisible !== false;
        const clock24 = s.clock24 !== false;
        document.getElementById('classroom-clock-toggle').checked = clockVisible;
        document.getElementById('clock-24h-toggle').checked = clock24;
        dom.body.dataset.clock24 = String(clock24);
        if (state.db) {
            getSettingValue('custom_bg').then(bg => SF.ui.applyBackground(bg)).catch(() => {});
        }
    }

    function initToolsEvents() {
        const syncS = (id, prop, unit = '') => {
            document.getElementById(id).oninput = (e) => {
                let val = e.target.value;
                if (id === 'line-height') val /= 10;
                if (id === 'brightness') val /= 100;
                dom.root.style.setProperty(prop, val + unit);
                if (document.getElementById(`${id}-val`)) document.getElementById(`${id}-val`).textContent = (id === 'line-height' || id === 'brightness') ? val : val + unit;
                saveGlobalSettings();
            };
        };
        syncS('text-width', '--text-width', 'px'); syncS('font-size', '--font-size', 'px'); syncS('line-height', '--line-height'); syncS('para-space', '--para-space', 'px'); syncS('bg-blur', '--bg-blur', 'px'); syncS('brightness', '--brightness');

        document.getElementById('theme-select').onchange = (e) => { dom.root.setAttribute('data-theme', e.target.value); saveGlobalSettings(); };
        document.getElementById('font-family').onchange = (e) => { dom.root.style.setProperty('--font-family', e.target.value); saveGlobalSettings(); };
        document.getElementById('heading-color-picker').oninput = (e) => { dom.root.style.setProperty('--heading-color', e.target.value); saveGlobalSettings(); };
        document.getElementById('para-color-picker').oninput = (e) => { dom.root.style.setProperty('--para-color', e.target.value); saveGlobalSettings(); };
        document.getElementById('ruler-toggle').onchange = (e) => document.getElementById('reading-ruler').classList.toggle('hidden', !e.target.checked);
        document.getElementById('classroom-clock-toggle').onchange = (e) => { dom.body.classList.toggle('clock-visible', e.target.checked && dom.body.classList.contains('classroom-mode')); saveGlobalSettings(); };
        document.getElementById('clock-24h-toggle').onchange = (e) => { dom.body.dataset.clock24 = String(e.target.checked); SF.utils.updateTime(); saveGlobalSettings(); };
        document.getElementById('auto-heading-toggle').onchange = () => SF.ui.updateReaderContent();
        document.getElementById('auto-question-toggle').onchange = () => SF.ui.updateReaderContent();
    }

    SF.tools = { saveGlobalSettings, loadGlobalSettings, initToolsEvents };

})(window.SF = window.SF || {});
