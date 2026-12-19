'use strict';

// ==========================================================
// CONFIGURATION
// ==========================================================

const LIVE_EVENTS = Object.freeze({
    pollInterval: 3000,
    animationInterval: 250,
    lifetime: 10000,
    maxActive: 40,
    maxQueue: 36,
    maxBatch: 32,
    maxAge: 30,
    historyAge: 900,
    historyLimit: 40000,
    historyEvery: 4,
    labelFar: 1.8,
    labelMedium: 0.95,
    labelNear: 0.48,
    staleAfter: 25000,

    colors: {
        authentication: '#ffb45d',
        exploit: '#ff537d',
        scan: '#49dafc',
        web: '#57e0a0',
        remoteDesktop: '#ffdf76',
        database: '#648dff',
        fileSharing: '#fa79dd',
        voip: '#c1e765',
        other: '#b692ff'
    }
});


function liveCategory(event) {

    const kind = String(
        event.kind || ''
    ).toLowerCase();

    const service = String(
        event.service || ''
    ).toLowerCase();

    const combined = kind + ' ' + service;
    const colors = LIVE_EVENTS.colors;

    // Specific observed behavior takes priority over service.

    if (/exploit|inject|payload|shell|rce|command/.test(kind)) {

        return [
            'Exploit / payload',
            colors.exploit
        ];
    }

    if (/scan|probe|fingerprint|reconnaissance|fuzzing/.test(kind)) {

        return [
            'Scan / probe',
            colors.scan
        ];
    }

    if (/rdp|vnc/.test(combined)) {

        return [
            'Remote desktop activity',
            colors.remoteDesktop
        ];
    }

    if (/sip|voip/.test(combined)) {

        return [
            'VoIP activity',
            colors.voip
        ];
    }

    if (/smb|netbios|cifs/.test(combined)) {

        return [
            'File-sharing activity',
            colors.fileSharing
        ];
    }

    if (
        /mysql|mariadb|redis|mongodb|postgres|mssql|elasticsearch/
            .test(combined)
    ) {

        return [
            'Database activity',
            colors.database
        ];
    }

    if (/http|web/.test(combined)) {

        return [
            'Web activity',
            colors.web
        ];
    }

    if (/auth|login|brute|credential|ntlm|password/.test(kind)) {

        return [
            'Authentication',
            colors.authentication
        ];
    }

    return [
        'Other observation',
        colors.other
    ];
}


// Calculate a representative position inside country geometry.
// These positions are not individual attacker or sensor addresses.

// Browser-local observation retention.
// Never used by the live rankings.

const LIVE_PRIORITY_REGIONS = [

    new Set(
        'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split(' ')
    ),

    new Set(
        'AR BO BR CL CO EC GY PY PE SR UY VE'.split(' ')
    ),

    new Set(
        'AU NZ FJ PG SB VU NC WS TO TV KI FM MH PW NR'.split(' ')
    )

];

const liveKey = e => e.provider + ':' + e.id;

const liveRetained = (e, now) =>
    now - e.ts > LIVE_EVENTS.maxAge;

const liveRegion = (e, codes) =>
    codes.has(e.source) || codes.has(e.target);


function liveValid(e, now) {

    const country = c =>
        c === null ||
        (
            typeof c === 'string' &&
            /^[A-Z]{2}$/.test(c)
        );

    return e &&
        ['offseq', 'ttpsec'].includes(e.provider) &&
        typeof e.id === 'string' &&
        e.id.length > 0 &&
        Number.isFinite(e.ts) &&
        e.ts >= now - LIVE_EVENTS.historyAge &&
        e.ts <= now + 5 &&
        typeof e.kind === 'string' &&
        typeof e.service === 'string' &&
        typeof e.severity === 'string' &&
        country(e.source) &&
        country(e.target) &&
        (e.source || e.target);
}


function liveRemember(cache, seen, events, now) {

    for (const e of events) {

        if (!liveValid(e, now)) continue;

        const key = liveKey(e);
        const previous = cache.get(key);

        if (!previous) {

            cache.set(key, e);

        } else if (e.geo_sample && !previous.geo_sample) {

            cache.set(key, {
                ...previous,
                geo_sample: true
            });
        }
    }

    for (const [key, e] of cache) {

        if (e.ts < now - LIVE_EVENTS.historyAge) {

            cache.delete(key);
        }
    }

    if (cache.size > LIVE_EVENTS.historyLimit) {

        const oldest = [...cache.values()].sort(
            (a,b) => a.ts-b.ts
        );

        for (const e of oldest.slice(
            0, cache.size-LIVE_EVENTS.historyLimit
        )) {

            cache.delete(liveKey(e));
        }
    }

    for (const [key, ts] of seen) {

        if (ts < now - LIVE_EVENTS.historyAge) {

            seen.delete(key);
        }
    }
}


function livePick(pool, limit) {

    const priority = e =>
        LIVE_PRIORITY_REGIONS.some(
            r => liveRegion(e,r)
        );

    const sorted = [...pool].sort((a,b) =>

        Number(priority(b))-Number(priority(a)) ||

        Number(Boolean(b.geo_sample))-
        Number(Boolean(a.geo_sample)) ||

        b.ts-a.ts
    );

    const routes = new Set();
    const groups = new Map();
    const result = [];

    const route = e => [
        e.provider,
        liveCategory(e)[0],
        e.source,
        e.target
    ].join(':');

    function take(e) {

        if (
            !e ||
            result.length >= limit ||
            routes.has(route(e))
        ) return;

        routes.add(route(e));
        result.push(e);
    }

    // Reserve opportunities for underrepresented regions.

    for (const region of LIVE_PRIORITY_REGIONS) {

        take(sorted.find(e =>
            liveRegion(e,region) &&
            !routes.has(route(e))
        ));
    }

    // Preserve independent provider diversity.

    for (const provider of ['ttpsec','offseq']) {

        take(sorted.find(e =>
            e.provider === provider &&
            !routes.has(route(e))
        ));
    }

    const distinct = new Set();

    for (const e of sorted) {

        if (distinct.has(route(e))) continue;

        distinct.add(route(e));

        const key =
            e.provider + ':' + liveCategory(e)[0];

        if (!groups.has(key)) {

            groups.set(key,[]);
        }

        groups.get(key).push(e);
    }

    while (result.length < limit) {

        let added = false;

        for (const group of groups.values()) {

            while (
                group.length &&
                routes.has(route(group[0]))
            ) {

                group.shift();
            }

            if (
                group.length &&
                result.length < limit
            ) {

                take(group.shift());
                added = true;
            }
        }

        if (!added) break;
    }

    return result;
}


function liveBatch(cache, seen, enabled, now) {

    const pool = [...cache.values()].filter(e =>

        liveValid(e,now) &&
        !seen.has(liveKey(e)) &&
        enabled.has(liveCategory(e)[1])
    );

    const fresh = livePick(

        pool.filter(e => !liveRetained(e,now)),

        LIVE_EVENTS.maxBatch
    );

    const older = livePick(

        pool.filter(e => liveRetained(e,now)),

        LIVE_EVENTS.maxBatch
    );

    const result = [];

    const limit = Math.min(
        LIVE_EVENTS.maxBatch,
        LIVE_EVENTS.maxQueue
    );

    while (
        result.length < limit &&
        (fresh.length || older.length)
    ) {

        const historical = older.length && (
            !fresh.length ||
            (result.length+1)%LIVE_EVENTS.historyEvery===0
        );

        result.push(
            (historical ? older : fresh).shift()
        );
    }

    return result;
}


function liveDisplayColor(event, now) {

    const color = liveCategory(event)[1];

    if (!liveRetained(event,now)) return color;

    // Dim retained observations without losing category hue.

    return '#' + [1,3,5].map(i =>

        Math.round(
            parseInt(color.slice(i,i+2),16)*0.55
        ).toString(16).padStart(2,'0')

    ).join('');
}


function liveLabelTier(altitude) {

    return altitude <= LIVE_EVENTS.labelNear ? 3 :
        altitude <= LIVE_EVENTS.labelMedium ? 2 :
        altitude <= LIVE_EVENTS.labelFar ? 1 : 0;
}


function liveAnchor(feature) {

    const geometry = feature.geometry;

    if (!geometry) return null;

    const polygons =
        geometry.type === 'Polygon'
            ? [geometry.coordinates]
            : geometry.type === 'MultiPolygon'
                ? geometry.coordinates
                : [];

    let best = null;
    let width = 0;

    for (const polygon of polygons) {

        const ring = polygon[0];

        if (!ring || ring.length < 4) continue;

        const ys = ring.map(point => point[1]);
        const min = Math.min(...ys);
        const max = Math.max(...ys);

        for (let k = 1; k < 12; k++) {

            const lat = min + (max - min) * k / 12;
            const xs = [];

            for (const boundary of polygon) {

                for (let i = 1; i < boundary.length; i++) {

                    const [a, b] = boundary[i - 1];
                    const [c, d] = boundary[i];

                    if (Math.abs(a - c) > 180) continue;

                    if ((b > lat) !== (d > lat)) {

                        xs.push(
                            a + (lat - b) * (c - a) / (d - b)
                        );
                    }
                }
            }

            if (xs.length % 2) continue;

            xs.sort((a, b) => a - b);

            for (let i = 0; i + 1 < xs.length; i += 2) {

                const size = xs[i + 1] - xs[i];

                if (size > width && size < 180) {

                    width = size;

                    best = {
                        lat,
                        lng: (xs[i] + xs[i + 1]) / 2,
                        span: size
                    };
                }
            }
        }
    }

    return best;
}



// Configure the original geometry without running
// the old fictional event generator.

function configureLiveGeometry(globe) {

    const reduced = matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    globe
        .arcColor('color')
        .arcStroke(0.45)
        .arcAltitudeAutoScale(0.32)
        .arcsTransitionDuration(0)

        .pointColor('color')
        .pointAltitude(0.015)
        .pointRadius(0.55)
        .pointsTransitionDuration(0)

        .ringColor(data => t => {

            const n = parseInt(
                data.color.slice(1),
                16
            );

            return 'rgba(' + [
                (n >> 16) & 255,
                (n >> 8) & 255,
                n & 255,
                0.8 * (1 - t)
            ].join(',') + ')';
        })

        .ringMaxRadius(3)
        .ringPropagationSpeed(2.5)
        .ringRepeatPeriod(1700)
        .ringResolution(24);

    function updateMotion() {

        globe
            .arcDashLength(
                reduced.matches ? 1 : 0.78
            )
            .arcDashGap(
                reduced.matches ? 0 : 0.22
            )
            .arcDashAnimateTime(
                reduced.matches ? 0 : 2000
            );
    }

    reduced.addEventListener(
        'change',
        updateMotion
    );

    updateMotion();
}


function configureLiveEvents(globe) {

    const mode = document.getElementById('map-mode');
    const strip = document.getElementById('live-event-ticker');
    const status = document.getElementById('live-event-status');
    const list = document.getElementById('live-event-list');
    const detail = document.getElementById('live-event-detail');

    const motion = matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    const names = new Intl.DisplayNames(
        ['en'],
        {type: 'region'}
    );

    const anchors = new Map();
    const seen = new Map();
    const archive = new Map();

    const enabled = new Set(
        Object.values(LIVE_EVENTS.colors)
    );

    const filterButtons = [
        ...strip.querySelectorAll('[data-live-color]')
    ];

    let tickerSignature = '';
    let lastPrune = 0;

    let queue = [];
    let active = [];
    let recent = [];

    let generation = 0;
    let busy = false;
    let lastSuccess = 0;
    let state = 'waiting';
    let providerStatus = '';

    const real = () => true;

    const countryName = code =>
        code ? names.of(code) || code : 'Unknown';

    const providerName = event =>
        event.provider === 'ttpsec' ? 'TTPSEC' : 'OffSeq';

    const eventLocation = event =>
        event.source && event.target
            ? countryName(event.source)
                + ' → '
                + countryName(event.target)
            : countryName(event.source || event.target)
                + (event.source ? ' (source)' : ' (destination)');

    const eventText = event =>
        new Date(event.ts * 1000)
            .toISOString()
            .replace('T', ' ')
            .slice(0, 19)
        + ' UTC · '
        + eventLocation(event)
        + ' · '
        + event.kind.replaceAll('_', ' ')
        + ' · '
        + providerName(event)
        + (
            liveRetained(event,Date.now()/1000)
                ? ' · RETAINED'
                : ' · FRESH'
        );

    const countryLabels = [];

    for (const feature of countries) {

        const id = radarFeatureId(feature);
        const anchor = liveAnchor(feature);

        if (anchor && id !== '000') {
            anchors.set(id, {
                lat: anchor.lat,
                lng: anchor.lng
            });

            const name = feature.properties?.name;

            if (name && name !== 'Antarctica') {

                countryLabels.push({
                    ...anchor,
                    name
                });
            }
        }
    }

    // Public geographic reference positions for jurisdictions
    // missing from Natural Earth 110m country geometries.

    const small = {
        SG: {lat: 1.35, lng: 103.82},
        HK: {lat: 22.30, lng: 114.17}
    };

    function point(code) {
        return anchors.get(RADAR_ISO[code]) || small[code];
    }

    let labelTier = -1;

    globe

        .labelLat('lat')
        .labelLng('lng')
        .labelText('name')
        .labelColor(() => '#b5dce9')
        .labelSize(0.85)
        .labelAltitude(0.012)
        .labelIncludeDot(false)
        .labelsTransitionDuration(0);


    function syncCountryLabels() {

        const tier = liveLabelTier(
            globe.pointOfView().altitude
        );

        if (tier === labelTier) return;

        labelTier = tier;

        const minSpan =
            tier === 1 ? 12 :
            tier === 2 ? 4 : 0;

        globe.labelsData(

            tier
                ? countryLabels.filter(
                    e => e.span >= minSpan
                )
                : []
        );
    }

    syncCountryLabels();


    function inspect(event, focus = false) {

        detail.textContent =
            eventText(event)
            + ' · '
            + event.severity
            + ' · '
            + event.service
            + ' · '
            + liveCategory(event)[0]
            + (event.source && event.target
                ? ' · Country-level route'
                : ' · Single reported country');

        if (focus) {

            const location =
                point(event.target) || point(event.source);

            if (location) {

                globe.pointOfView({
                    ...location,
                    altitude: globe.pointOfView().altitude
                }, 700);
            }
        }
    }

    function labels() {

        globe
            .arcLabel(data =>
                data.event
                    ? eventText(data.event)
                    : 'Fictional simulation event'
            )

            .pointLabel(data =>
                data.event
                    ? eventText(data.event)
                    : 'Fictional display marker'
            )

            .onPointClick(data => {
                if (real() && data.event) {
                    inspect(data.event);
                }
            })

            .onArcClick(data => {
                if (real() && data.event) {
                    inspect(data.event);
                }
            });
    }

    function draw() {

        const arcs = [];
        const markers = [];

        for (const item of active) {

            if (item.arc) arcs.push(item.arc);

            for (const marker of item.markers) {

                if (!markers.some(existing =>
                    existing.lat === marker.lat &&
                    existing.lng === marker.lng
                )) {

                    markers.push(marker);
                }
            }
        }

        globe
            .arcsData(arcs)
            .pointsData(markers)
            .ringsData(
                motion.matches
                    ? []
                    : markers.flatMap(marker => marker.pulseRings)
            );
    }

    function makeActive(event, now) {

        const origin = point(event.source);
        const target = point(event.target);
        const color = liveDisplayColor(
            event, now/1000
        );

        const arc =
            origin && target && event.source !== event.target
                ? {
                    startLat: origin.lat,
                    startLng: origin.lng,
                    endLat: target.lat,
                    endLng: target.lng,
                    color,
                    event
                }
                : null;

        return {
            event,
            retained: liveRetained(event, now/1000),

            expires: Math.min(
                now + LIVE_EVENTS.lifetime,
                (event.ts + LIVE_EVENTS.historyAge)*1000
            ),
            arc,

            markers: [origin, target]
                .filter(Boolean)
                .map(location => {

                    const marker = {
                        ...location,
                        color,
                        event
                    };

                    marker.pulseRings = [
                        1.00,
                        0.96,
                        0.56
                    ].map(pulseScale => ({
                        ...location,
                        color,
                        event,
                        pulseScale
                    }));

                    return marker;
                })
        };
    }

    function renderTicker() {

        tickerSignature =
            recent.map(eventText).join('|');

        list.replaceChildren();

        for (const event of recent) {

            const button = document.createElement('button');

            button.type = 'button';
            button.textContent = eventText(event);

            button.style.borderLeftColor =
                liveDisplayColor(event,Date.now()/1000);

            button.classList.toggle(
                'retained-event',
                liveRetained(event,Date.now()/1000)
            );

            button.addEventListener(
                'click',
                () => inspect(event, true)
            );

            list.append(button);
        }
    }

    async function poll() {

        if (!real() || busy || document.hidden) return;

        busy = true;

        const current = generation;

        try {

            const response = await fetch(
                'data/live-events.json',
                {
                    cache: 'no-store',
                    signal: AbortSignal.timeout(8000)
                }
            );

            if (!response.ok) throw Error();

            const data = await response.json();
            const now = Date.now() / 1000;

            if (current !== generation || !real()) return;

            if (
                data.state !== 'ok' ||
                !Number.isFinite(data.fetched) ||
                Math.abs(now - data.fetched) > 25 ||
                !Array.isArray(data.events)
            ) {

                throw Error();
            }

            lastSuccess = Date.now();
            state = 'receiving';

            providerStatus = data.providers
                ? 'OffSeq: ' + data.providers.offseq
                    + ' | TTPSEC: ' + data.providers.ttpsec
                : 'OffSeq';

            updateCountryRankings(
                data.rank_events,
                data.rank_available === true
            );

            liveRemember(
                archive, seen, data.events, now
            );

            queue = liveBatch(
                archive, seen, enabled, now
            );

        } catch {

            if (current === generation) {
                state = 'unavailable';
                queue = [];

                updateCountryRankings([], false);
            }

        } finally {

            busy = false;
        }
    }

    function tick() {

        if (!real()) return;

        const now = Date.now();

        const good =
            state === 'receiving' &&
            now - lastSuccess < LIVE_EVENTS.staleAfter;

        status.textContent =
            good ? 'Connected' : 'Disconnected';

        status.title = good
            ? providerStatus
            : 'Live feed unavailable';

        status.dataset.state =
            good ? 'connected' : 'disconnected';

        const header = document.getElementById('header-mode');

        header.textContent =
            good ? 'LIVE EVENTS' : 'LIVE FEED OFFLINE';

        const headerBadge = header.closest('.mode');

        if (headerBadge) {

            headerBadge.dataset.liveState =
                good ? 'connected' : 'disconnected';
        }

        document.getElementById('activity-label').textContent =
            'OBSERVED SENSOR EVENTS';

        if (!good) queue = [];

        if (
            now-lastPrune >= LIVE_EVENTS.pollInterval
        ) {

            liveRemember(archive,seen,[],now/1000);
            lastPrune = now;
        }

        recent = recent.filter(e =>

            e.ts >= now/1000-LIVE_EVENTS.historyAge
        );

        if (
            tickerSignature !==
            recent.map(eventText).join('|')
        ) renderTicker();

        if (document.hidden || paused || globeOffscreen) {

            queue = [];

            if (active.length) {
                active = [];
                draw();
            }

            return;
        }

        syncCountryLabels();

        const before = active.length;

        active = active.filter(
            item => item.expires > now
        );

        let changed = before !== active.length;

        for (const item of active) {

            const retained = liveRetained(
                item.event,now/1000
            );

            if (retained === item.retained) continue;

            item.retained = retained;

            const color = liveDisplayColor(
                item.event,now/1000
            );

            if (item.arc) item.arc.color = color;

            for (const marker of item.markers) {

                marker.color = color;

                for (const ring of marker.pulseRings) {

                    ring.color = color;
                }
            }

            changed = true;
        }

        queue = queue.filter(
            event => liveValid(event,now/1000) &&
                enabled.has(liveCategory(event)[1]) &&
                !seen.has(liveKey(event))
        );

        if (good && queue.length) {

            const event = queue.shift();

            seen.set(liveKey(event),event.ts);

            active.push(makeActive(event, now));

            active = active.slice(
                -LIVE_EVENTS.maxActive
            );

            recent = [event, ...recent].slice(0, 3);

            changed = true;

            renderTicker();
        }

        if (changed) draw();
    }

    function switchMode() {

        generation++;

        queue = [];
        active = [];
        recent = [];

        lastSuccess = 0;
        state = 'waiting';

        strip.hidden = !real();

        if (real()) {

            labels();
            draw();
            renderTicker();

            detail.textContent =
                'Select a recent event or globe marker.';

            poll();
        }
    }

    // Live event rings sit above the country polygons.
    // Preserve existing demonstration ring settings.

    globe
        .ringAltitude(data =>
            data.event ? 0.018 : 0.0015
        )
        .ringMaxRadius(data =>
            data.event ? 5 * (data.pulseScale || 1) : 3
        )
        .ringPropagationSpeed(data =>
            data.event ? 3 * (data.pulseScale || 1) : 2.5
        )
        .ringRepeatPeriod(data =>
            data.event ? 1500 : 1700
        );

    labels();

    for (const button of filterButtons) {

        button.addEventListener('click', () => {

            const color = button.dataset.liveColor;

            if (enabled.has(color)) {

                enabled.delete(color);

            } else {

                enabled.add(color);
            }

            button.setAttribute(
                'aria-pressed',
                String(enabled.has(color))
            );

            const allowed = e =>
                enabled.has(liveCategory(e)[1]);

            active = active.filter(
                item => allowed(item.event)
            );

            recent = recent.filter(allowed);

            queue = liveBatch(
                archive,
                seen,
                enabled,
                Date.now()/1000
            );

            detail.textContent =
                'Select a recent event or globe marker.';

            renderTicker();
            draw();
        });
    }

    mode.addEventListener('change', switchMode);

    switchMode();

    setInterval(poll, LIVE_EVENTS.pollInterval);
    setInterval(tick, LIVE_EVENTS.animationInterval);
}
