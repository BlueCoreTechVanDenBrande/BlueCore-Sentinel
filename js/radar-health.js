(() => {
    'use strict';

    const CONFIG = {
        refreshInterval: 60000,
        staleAfterSeconds: 7200
    };

    let busy = false;

    function display(id, text, color = '') {
        const element = document.getElementById(id);

        if (!element) return;

        element.textContent = text;
        element.style.color = color;
    }

    async function readSnapshot(path) {
        const response = await fetch(path, {
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error('Snapshot unavailable');
        }

        return await response.json();
    }

    function describeAge(value) {
        const timestamp = Date.parse(value);

        if (!Number.isFinite(timestamp)) {
            return null;
        }

        const seconds = Math.floor(
            (Date.now() - timestamp) / 1000
        );

        if (seconds < -60) return null;

        const minutes = Math.max(
            0,
            Math.floor(seconds / 60)
        );

        const hours = Math.floor(minutes / 60);

        return {
            label: hours > 0
                ? `${hours}h ${minutes % 60}m`
                : `${minutes}m`,
            stale: seconds >= CONFIG.staleAfterSeconds
        };
    }

    async function refreshHealth() {
        if (busy || document.hidden) return;

        busy = true;

        try {
            const [snapshot, status] = await Promise.allSettled([
                readSnapshot('data/radar-summary.json'),
                readSnapshot('data/radar-status.json')
            ]);

            if (snapshot.status === 'fulfilled') {
                const age = describeAge(
                    snapshot.value.retrieved
                );

                if (age) {
                    display(
                        'radar-age',
                        age.label + (
                            age.stale ? ' · stale' : ' · fresh'
                        ),
                        age.stale ? '#ffad60' : '#57dbb3'
                    );
                } else {
                    display('radar-age', 'Unavailable');
                }
            } else {
                display('radar-age', 'Unavailable');
            }

            if (status.status === 'fulfilled') {
                const data = status.value;
                const attempt = Date.parse(data.lastAttempt);

                display(
                    'radar-attempt',
                    Number.isFinite(attempt)
                        ? new Date(attempt).toISOString()
                            .replace('T', ' ')
                            .replace(/\.\d+Z$/, ' UTC')
                        : 'Unavailable'
                );

                switch (data.state) {
                    case 'success':
                        display(
                            'radar-result',
                            'Last refresh succeeded',
                            '#57dbb3'
                        );
                        break;

                    case 'failed':
                        display(
                            'radar-result',
                            'Refresh failed',
                            '#ffad60'
                        );
                        break;

                    case 'running':
                        display(
                            'radar-result',
                            'Refreshing or interrupted',
                            '#4dd6ef'
                        );
                        break;

                    default:
                        display('radar-result', 'Unknown');
                }
            } else {
                display(
                    'radar-result',
                    'Refresh status unavailable'
                );
            }

        } finally {
            busy = false;
        }
    }

    refreshHealth();

    setInterval(
        refreshHealth,
        CONFIG.refreshInterval
    );

    document.addEventListener(
        'visibilitychange',
        refreshHealth
    );
})();
