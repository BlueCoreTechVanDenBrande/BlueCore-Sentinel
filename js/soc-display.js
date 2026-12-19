'use strict';

// ==========================================================
// CONFIGURATION
// ==========================================================

const SOC_CONFIG = Object.freeze({

    sampleMs: 3000,

    lowFps: 14,
    recoveryFps: 22,

    lowSamples: 3,
    recoverySamples: 4,

    limitedInterval: 250,

    fitAltitude: 1.40

});


// ==========================================================
// ADAPTIVE OVERLAY
// ==========================================================

function socCadenceStep(state, fps) {

    if (!Number.isFinite(fps) || fps <= 0) {

        return state;
    }

    const low = fps < SOC_CONFIG.lowFps
        ? state.low + 1
        : 0;

    const high = fps >= SOC_CONFIG.recoveryFps
        ? state.high + 1
        : 0;

    const limited = state.limited
        ? high < SOC_CONFIG.recoverySamples
        : low >= SOC_CONFIG.lowSamples;

    return {
        low,
        high,
        limited
    };
}


let socLimitActive = false;


function socEffectInterval(base) {

    return socLimitActive

        ? Math.max(
            base,
            SOC_CONFIG.limitedInterval
        )

        : base;
}


// ==========================================================
// SOC GLOBE FRAMING
// ==========================================================

function socFrameAltitude(
    current,
    explicit = false
) {

    if (
        !Number.isFinite(current) ||
        current <= 0
    ) {

        return null;
    }

    return explicit

        ? SOC_CONFIG.fitAltitude

        : Math.min(
            current,
            SOC_CONFIG.fitAltitude
        );
}


function socRestoreView(
    view,
    savedAltitude
) {

    if (
        !Number.isFinite(savedAltitude) ||
        savedAltitude <= 0 ||
        !view ||
        !Number.isFinite(view.lat) ||
        !Number.isFinite(view.lng)
    ) {

        return null;
    }

    return {
        ...view,
        altitude: savedAltitude
    };
}


// ==========================================================
// ADAPTIVE STATUS
// ==========================================================

function socAdaptiveLabel(flags) {

    if (!flags.adaptive) {

        return 'Adaptive overlay off';
    }

    if (flags.paused) {

        return 'Adaptive overlay paused';
    }

    if (
        flags.hidden ||
        flags.offscreen
    ) {

        return 'Adaptive overlay suspended';
    }

    if (!flags.ready) {

        return 'Awaiting renderer';
    }

    return flags.limited

        ? 'Overlay capped at 4 updates/s'

        : 'Adaptive overlay monitoring';
}


// ==========================================================
// SOC DISPLAY CONTROLLER
// ==========================================================

function configureSOCDisplay() {

    const el = id => document.getElementById(id);

    const mode = el('soc-mode');
    const toolbar = el('soc-toolbar');
    const controls = el('soc-controls');

    const adaptive = el('soc-adaptive');
    const status = el('soc-status');

    const quickPause = el('soc-pause');
    const pause = el('pause');

    const fit = el('soc-fit');

    let enabled = false;
    let drawer = false;
    let timer = null;

    let cadence = {
        low: 0,
        high: 0,
        limited: false
    };

    let previousScroll = 0;
    let entryAltitude = null;


    // ======================================================
    // CAMERA
    // ======================================================

    function cameraReady() {

        return Boolean(
            earth &&
            el('engine').textContent === 'WEBGL'
        );
    }


    function frameGlobe(explicit = false) {

        if (
            !enabled ||
            !cameraReady() ||
            paused
        ) {

            return;
        }

        const view = earth.pointOfView();

        const altitude = socFrameAltitude(
            view.altitude,
            explicit
        );

        if (altitude === null) {

            return;
        }

        if (entryAltitude === null) {

            entryAltitude = view.altitude;
        }

        earth.pointOfView(
            {
                ...view,
                altitude
            },
            0
        );

        updateCoordinates();
    }


    function restoreFraming() {

        if (cameraReady()) {

            const view = socRestoreView(
                earth.pointOfView(),
                entryAltitude
            );

            if (view) {

                earth.pointOfView(view, 0);

                updateCoordinates();
            }
        }

        entryAltitude = null;
    }


    // ======================================================
    // ADAPTIVE STATUS AND TIMING
    // ======================================================

    function renderStatus() {

        status.textContent = socAdaptiveLabel({

            adaptive: adaptive.checked,

            paused,

            hidden: document.hidden,

            offscreen: globeOffscreen,

            ready: cameraReady(),

            limited: socLimitActive

        });
    }


    function resetAdaptive() {

        cadence = {
            low: 0,
            high: 0,
            limited: false
        };

        socLimitActive = false;

        renderStatus();
    }


    function sample() {

        if (
            !enabled ||
            !adaptive.checked ||
            document.hidden ||
            paused ||
            globeOffscreen ||
            !cameraReady()
        ) {

            resetAdaptive();

            return;
        }

        const match = el(
            'frame-cadence'
        ).textContent.match(
            /(\d+(?:\.\d+)?)\s*FPS\b/i
        );

        if (!match) {

            return;
        }

        cadence = socCadenceStep(
            cadence,
            Number(match[1])
        );

        socLimitActive = cadence.limited;

        renderStatus();
    }


    // ======================================================
    // SIDEBAR
    // ======================================================

    function setDrawer(open) {

        if (!enabled) {

            return;
        }

        drawer = open;

        document.body.classList.toggle(
            'soc-controls-open',
            drawer
        );

        controls.setAttribute(
            'aria-expanded',
            String(drawer)
        );

        controls.textContent = drawer

            ? 'Hide controls'

            : 'Show controls';
    }


    // ======================================================
    // QUICK PAUSE
    // ======================================================

    function mirrorPause() {

        quickPause.disabled = pause.disabled;

        quickPause.textContent =
            pause.textContent;

        quickPause.setAttribute(
            'aria-pressed',

            pause.getAttribute(
                'aria-pressed'
            ) || 'false'
        );

        fit.disabled =
            pause.disabled ||
            paused ||
            !cameraReady();
    }


    // ======================================================
    // ENTER AND EXIT SOC MODE
    // ======================================================

    function setMode(on) {

        if (on === enabled) {

            return;
        }

        if (
            on &&
            document.body.classList.contains(
                'map-focus'
            )
        ) {

            return;
        }

        if (on) {

            previousScroll = window.scrollY;

            entryAltitude = null;

            if (cameraReady()) {

                const view = earth.pointOfView();

                if (
                    Number.isFinite(view.altitude) &&
                    view.altitude > 0
                ) {

                    entryAltitude = view.altitude;
                }
            }
        }

        enabled = on;

        document.body.classList.toggle(
            'soc-view',
            enabled
        );

        document.body.classList.remove(
            'soc-controls-open'
        );

        drawer = false;

        mode.setAttribute(
            'aria-pressed',
            String(enabled)
        );

        mode.textContent = enabled

            ? 'Exit SOC'

            : 'SOC display';

        controls.setAttribute(
            'aria-expanded',
            'false'
        );

        controls.textContent =
            'Show controls';

        toolbar.hidden = !enabled;

        resetAdaptive();

        if (timer !== null) {

            clearInterval(timer);
        }

        timer = null;

        if (enabled) {

            window.scrollTo(0, 0);

            mirrorPause();

            frameGlobe();

            timer = setInterval(
                sample,
                SOC_CONFIG.sampleMs
            );

        } else {

            restoreFraming();

            window.scrollTo(
                0,
                previousScroll
            );
        }
    }


    // ======================================================
    // EVENTS
    // ======================================================

    mode.addEventListener(
        'click',
        () => setMode(!enabled)
    );

    controls.addEventListener(
        'click',
        () => setDrawer(!drawer)
    );

    adaptive.addEventListener(
        'change',
        resetAdaptive
    );

    fit.addEventListener(
        'click',
        () => frameGlobe(true)
    );

    quickPause.addEventListener(
        'click',
        () => {

            if (!pause.disabled) {

                pause.click();
            }

            mirrorPause();

            resetAdaptive();
        }
    );

    new MutationObserver(

        () => {

            mirrorPause();

            if (enabled) {

                if (paused) {

                    resetAdaptive();

                } else {

                    renderStatus();
                }
            }
        }

    ).observe(
        pause,
        {
            attributes: true,
            childList: true,
            subtree: true,
            characterData: true
        }
    );

    document.addEventListener(
        'visibilitychange',
        resetAdaptive
    );

    document.addEventListener(
        'keydown',

        event => {

            if (
                enabled &&
                event.key === 'Escape'
            ) {

                setMode(false);
            }
        }
    );

    new MutationObserver(

        () => {

            if (
                enabled &&
                document.body.classList.contains(
                    'map-focus'
                )
            ) {

                setMode(false);
            }
        }

    ).observe(
        document.body,
        {
            attributes: true,
            attributeFilter: ['class']
        }
    );

    mirrorPause();

    resetAdaptive();
}


// ==========================================================
// INITIALIZATION
// ==========================================================

if (
    typeof module !== 'undefined' &&
    module.exports
) {

    module.exports = {

        SOC_CONFIG,

        socCadenceStep,

        socEffectInterval,

        socFrameAltitude,

        socRestoreView,

        socAdaptiveLabel

    };

} else {

    document.addEventListener(
        'DOMContentLoaded',
        configureSOCDisplay
    );
}
