(function (SF) {
    'use strict';
    const { state, dom } = SF.utils;

    function startScroll() {
        if (state.isScrolling) return;
        state.isScrolling = true;
        document.getElementById('scroll-play-btn').textContent = '⏸ Pause';
        let lastTime = performance.now();
        state.preciseScrollPos = dom.scrollContainer.scrollTop;
        function loop(t) {
            if (!state.isScrolling) return;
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
        document.getElementById('scroll-play-btn').textContent = '▶ Play';
        if (state.animationFrameId) cancelAnimationFrame(state.animationFrameId);
    }

    function updateSpeedUI() {
        document.getElementById('scroll-speed').value = state.scrollSpeed;
        document.getElementById('speed-val').textContent = state.scrollSpeed;
        SF.tools.saveGlobalSettings();
    }

    function initScrollEvents() {
        document.getElementById('scroll-speed').oninput = (e) => {
            state.scrollSpeed = parseInt(e.target.value);
            document.getElementById('speed-val').textContent = state.scrollSpeed;
            SF.tools.saveGlobalSettings();
        };
        document.getElementById('scroll-play-btn').onclick = () => state.isScrolling ? pauseScroll() : startScroll();
    }

    SF.scroll = { startScroll, pauseScroll, updateSpeedUI, initScrollEvents };

})(window.SF = window.SF || {});
