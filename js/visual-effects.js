'use strict';

// ==========================================================
// CONFIGURATION
// ==========================================================

const VISUAL_CONFIG = Object.freeze({

    interval: {
        eco: 125,
        balanced: 80,
        high: 50
    },

    intensity: {
        subtle: 0.55,
        standard: 0.78,
        vivid: 1
    },

    gridDegrees: 30,
    sweepMs: 6500,
    pulseMs: 2800,
    maxCanvasWidth: 1000

});

const visualRad = Math.PI / 180;
const visualTau = 2 * Math.PI;

let syncVisualEffects = () => {};


// ==========================================================
// GEOGRAPHIC GRID
// ==========================================================

function visualVector(lat, lng) {

    const p = lat * visualRad;
    const l = lng * visualRad;

    return [
        Math.cos(p) * Math.cos(l),
        Math.cos(p) * Math.sin(l),
        Math.sin(p)
    ];
}


function visualCells(features, values) {

    const cells = new Map();

    for (const feature of features) {

        const value = values.get(
            String(feature.id || '').padStart(3, '0')
        );

        if (!Number.isFinite(value) || value <= 0) {
            continue;
        }

        let x = 0;
        let y = 0;
        let z = 0;

        function visit(coords) {

            if (!Array.isArray(coords)) return;

            if (
                Number.isFinite(coords[0]) &&
                Number.isFinite(coords[1])
            ) {

                const v = visualVector(
                    coords[1],
                    coords[0]
                );

                x += v[0];
                y += v[1];
                z += v[2];

            } else {

                coords.forEach(visit);
            }
        }

        visit(feature.geometry?.coordinates);

        if (Math.hypot(x, y, z) < 1e-8) {
            continue;
        }

        const d = VISUAL_CONFIG.gridDegrees;

        const lat =
            Math.atan2(z, Math.hypot(x, y)) /
            visualRad;

        const lng =
            Math.atan2(y, x) / visualRad;

        const a = Math.min(
            180 / d - 1,
            Math.floor((lat + 90) / d)
        );

        const b = Math.min(
            360 / d - 1,
            Math.floor((lng + 180) / d)
        );

        const key = a + ',' + b;

        cells.set(key, {
            lat: -90 + (a + 0.5) * d,
            lng: -180 + (b + 0.5) * d
        });
    }

    return [...cells.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, cell]) => cell);
}


function visualFront(cell, view) {

    const a = visualVector(
        cell.lat,
        cell.lng
    );

    const b = visualVector(
        view.lat,
        view.lng
    );

    return a.reduce(
        (sum, value, i) => sum + value * b[i],
        0
    ) > 1 / (1 + view.altitude) + 0.015;
}


// ==========================================================
// VISUAL EFFECTS CONTROLLER
// ==========================================================

function configureVisualEffects() {

    const el = id => document.getElementById(id);

    const canvas = el('visual-canvas');
    const stage = el('stage');

    const sweep = el('visual-sweep');
    const dots = el('visual-dots');
    const rings = el('visual-rings');
    const intensity = el('visual-intensity');

    const note = el('visual-note');
    const legend = el('visual-legend');

    const reduced = matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    const controls = [
        sweep,
        dots,
        rings,
        intensity
    ];

    const ctx = canvas.getContext('2d');

    let timer = null;
    let failure = false;

    const start = performance.now();


    function stop() {

        if (timer !== null) {
            clearTimeout(timer);
        }

        timer = null;
        canvas.hidden = true;
    }


    function fail() {

        stop();

        failure = true;

        controls.forEach(
            control => control.disabled = true
        );

        legend.hidden = true;

        note.textContent =
            'Visual effects unavailable. Globe remains operational.';
    }


    if (
        !ctx ||
        typeof earth.getScreenCoords !== 'function'
    ) {

        fail();
        return;
    }


    function active() {

        return Boolean(
            !failure &&
            !paused &&
            !globeOffscreen &&
            !document.hidden &&
            !reduced.matches &&
            sweep.checked
        );
    }


    function circle(
        x,
        y,
        radius,
        fill,
        stroke,
        lineWidth = 1
    ) {

        ctx.beginPath();

        ctx.arc(
            x,
            y,
            radius,
            0,
            visualTau
        );

        if (fill) {

            ctx.fillStyle = fill;
            ctx.fill();
        }

        if (stroke) {

            ctx.strokeStyle = stroke;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
        }
    }


    // ======================================================
    // DRAW EFFECTS
    // ======================================================

    function draw() {

        timer = null;

        if (!active()) {

            stop();
            return;
        }

        try {

            const w = stage.clientWidth;
            const h = stage.clientHeight;

            if (w && h) {

                const scale = Math.min(
                    1,
                    VISUAL_CONFIG.maxCanvasWidth / w
                );

                const cw = Math.max(
                    1,
                    Math.round(w * scale)
                );

                const ch = Math.max(
                    1,
                    Math.round(h * scale)
                );

                if (canvas.width !== cw) {
                    canvas.width = cw;
                }

                if (canvas.height !== ch) {
                    canvas.height = ch;
                }

                ctx.setTransform(
                    cw / w,
                    0,
                    0,
                    ch / h,
                    0,
                    0
                );

                ctx.clearRect(0, 0, w, h);

                const view = earth.pointOfView();

                const strength =
                    VISUAL_CONFIG.intensity[
                        intensity.value
                    ] || 0.55;

                const t = performance.now() - start;

                const c = earth.getScreenCoords(
                    view.lat,
                    view.lng,
                    0
                );

                // Project a horizon point to obtain
                // the globe's visible screen radius.

                const p = view.lat * visualRad;
                const l = view.lng * visualRad;

                const arc = Math.acos(
                    1 / (1 + view.altitude)
                );

                const lat = Math.asin(
                    Math.sin(p) * Math.cos(arc)
                );

                const lng = l + Math.atan2(
                    Math.sin(arc) * Math.cos(p),
                    Math.cos(arc) -
                    Math.sin(p) * Math.sin(lat)
                );

                const limb = earth.getScreenCoords(
                    lat / visualRad,
                    lng / visualRad,
                    0
                );

                const r = Math.hypot(
                    limb.x - c.x,
                    limb.y - c.y
                );

                if (Number.isFinite(r) && r > 4) {

                    ctx.save();

                    ctx.beginPath();

                    ctx.arc(
                        c.x,
                        c.y,
                        r,
                        0,
                        visualTau
                    );

                    ctx.clip();


                    // ======================================
                    // RADAR SWEEP
                    // ======================================

                    if (sweep.checked) {

                        const angle =
                            t /
                            VISUAL_CONFIG.sweepMs *
                            visualTau;

                        for (let i = 0; i < 8; i++) {

                            ctx.beginPath();

                            ctx.moveTo(c.x, c.y);

                            ctx.arc(
                                c.x,
                                c.y,
                                r,
                                angle - (i + 1) * 0.075,
                                angle - i * 0.075
                            );

                            ctx.closePath();

                            ctx.fillStyle =
                                'rgba(71,217,251,' +
                                (
                                    0.15 *
                                    strength *
                                    (8 - i) / 8
                                ) +
                                ')';

                            ctx.fill();
                        }

                        ctx.beginPath();

                        ctx.moveTo(
                            c.x,
                            c.y
                        );

                        ctx.lineTo(
                            c.x + Math.cos(angle) * r,
                            c.y + Math.sin(angle) * r
                        );

                        ctx.strokeStyle =
                            'rgba(71,217,251,' +
                            0.75 * strength +
                            ')';

                        ctx.lineWidth = 1.2;

                        ctx.stroke();
                    }


                    ctx.restore();
                }

                canvas.hidden = false;
            }

            timer = setTimeout(
                draw,
                socEffectInterval(
                    VISUAL_CONFIG.interval[
                        el('quality').value
                    ] || 125
                )
            );

        } catch (error) {

            console.warn(
                'Sentinel optional effects:',
                error
            );

            fail();
        }
    }


    // ======================================================
    // CONTROL AND SUSPENSION
    // ======================================================

    syncVisualEffects = function() {

        if (failure) return;

        const real = radarMode();

        const blocked =
            paused || reduced.matches;

        sweep.disabled = blocked;

        // Retain old saved-settings IDs without rendering points.

        dots.disabled = true;
        rings.disabled = true;

        intensity.disabled = blocked;

        legend.hidden = !active();

        legend.textContent =
            'Decorative radar sweep; not measured activity';

        note.textContent = reduced.matches

            ? 'Disabled by reduced-motion preference.'

            : real

                ? 'Country fills represent reported shares. The radar sweep is decorative.'

                : 'Fictional trajectories retain their own markers and rings.';

        if (!active()) {

            stop();
            return;
        }

        if (timer === null) {
            draw();
        }
    };


    controls.forEach(control => {

        control.addEventListener(
            'change',
            syncVisualEffects
        );
    });

    el('map-mode').addEventListener(
        'change',
        syncVisualEffects
    );

    reduced.addEventListener(
        'change',
        syncVisualEffects
    );

    syncVisualEffects();
}


// ==========================================================
// OFFLINE TEST SUPPORT
// ==========================================================

if (
    typeof module !== 'undefined' &&
    module.exports
) {

    module.exports = {
        visualCells,
        visualFront,
        VISUAL_CONFIG
    };
}
