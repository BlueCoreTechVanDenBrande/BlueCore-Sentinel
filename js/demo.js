'use strict';

// CONFIGURATION
// Fictional illustration coordinates, not observations.

const DEMO = Object.freeze({
    initialCount: 5,
    maxActive: 8,
    interval: 1500,
    minLifetime: 5,
    maxLifetime: 9,
    duration: 2600,
    pulsePeriod: 1700,

    palette: [
        '#ffad5c',
        '#ff587d',
        '#47d9fb'
    ],

    anchors: [
        [45,-42],
        [48,14],
        [5,55],
        [-28,-25],
        [-23,84],
        [38,145],
        [28,-145],
        [-39,155],
        [12,-30],
        [58,-8],
        [-12,110],
        [35,72]
    ]
});

function createDemoEngine(random = Math.random) {
    let clock = 0;
    let serial = 0;
    let routes = [];

    const pick = n => Math.floor(random() * n);

    function generate() {
        const a = pick(DEMO.anchors.length);

        const b = (
            a + 1 + pick(DEMO.anchors.length - 1)
        ) % DEMO.anchors.length;

        const [startLat,startLng] = DEMO.anchors[a];
        const [endLat,endLng] = DEMO.anchors[b];

        const color = DEMO.palette[
            pick(DEMO.palette.length)
        ];

        const lifetime = DEMO.minLifetime +
            pick(DEMO.maxLifetime - DEMO.minLifetime + 1);

        return {
            id: ++serial,
            startLat,
            startLng,
            endLat,
            endLng,
            color,

            expires: clock + lifetime,

            marker: {
                lat: endLat,
                lng: endLng,
                color
            }
        };
    }

    for (let i = 0; i < DEMO.initialCount; i++) {
        routes.push(generate());
    }

    return {
        current: () => routes.slice(),

        tick() {
            clock++;

            routes = routes.filter(
                r => r.expires > clock
            );

            routes.push(generate());

            routes = routes.slice(-DEMO.maxActive);

            return routes.slice();
        }
    };
}

function configureDemo(globe) {
    const toggle = document.getElementById('demo-paths');
    const status = document.getElementById('demo-status');
    const pause = document.getElementById('pause');

    const motion = matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    const engine = createDemoEngine();
    const history = createDemoHistory();

    globe
        .arcColor('color')
        .arcStroke(0.28)
        .arcAltitudeAutoScale(0.32)
        .arcLabel(() => 'Fictional simulation event')
        .arcsTransitionDuration(0)

        .pointColor('color')
        .pointAltitude(0.015)
        .pointRadius(0.55)
        .pointLabel(() => 'Fictional display marker')
        .pointsTransitionDuration(0)

        .ringColor(d => t => {
            const n = parseInt(d.color.slice(1),16);

            return 'rgba(' + [
                (n >> 16) & 255,
                (n >> 8) & 255,
                n & 255,
                0.8 * (1-t)
            ].join(',') + ')';
        })

        .ringMaxRadius(3)
        .ringPropagationSpeed(2.5)
        .ringRepeatPeriod(DEMO.pulsePeriod)
        .ringResolution(24);

    function refresh() {
        history.observe(engine.current());
        const enabled = toggle.checked;
        const reduced = motion.matches;

        const filters = readDemoFilters();
        const routes = enabled ? filterDemoEvents(engine.current(),filters) : [];

        const markers = [
            ...new Map(
                routes.map(r => [
                    r.marker.lat + ',' + r.marker.lng,
                    r.marker
                ])
            ).values()
        ];

        globe
            .arcDashLength(reduced ? 1 : 0.55)
            .arcDashGap(reduced ? 0 : 0.45)
            .arcDashAnimateTime(
                reduced ? 0 : DEMO.duration
            )
            .arcsData(routes)
            .pointsData(markers)
            .ringsData(reduced ? [] : markers);

        status.textContent = enabled
            ? routes.length + ' of ' + engine.current().length + ' active fictional paths · ' +
                (reduced ? 'static' : 'animated')
            : 'Fictional paths hidden';
        renderDemoHistory(history.snapshot(),engine.current().length,toggle.checked,filters);
    }

    configureDemoFilters(refresh);
    toggle.addEventListener('change',refresh);
    motion.addEventListener('change',refresh);

    setInterval(() => {
        if (
            !toggle.checked ||
            document.hidden ||
            pause.getAttribute('aria-pressed') === 'true'
        ) {
            return;
        }

        engine.tick();
        refresh();

    }, DEMO.interval);

    refresh();
}
