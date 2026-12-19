'use strict';

// CONFIGURATION

const MONITOR = Object.freeze({
    sampleInterval: 3000,
    sampleDuration: 500,
    visibleThreshold: 0.01
});

function estimateCadence(frames,elapsedMs) {
    return elapsedMs > 0 && frames >= 0
        ? Math.round(frames*1000/elapsedMs)
        : null;
}

function configureMonitor(stage,onVisibility) {
    const button = document.getElementById('focus-map');
    const stateText = document.getElementById('render-state');
    const cadence = document.getElementById('frame-cadence');

    let focused = false;
    let state = 'starting';
    let sampling = false;
    let generation = 0;

    function setFocus(enabled) {
        focused = enabled;

        document.body.classList.toggle(
            'map-focus',
            enabled
        );

        button.textContent = enabled
            ? 'Exit focus'
            : 'Focus map';

        button.setAttribute(
            'aria-pressed',
            String(enabled)
        );

        if (enabled) window.scrollTo(0,0);
    }

    button.addEventListener(
        'click',
        () => setFocus(!focused)
    );

    document.addEventListener('keydown',event => {
        if (event.key === 'Escape' && focused) {
            setFocus(false);
        }
    });

    function setState(next) {
        if (state === next) return;

        state = next;
        generation++;
        sampling = false;

        stateText.textContent = {
            active: 'Rendering active',
            paused: 'Rendering paused',
            hidden: 'Rendering suspended (hidden tab)',
            offscreen: 'Rendering suspended (offscreen)'
        }[state] || 'Rendering starting';

        cadence.textContent = 'Browser cadence: —';
    }

    function sample() {
        if (
            state !== 'active' ||
            document.hidden ||
            sampling
        ) {
            return;
        }

        sampling = true;

        const token = generation;

        let start = null;
        let frames = 0;

        function frame(time) {
            if (token !== generation) return;

            if (
                state !== 'active' ||
                document.hidden
            ) {
                sampling = false;
                return;
            }

            if (start === null) {
                start = time;
            } else {
                frames++;
            }

            const elapsed = time-start;

            if (elapsed >= MONITOR.sampleDuration) {
                const rate = estimateCadence(
                    frames,
                    elapsed
                );

                cadence.textContent =
                    'Browser cadence: '+rate+' FPS (est.)';

                sampling = false;

            } else {
                requestAnimationFrame(frame);
            }
        }

        requestAnimationFrame(frame);
    }

    if (typeof IntersectionObserver === 'function') {
        const observer = new IntersectionObserver(
            entries => {
                const entry = entries.find(
                    e => e.target === stage
                );

                if (entry) {
                    onVisibility(
                        entry.isIntersecting &&
                        entry.intersectionRatio >=
                            MONITOR.visibleThreshold
                    );
                }
            },
            {
                threshold: [
                    0,
                    MONITOR.visibleThreshold
                ]
            }
        );

        observer.observe(stage);
    }

    setInterval(
        sample,
        MONITOR.sampleInterval
    );

    return {
        setState,
        setFocus
    };
}
