'use strict';

// CONFIGURATION: snapshot freshness, not source publication frequency.

const KEV_POLL_MS = 30000;
const KEV_AGING_MINUTES = 120;
const KEV_STALE_MINUTES = 1440;

let kevRefreshRunning = false;

function snapshotAge(timestamp,now=Date.now()) {
    const parsed = Date.parse(timestamp);

    if (!timestamp || !Number.isFinite(parsed)) {
        return {
            label: 'Unavailable',
            state: 'unknown'
        };
    }

    const delta = now-parsed;

    if (delta < -60000) {
        return {
            label: 'Clock mismatch',
            state: 'unknown'
        };
    }

    const minutes = Math.max(
        0,
        Math.floor(delta/60000)
    );

    const state =
        minutes >= KEV_STALE_MINUTES ? 'stale' :
        minutes >= KEV_AGING_MINUTES ? 'aging' :
        'fresh';

    const age = minutes < 60
        ? minutes+'m'
        : Math.floor(minutes/60)+'h '+(minutes%60)+'m';

    return {
        label: age+' · '+state,
        state
    };
}

async function refreshKevPanel() {
    if (kevRefreshRunning || document.hidden) return;

    kevRefreshRunning = true;

    const el = id => document.getElementById(id);

    try {
        const fetchedAt = await loadKevSummary();
        const age = snapshotAge(fetchedAt);

        el('kev-age').textContent = age.label;
        el('kev-age').dataset.state = age.state;

        let status = null;

        try {
            const response = await fetch(
                'data/kev-status.json',
                {cache:'no-store'}
            );

            if (response.ok) {
                status = await response.json();
            }

        } catch {
            // Local status unavailable; do not infer connectivity.
        }

        const valid = status &&
            ['success','failed'].includes(status.state) &&
            Number.isFinite(Date.parse(status.lastAttempt));

        el('kev-attempt').textContent = valid
            ? new Date(status.lastAttempt)
                .toISOString().slice(0,19)+' UTC'
            : 'Not recorded';

        el('kev-result').textContent = valid
            ? (
                status.state === 'success'
                ? 'Last refresh succeeded'
                : 'Last refresh failed'
            )
            : 'No refresh result yet';

        el('kev-result').dataset.state = valid
            ? status.state
            : 'unknown';

    } finally {
        kevRefreshRunning = false;
    }
}
