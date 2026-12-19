'use strict';

// ISO alpha-2 to numeric identifiers used by the
// existing Natural Earth / world-atlas geography.

const RADAR_ISO = Object.fromEntries(`
AF:004 AO:024 AL:008 AE:784 AR:032 AM:051 AQ:010
TF:260 AU:036 AT:040 AZ:031 BI:108 BE:056 BJ:204 BF:854
BD:050 BG:100 BS:044 BA:070 BY:112 BZ:084 BO:068 BR:076
BN:096 BT:064 BW:072 CF:140 CA:124 CH:756 CL:152
CN:156 CI:384 CM:120 CD:180 CG:178 CO:170 CR:188 CU:192
CY:196 CZ:203 DE:276 DJ:262 DK:208 DO:214 DZ:012
EC:218 EG:818 ER:232 EH:732 ES:724 EE:233 ET:231 FI:246
FJ:242 FK:238 FR:250 GA:266 GB:826 GE:268 GH:288
GN:324 GM:270 GW:624 GQ:226 GR:300 GL:304 GT:320 GY:328
HN:340 HR:191 HT:332 HU:348 ID:360 IN:356 IE:372
IR:364 IQ:368 IS:352 IL:376 IT:380 JM:388 JO:400 JP:392
KZ:398 KE:404 KG:417 KH:116 KR:410 KW:414 LA:418
LB:422 LR:430 LY:434 LK:144 LS:426 LT:440 LU:442 LV:428
MA:504 MD:498 MG:450 MX:484 MK:807 ML:466 MM:104
ME:499 MN:496 MZ:508 MR:478 MW:454 MY:458 NA:516 NC:540
NE:562 NG:566 NI:558 NL:528 NO:578 NP:524 NZ:554
OM:512 PK:586 PA:591 PE:604 PH:608 PG:598 PL:616 PR:630
KP:408 PT:620 PY:600 PS:275 QA:634 RO:642 RU:643
RW:646 SA:682 SD:729 SN:686 SB:090 SL:694 SV:222 SO:706
RS:688 SS:728 SR:740 SK:703 SI:705 SE:752 SZ:748
SY:760 TD:148 TG:768 TH:764 TJ:762 TM:795 TL:626 TT:780
TN:788 TR:792 TW:158 TZ:834 UG:800 UA:804 UY:858
US:840 UZ:860 VE:862 VN:704 VU:548 YE:887 ZA:710
ZM:894 ZW:716
`.trim().split(/\s+/).map(s => s.split(':')));


// ==========================================================
// CONFIGURATION
// ==========================================================

const RADAR_CONFIG = Object.freeze({
    refreshInterval: 60000,
    maxCountries: 250,

    colors: {
        missing: '#182b39',
        low: '#167c96',
        medium: '#46c9db',
        elevated: '#ffad5c',
        highest: '#ef6477'
    }
});

let radarSnapshot = null;
let radarValues = new Map();
let radarBusy = false;

const radarEl = id => document.getElementById(id);

function radarMode() {
    return true;
}


// ==========================================================
// SNAPSHOT VALIDATION
// ==========================================================

function validRadar(data) {

    if (!data ||
        data.schema !== 1 ||
        data.source !== 'Cloudflare Radar' ||
        data.metric !== 'layer7_origin_percentage' ||
        !data.countries ||
        typeof data.countries !== 'object' ||
        Array.isArray(data.countries)) {

        return false;
    }

    const dates = [
        data.period_start,
        data.period_end,
        data.provider_updated,
        data.retrieved
    ];

    if (!dates.every(d =>
        typeof d === 'string' &&
        Number.isFinite(Date.parse(d))
    )) return false;

    if (Date.parse(data.period_start) >=
        Date.parse(data.period_end)) return false;

    const rows = Object.entries(data.countries);

    if (!rows.length ||
        rows.length > RADAR_CONFIG.maxCountries) {

        return false;
    }

    if (!rows.every(([code,value]) =>
        /^[A-Z]{2}$/.test(code) &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= 0 && value <= 100
    )) return false;

    return rows.reduce(
        (total, [,value]) => total + value, 0
    ) <= 100.05;
}


// ==========================================================
// GEOGRAPHIC DISPLAY
// ==========================================================

function radarColor(value) {

    const colors = RADAR_CONFIG.colors;

    if (value === undefined) return colors.missing;

    if (value < 1) return colors.low;
    if (value < 5) return colors.medium;
    if (value < 10) return colors.elevated;

    return colors.highest;
}

function radarFeatureId(feature) {
    return String(feature.id || '').padStart(3, '0');
}

function renderRadarRegion() {

    if (!radarMode() || !earth) return;

    earth.polygonCapColor(feature =>
        radarColor(
            radarValues.get(radarFeatureId(feature))
        )
    );

    earth.polygonStrokeColor(feature =>
        feature === selected ? '#ffffff' : '#4696ad'
    );

    radarEl('radar-change-hud').textContent = radarMotionChangeText;
    syncRadarMotion();
    syncVisualEffects();

    if (!selected) {

        radarEl('country-info').textContent =
            'Select a country to inspect its reported aggregate.';

        return;
    }

    const value = radarValues.get(
        radarFeatureId(selected)
    );

    radarEl('country-info').textContent =
        value === undefined
        ? 'No value in the returned provider subset. This does not mean zero activity.'
        : value.toFixed(2) +
          '% of the provider’s reported aggregate for the displayed period. Not attacker attribution.';

    const delta = radarMotionChanges.get(radarFeatureId(selected));

    if (Number.isFinite(delta)) {

        radarEl('country-info').textContent +=
            ' Change from previous dataset: ' +
            (delta > 0 ? '+' : '') +
            delta.toFixed(2) +
            ' percentage points.';
    }
}

function applyRadarSnapshot(data) {

    radarMotionRememberDataset(data);

    radarSnapshot = data;

    radarValues = new Map();

    const mappedIds = new Set(
        countries.map(radarFeatureId)
    );

    Object.entries(data.countries).forEach(
        ([code,value]) => {

            const id = RADAR_ISO[code];

            if (id && mappedIds.has(id)) {
                radarValues.set(id, value);
            }
        }
    );

    radarEl('radar-period').textContent =
        data.period_start.slice(0, 10) +
        ' to ' +
        data.period_end.slice(0, 10) +
        ' UTC';

    radarEl('radar-state').textContent =
        radarValues.size + ' mapped / ' +
        Object.keys(data.countries).length +
        ' reported';

    radarEl('radar-source').textContent =
        'Snapshot loaded';

    radarEl('radar-updated').textContent =
        data.provider_updated;

    radarEl('radar-retrieved').textContent =
        data.retrieved;

    if (radarMode()) {

        radarEl('radar-region-count').textContent =
            radarValues.size;

        radarEl('radar-hud').textContent =
            'Cloudflare Radar · Historical aggregate';

        renderRadarRegion();
    }
}

function clearRadarSnapshot(message) {

    radarSnapshot = null;
    radarValues.clear();

    radarMotionSignature = null;
    radarMotionChangedAt = null;
    radarMotionChanges.clear();
    radarMotionChangeText = 'Awaiting provider snapshot';

    radarEl('radar-state').textContent = message;
    radarEl('radar-source').textContent = message;

    [
        'radar-period',
        'radar-updated',
        'radar-retrieved'
    ].forEach(id => {
        radarEl(id).textContent = 'Unavailable';
    });

    if (radarMode()) {

        radarEl('radar-region-count').textContent = '—';
        radarEl('radar-hud').textContent = message;

        renderRadarRegion();
    }
}

async function refreshRadar() {

    if (radarBusy || document.hidden) return;

    radarBusy = true;

    try {

        const response = await fetch(
            'data/radar-summary.json',
            {cache: 'no-store'}
        );

        if (!response.ok) {
            throw new Error('Snapshot unavailable.');
        }

        const data = await response.json();

        if (!validRadar(data)) {
            throw new Error('Snapshot invalid.');
        }

        applyRadarSnapshot(data);

    } catch {

        clearRadarSnapshot('RADAR UNAVAILABLE');

    } finally {
        radarBusy = false;
    }
}


// ==========================================================
// MODE SWITCHING
// ==========================================================


// ==========================================================
// RADAR MOTION CONFIGURATION
// ==========================================================

const RADAR_MOTION_CONFIG = Object.freeze({

    periodMs: 3200,

    interval: {
        eco: 500,
        balanced: 250,
        high: 150
    },

    intensity: {
        subtle: 0.12,
        standard: 0.26,
        vivid: 0.40
    },

    datasetHighlightMs: 2200,
    datasetHighlightStrength: 0.10

});

let radarMotionReady = false;
let radarMotionTimer = null;
let radarMotionApplied = false;
let radarMotionSignature = null;
let radarMotionChangedAt = null;
let radarMotionChanges = new Map();
let radarMotionChangeText = 'Awaiting provider snapshot';

const radarMotionReduced =
    matchMedia('(prefers-reduced-motion: reduce)');

function radarMotionMix(hex, amount) {

    const safeAmount = Math.max(
        0,
        Math.min(0.5, amount)
    );

    const value = hex.replace('#', '');

    const channels = [
        parseInt(value.slice(0, 2), 16),
        parseInt(value.slice(2, 4), 16),
        parseInt(value.slice(4, 6), 16)
    ];

    return '#' + channels.map(channel => {

        const mixed = Math.round(
            channel + (255 - channel) * safeAmount
        );

        return mixed.toString(16).padStart(2, '0');

    }).join('');
}


function radarMotionPalette(amount) {

    const palette = new Map();

    [
        RADAR_CONFIG.colors.low,
        RADAR_CONFIG.colors.medium,
        RADAR_CONFIG.colors.elevated,
        RADAR_CONFIG.colors.highest
    ].forEach(color => {

        palette.set(
            color,
            radarMotionMix(color, amount)
        );

    });

    return palette;
}


function radarMotionColor(value, palette) {

    const original = radarColor(value);

    // Never turn an unreported or zero-valued country
    // into an animated activity indicator.

    if (value === undefined || value <= 0) {
        return original;
    }

    return palette.get(original) || original;
}


function radarMotionAllowed() {

    return Boolean(
        radarMotionReady &&
        earth &&
        radarMode() &&
        radarSnapshot &&
        radarValues.size > 0 &&
        radarEl('radar-motion').checked &&
        !paused &&
        !globeOffscreen &&
        !document.hidden &&
        !radarMotionReduced.matches
    );
}


// Compare regions reported in both snapshots.
// Missing or newly reported values are not inferred zeros.

function radarChangedCountries(before, after, mapped) {

    const changed = new Map();

    if (!before || !after) return changed;

    for (const [code, value] of Object.entries(after.countries)) {

        const id = RADAR_ISO[code];

        if (
            id &&
            mapped.has(id) &&
            Object.hasOwn(before.countries, code) &&
            Math.abs(value - before.countries[code]) > 1e-9
        ) {
            changed.set(
                id,
                value - before.countries[code]
            );
        }
    }

    return changed;
}


function radarMotionRememberDataset(data) {

    const signature = JSON.stringify([
        data.provider_updated,
        data.period_start,
        data.period_end,
        Object.entries(data.countries).sort()
    ]);

    // Repeated retrievals must not create new activity.

    if (radarMotionSignature === signature) return;

    radarMotionChanges = radarChangedCountries(
        radarSnapshot,
        data,
        new Set(countries.map(radarFeatureId))
    );

    radarMotionChangeText = !radarSnapshot
        ? 'Country comparison: baseline loaded'
        : 'Latest snapshot: ' +
          radarMotionChanges.size +
          ' mapped shares changed';

    radarMotionChangedAt = radarMotionChanges.size
        ? performance.now()
        : null;

    radarMotionSignature = signature;
}


function radarMotionPending() {

    return radarMotionChangedAt !== null &&
        radarMotionChanges.size > 0 &&
        performance.now() - radarMotionChangedAt <
            RADAR_MOTION_CONFIG.datasetHighlightMs;
}


function radarMotionFrame() {

    radarMotionTimer = null;

    if (!radarMotionAllowed() || !radarMotionPending()) {

        syncRadarMotion();

        return;
    }

    const config = RADAR_MOTION_CONFIG;

    const intensity =
        config.intensity[
            radarEl('radar-motion-intensity').value
        ] || config.intensity.standard;

    const elapsed = performance.now() - radarMotionChangedAt;

    const brightness = intensity * Math.max(
        0,
        1 - elapsed / config.datasetHighlightMs
    );

    const palette = radarMotionPalette(brightness);

    earth.polygonCapColor(feature => {

        const value = radarValues.get(
            radarFeatureId(feature)
        );

        return radarMotionChanges.has(radarFeatureId(feature))
            ? radarMotionColor(value, palette)
            : radarColor(value);

    });

    radarMotionApplied = true;

    const quality =
        radarEl('quality').value;

    const interval =
        config.interval[quality] ||
        config.interval.eco;

    radarMotionTimer = setTimeout(
        radarMotionFrame,
        interval
    );
}


function syncRadarMotion() {

    if (!radarMotionReady) return;

    const real = radarMode();

    radarEl('radar-motion-controls').hidden = !real;

    radarEl('radar-motion').disabled =
        !real || paused || radarMotionReduced.matches;

    radarEl('radar-motion-intensity').disabled =
        !real ||
        paused ||
        radarMotionReduced.matches ||
        !radarEl('radar-motion').checked;

    if (radarMotionTimer !== null) {

        clearTimeout(radarMotionTimer);

        radarMotionTimer = null;
    }

    if (radarMotionAllowed() && radarMotionPending()) {

        radarMotionFrame();

    } else {

        if (
            earth &&
            real &&
            radarMotionApplied
        ) {

            earth.polygonCapColor(feature =>
                radarColor(
                    radarValues.get(
                        radarFeatureId(feature)
                    )
                )
            );
        }

        radarMotionApplied = false;
    }

    if (radarMotionReduced.matches) {

        radarEl('radar-motion-help').textContent =
            'Disabled by reduced-motion preference.';

    } else {

        radarEl('radar-motion-help').textContent =
            'Brief highlight only when comparable reported country shares change.';
    }
}


function configureRadarMotion() {

    if (radarMotionReady) return;

    const toggle = radarEl('radar-motion');
    const intensity = radarEl('radar-motion-intensity');

    if (
        !toggle ||
        !intensity ||
        !radarEl('radar-motion-controls') ||
        !radarEl('radar-motion-help')
    ) {
        return;
    }

    toggle.checked = !radarMotionReduced.matches;

    toggle.addEventListener(
        'change',
        syncRadarMotion
    );

    intensity.addEventListener(
        'change',
        syncRadarMotion
    );

    radarMotionReduced.addEventListener(
        'change',
        syncRadarMotion
    );

    radarMotionReady = true;

    syncRadarMotion();
}


function configureRadar() {

    const mode = radarEl('map-mode');
    const toggle = radarEl('demo-paths');

    configureRadarMotion();

    let demoPreference = true;

    function switchMode() {

        const real = radarMode();

        if (!document.body.classList.contains('radar-mode')) {
            demoPreference = toggle.checked || demoPreference;
        }

        document.body.classList.toggle(
            'radar-mode',
            real
        );

        toggle.checked = real ? false : demoPreference;

        toggle.dispatchEvent(new Event('change'));

        radarEl('header-mode').textContent =
            real ? 'INTELLIGENCE' : 'DEMONSTRATION';

        radarEl('data-mode').textContent =
            real ? 'RADAR' : 'DEMO';

        radarEl('data-mode-detail').textContent =
            real ? 'Historical provider measurements' :
                   'Fictional activity';

        radarEl('activity-label').textContent =
            real ? 'OBSERVED AGGREGATE' :
                   'FICTIONAL ACTIVITY';

        radarEl('radar-metric-name').textContent =
            real ? 'Regions with provider data' :
                   'Verified live events';

        radarEl('radar-region-count').textContent =
            real
            ? (radarSnapshot ? radarValues.size : '—')
            : '0';

        radarEl('radar-metric-detail').textContent =
            real ? 'Returned country subset' :
                   'No live attack telemetry';

        if (real) {

            radarEl('radar-hud').textContent =
                radarSnapshot ? 'Cloudflare Radar aggregate' :
                                'Awaiting provider snapshot';

            renderRadarRegion();

            refreshRadar();

        } else {

            earth.polygonStrokeColor(() => '#4696ad');

            selectCountry(selected);
        }

        syncRadarMotion();
    }

    mode.addEventListener('change', switchMode);

    radarEl('radar-refresh').addEventListener(
        'click',
        refreshRadar
    );

    document.addEventListener(
        'visibilitychange',
        () => {
            if (!document.hidden) refreshRadar();
        }
    );

    switchMode();

    setInterval(
        refreshRadar,
        RADAR_CONFIG.refreshInterval
    );
}
