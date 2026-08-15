(function (SF) {
    'use strict';
    const { dom, state } = SF.utils;
    const { getGlobalSettings, setGlobalSettings, getSettingValue } = SF.storage;

    function saveGlobalSettings() {
        const clock = document.getElementById('classroom-clock');
        const s = {
            theme: document.getElementById('theme-select') ? document.getElementById('theme-select').value : 'amoled',
            width: document.getElementById('text-width') ? document.getElementById('text-width').value : 820,
            blur: document.getElementById('bg-blur') ? document.getElementById('bg-blur').value : 0,
            brightness: document.getElementById('brightness') ? document.getElementById('brightness').value : 100,
            speed: state.scrollSpeed,
            hColor: document.getElementById('heading-color-picker') ? document.getElementById('heading-color-picker').value : '#3b82f6',
            qColor: document.getElementById('question-color-picker') ? document.getElementById('question-color-picker').value : '#3b82f6',
            pColor: document.getElementById('para-color-picker') ? document.getElementById('para-color-picker').value : '#e2e8f0',
            fontSize: document.getElementById('font-size') ? document.getElementById('font-size').value : 22,
            lineHeight: document.getElementById('line-height') ? document.getElementById('line-height').value : 16,
            paraSpace: document.getElementById('para-space') ? document.getElementById('para-space').value : 18,
            fontFamily: document.getElementById('font-family') ? document.getElementById('font-family').value : 'system-ui, -apple-system, sans-serif',
            autoHeadings: document.getElementById('auto-heading-toggle') ? document.getElementById('auto-heading-toggle').checked : true,
            autoQuestions: document.getElementById('auto-question-toggle') ? document.getElementById('auto-question-toggle').checked : true,
            classroomClockVisible: document.getElementById('classroom-clock-toggle') ? document.getElementById('classroom-clock-toggle').checked : true,
            clock24: document.getElementById('clock-24h-toggle') ? document.getElementById('clock-24h-toggle').checked : true,
            clockPosition: clock && clock.dataset && clock.dataset.positioned === 'true' ? { left: clock.style.left, top: clock.style.top } : null
        };
        setGlobalSettings(s);
    }

    function loadGlobalSettings() {
        const s = getGlobalSettings();
        if (s.theme) {
            dom.root.setAttribute('data-theme', s.theme);
            const tSelect = document.getElementById('theme-select');
            if (tSelect) tSelect.value = s.theme;
        }
        if (s.width) {
            dom.root.style.setProperty('--text-width', s.width + 'px');
            const wInput = document.getElementById('text-width');
            if (wInput) wInput.value = s.width;
            const wVal = document.getElementById('width-val');
            if (wVal) wVal.textContent = s.width + 'px';
        }
        if (s.blur) {
            dom.root.style.setProperty('--bg-blur', s.blur + 'px');
            const bInput = document.getElementById('bg-blur');
            if (bInput) bInput.value = s.blur;
            const bVal = document.getElementById('blur-val');
            if (bVal) bVal.textContent = s.blur + 'px';
        }
        if (s.brightness !== undefined && s.brightness !== null) {
            const bValNum = parseFloat(s.brightness) / 100;
            dom.root.style.setProperty('--brightness', String(bValNum));
            const brInput = document.getElementById('brightness');
            if (brInput) brInput.value = s.brightness;
            const brVal = document.getElementById('brightness-val');
            if (brVal) brVal.textContent = String(bValNum);
        }
        if (s.speed) {
            state.scrollSpeed = parseInt(s.speed, 10);
            if (SF.scroll && typeof SF.scroll.updateSpeedUI === 'function') SF.scroll.updateSpeedUI();
        }
        if (s.hColor) {
            dom.root.style.setProperty('--heading-color', s.hColor);
            const hInput = document.getElementById('heading-color-picker');
            if (hInput) hInput.value = s.hColor;
        }
        if (s.qColor) {
            dom.root.style.setProperty('--question-color', s.qColor);
            const qInput = document.getElementById('question-color-picker');
            if (qInput) qInput.value = s.qColor;
        }
        if (s.pColor) {
            dom.root.style.setProperty('--para-color', s.pColor);
            const pInput = document.getElementById('para-color-picker');
            if (pInput) pInput.value = s.pColor;
        }
        if (s.fontSize) {
            dom.root.style.setProperty('--font-size', s.fontSize + 'px');
            const fInput = document.getElementById('font-size');
            if (fInput) fInput.value = s.fontSize;
            const fVal = document.getElementById('font-size-val');
            if (fVal) fVal.textContent = s.fontSize + 'px';
        }
        if (s.lineHeight) {
            dom.root.style.setProperty('--line-height', (s.lineHeight / 10));
            const lhInput = document.getElementById('line-height');
            if (lhInput) lhInput.value = s.lineHeight;
            const lhVal = document.getElementById('line-height-val');
            if (lhVal) lhVal.textContent = (s.lineHeight / 10);
        }
        if (s.paraSpace !== undefined && s.paraSpace !== null) {
            dom.root.style.setProperty('--para-space', s.paraSpace + 'px');
            const psInput = document.getElementById('para-space');
            if (psInput) psInput.value = s.paraSpace;
            const psVal = document.getElementById('para-space-val');
            if (psVal) psVal.textContent = s.paraSpace + 'px';
        }
        if (s.fontFamily) {
            dom.root.style.setProperty('--font-family', s.fontFamily);
            const ffSelect = document.getElementById('font-family');
            if (ffSelect) ffSelect.value = s.fontFamily;
        }
        if (s.autoHeadings !== undefined) {
            const ahToggle = document.getElementById('auto-heading-toggle');
            if (ahToggle) ahToggle.checked = s.autoHeadings;
        }
        if (s.autoQuestions !== undefined) {
            const aqToggle = document.getElementById('auto-question-toggle');
            if (aqToggle) aqToggle.checked = s.autoQuestions;
        }

        const clockVisible = s.classroomClockVisible !== false;
        const clock24 = s.clock24 !== false;
        const cToggle = document.getElementById('classroom-clock-toggle');
        const c24Toggle = document.getElementById('clock-24h-toggle');
        if (cToggle) cToggle.checked = clockVisible;
        if (c24Toggle) c24Toggle.checked = clock24;
        dom.body.classList.toggle('clock-hidden', !clockVisible);
        dom.body.dataset.clock24 = String(clock24);

        const clock = document.getElementById('classroom-clock');
        if (clock && s.clockPosition && s.clockPosition.left && s.clockPosition.top) {
            clock.style.left = s.clockPosition.left;
            clock.style.top = s.clockPosition.top;
            clock.style.right = 'auto';
            clock.dataset.positioned = 'true';
        }

        if (state.db) {
            getSettingValue('custom_bg').then(bg => {
                if (SF.ui && typeof SF.ui.applyBackground === 'function') SF.ui.applyBackground(bg);
            }).catch(() => {});
        }
    }

    function initToolsEvents() {
        const syncS = (id, prop, unit = '', isDiv = 1) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.oninput = (e) => {
                let val = parseFloat(e.target.value);
                if (isDiv > 1) val = val / isDiv;
                dom.root.style.setProperty(prop, val + unit);
                const valEl = document.getElementById(`${id}-val`);
                if (valEl) valEl.textContent = val + unit;
                saveGlobalSettings();
            };
        };

        syncS('text-width', '--text-width', 'px');
        syncS('font-size', '--font-size', 'px');
        syncS('line-height', '--line-height', '', 10);
        syncS('para-space', '--para-space', 'px');
        syncS('bg-blur', '--bg-blur', 'px');
        syncS('brightness', '--brightness', '', 100);

        const themeSelect = document.getElementById('theme-select');
        if (themeSelect) {
            themeSelect.onchange = (e) => {
                dom.root.setAttribute('data-theme', e.target.value);
                saveGlobalSettings();
            };
        }

        const fontSelect = document.getElementById('font-family');
        if (fontSelect) {
            fontSelect.onchange = (e) => {
                dom.root.style.setProperty('--font-family', e.target.value);
                saveGlobalSettings();
            };
        }

        const hColor = document.getElementById('heading-color-picker');
        if (hColor) {
            hColor.oninput = (e) => {
                dom.root.style.setProperty('--heading-color', e.target.value);
                saveGlobalSettings();
            };
        }

        const qColor = document.getElementById('question-color-picker');
        if (qColor) {
            qColor.oninput = (e) => {
                dom.root.style.setProperty('--question-color', e.target.value);
                saveGlobalSettings();
            };
        }

        const pColor = document.getElementById('para-color-picker');
        if (pColor) {
            pColor.oninput = (e) => {
                dom.root.style.setProperty('--para-color', e.target.value);
                saveGlobalSettings();
            };
        }

        const rulerToggle = document.getElementById('ruler-toggle');
        if (rulerToggle) {
            rulerToggle.onchange = (e) => {
                const ruler = document.getElementById('reading-ruler');
                if (ruler) ruler.classList.toggle('hidden', !e.target.checked);
            };
        }

        const clockToggle = document.getElementById('classroom-clock-toggle');
        if (clockToggle) {
            clockToggle.onchange = (e) => {
                dom.body.classList.toggle('clock-hidden', !e.target.checked);
                dom.body.classList.toggle('clock-visible', e.target.checked && dom.body.classList.contains('classroom-mode'));
                saveGlobalSettings();
            };
        }

        const clock24Toggle = document.getElementById('clock-24h-toggle');
        if (clock24Toggle) {
            clock24Toggle.onchange = (e) => {
                dom.body.dataset.clock24 = String(e.target.checked);
                if (SF.utils && typeof SF.utils.updateTime === 'function') SF.utils.updateTime();
                saveGlobalSettings();
            };
        }

        const autoHToggle = document.getElementById('auto-heading-toggle');
        if (autoHToggle) {
            autoHToggle.onchange = () => {
                saveGlobalSettings();
                if (SF.ui && typeof SF.ui.updateReaderContent === 'function') SF.ui.updateReaderContent();
            };
        }

        const autoQToggle = document.getElementById('auto-question-toggle');
        if (autoQToggle) {
            autoQToggle.onchange = () => {
                saveGlobalSettings();
                if (SF.ui && typeof SF.ui.updateReaderContent === 'function') SF.ui.updateReaderContent();
            };
        }
    }

    SF.tools = { saveGlobalSettings, loadGlobalSettings, initToolsEvents };

})(window.SF = window.SF || {});
