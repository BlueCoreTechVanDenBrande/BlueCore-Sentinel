(() => {
    'use strict';

    // CONFIGURATION
    const UPDATE_MS = 10000;

    function utc(value) {
        const raw = String(value || '').trim()
            .replace(/\s+UTC$/i, 'Z')
            .replace(
                /^(\d{4}-\d{2}-\d{2}) /,
                '$1T'
            );

        if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
            return null;
        }

        const time = Date.parse(raw);

        return Number.isFinite(time)
            ? time
            : null;
    }

    function clock(time) {
        return new Date(time)
            .toISOString()
            .slice(0, 16)
            .replace('T', ' ') + ' UTC';
    }

    function upstream(
        loaded,
        stamp,
        ageState,
        ageText,
        resultState,
        resultText
    ) {
        if (!loaded) {
            return {
                state: 'unknown',
                label: 'No snapshot',
                detail: 'Retrieval unavailable'
            };
        }

        const time = utc(stamp);

        const known = [
            'fresh',
            'aging',
            'stale'
        ];

        const fallback = String(ageText || '')
            .match(/\b(fresh|aging|stale)\s*$/i);

        const age = known.includes(ageState)
            ? ageState
            : fallback
                ? fallback[1].toLowerCase()
                : 'unknown';

        const refresh = String(resultText || '')
            .toLowerCase();

        const failed =
            resultState === 'failed' ||
            /refresh failed/.test(refresh);

        const running =
            resultState === 'running' ||
            /refresh (running|in progress)/.test(refresh);

        const label =
            time === null
                ? 'Time unknown'
                : age === 'unknown'
                    ? 'Age unknown'
                    : age[0].toUpperCase() + age.slice(1);

        return {
            state: failed
                ? 'failed'
                : time === null
                    ? 'unknown'
                    : age,

            label: label + (
                failed
                    ? ' · refresh failed'
                    : running
                        ? ' · refreshing'
                        : ''
            ),

            detail: time === null
                ? 'Retrieval time unavailable'
                : 'Retrieved ' + clock(time)
        };
    }

    // Node regression testing support.
    if (
        typeof module === 'object' &&
        module.exports
    ) {
        module.exports = {
            utc,
            upstream
        };

        return;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const panel = document.getElementById(
            'soc-source-health'
        );

        if (!panel) return;

        const el = id =>
            document.getElementById(id);

        const text = id =>
            el(id)?.textContent.trim() || '';

        const state = id =>
            el(id)?.dataset.state || '';

        const loaded = id =>
            text(id).toLowerCase() === 'snapshot loaded';

        function paint(id, info) {
            const row = el('soc-health-' + id);

            if (!row) return;

            const label = row.querySelector(
                '.soc-health-state'
            );

            const detail = row.querySelector(
                '.soc-health-time'
            );

            if (row.dataset.state !== info.state) {
                row.dataset.state = info.state;
            }

            if (label.textContent !== info.label) {
                label.textContent = info.label;
            }

            if (detail.textContent !== info.detail) {
                detail.textContent = info.detail;
            }
        }

        function update() {
            if (
                document.hidden ||
                !document.body.classList.contains('soc-view')
            ) {
                return;
            }

            paint('radar', upstream(
                loaded('radar-source'),
                text('radar-retrieved'),
                state('radar-age'),
                text('radar-age'),
                state('radar-result'),
                text('radar-result')
            ));

            paint('kev', upstream(
                loaded('kev-side'),
                text('kev-fetched'),
                state('kev-age'),
                text('kev-age'),
                state('kev-result'),
                text('kev-result')
            ));

        }

        new MutationObserver(update).observe(
            document.body,
            {
                attributes: true,
                attributeFilter: ['class']
            }
        );

        document.addEventListener(
            'visibilitychange',
            update
        );

        setInterval(update, UPDATE_MS);

        update();

    }, {once: true});

})();
