(function (SF) {
    'use strict';
    const { state, dom } = SF.utils;

    function updatePlayButtonUI(isPlaying) {
        const btn = document.getElementById('scroll-play-btn');
        if (!btn) return;
        if (isPlaying) {
            btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="play-icon"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg><span class="btn-text">Pause</span>';
            btn.classList.add('active');
        } else {
            btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="play-icon"><polygon points="5 3 19 12 5 21 5 3"/></svg><span class="btn-text">Play</span>';
            btn.classList.remove('active');
        }
    }

    function startScroll() {
        if (state.isScrolling || !dom.scrollContainer) return;
        state.isScrolling = true;
        updatePlayButtonUI(true);
        let lastTime = performance.now();
        state.preciseScrollPos = dom.scrollContainer.scrollTop;
        function loop(t) {
            if (!state.isScrolling || !dom.scrollContainer) return;
            state.preciseScrollPos += (state.scrollSpeed * 1.5 * (t - lastTime)) / 1000;
            lastTime = t;
            dom.scrollContainer.scrollTop = state.preciseScrollPos;
            if (Math.abs(dom.scrollContainer.scrollTop - state.preciseScrollPos) > 15) state.preciseScrollPos = dom.scrollContainer.scrollTop;
            if (state.preciseScrollPos + dom.scrollContainer.clientHeight >= dom.scrollContainer.scrollHeight - 2) return pauseScroll();
            state.animationFrameId = requestAnimationFrame(loop);
        }
        state.animationFrameId = requestAnimationFrame(loop);
    }

    function pauseScroll() {
        state.isScrolling = false;
        updatePlayButtonUI(false);
        if (state.animationFrameId) cancelAnimationFrame(state.animationFrameId);
    }

    function updateSpeedUI() {
        const speedInput = document.getElementById('scroll-speed');
        const speedVal = document.getElementById('speed-val');
        if (speedInput) speedInput.value = state.scrollSpeed;
        if (speedVal) speedVal.textContent = state.scrollSpeed;
        if (SF.tools && typeof SF.tools.saveGlobalSettings === 'function') {
            SF.tools.saveGlobalSettings();
        }
    }

    function initScrollEvents() {
        const speedInput = document.getElementById('scroll-speed');
        const speedVal = document.getElementById('speed-val');
        const playBtn = document.getElementById('scroll-play-btn');

        if (speedInput) {
            speedInput.oninput = (e) => {
                state.scrollSpeed = parseInt(e.target.value, 10) || 50;
                if (speedVal) speedVal.textContent = state.scrollSpeed;
                if (SF.tools && typeof SF.tools.saveGlobalSettings === 'function') {
                    SF.tools.saveGlobalSettings();
                }
            };
        }
        if (playBtn) {
            playBtn.onclick = () => state.isScrolling ? pauseScroll() : startScroll();
        }
    }

    SF.scroll = { startScroll, pauseScroll, updateSpeedUI, initScrollEvents };

})(window.SF = window.SF || {});
