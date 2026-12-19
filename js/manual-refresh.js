'use strict';

// Existing reload buttons retain their snapshot handlers.
// Local provider updates run before the snapshot is reread.

document.addEventListener('click', async event => {

    if (!event.isTrusted) return;

    const button = event.target.closest?.('button');

    if (!button) return;

    const endpoints = {

        'radar-refresh': '/api/refresh/radar',

        'activity-reload': '/api/refresh/activity'
    };

    const endpoint = endpoints[button.id];

    const historyButton =
        /history.*reload|reload.*history/i.test(button.id);

    if (!endpoint && !historyButton) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const original =
        button.dataset.originalLabel
        || button.textContent.trim();

    button.dataset.originalLabel = original;

    button.disabled = true;

    const local =
        location.protocol === 'http:' &&
        (
            location.hostname === '127.0.0.1' ||
            location.hostname === 'localhost'
        ) &&
        location.port === '8765';

    let feedback = 'Snapshot reload requested';

    if (endpoint && local) {

        button.textContent = 'Refreshing...';

        try {

            const response = await fetch(
                endpoint,
                {
                    method: 'POST',

                    headers: {
                        'X-Sentinel-Refresh': '1'
                    },

                    cache: 'no-store',

                    signal: AbortSignal.timeout(75000)
                }
            );

            const result = await response.json();

            const labels = {

                ok: 'Refresh successful',

                completed: 'Refresh completed',

                busy: 'Refresh in progress',

                cooldown: 'Recently refreshed',

                failed: 'Refresh failed',

                unavailable: 'Provider unavailable',

                forbidden: 'Refresh rejected'
            };

            feedback =
                labels[result.state]
                || 'Refresh unavailable';

        } catch {

            feedback = 'Refresh failed';
        }
    }

    button.disabled = false;

    // Trigger the original local snapshot reload handler.
    // Synthetic events bypass this manual refresh interceptor.

    button.dispatchEvent(
        new MouseEvent(
            'click',
            {
                bubbles: true,
                cancelable: true
            }
        )
    );

    button.textContent = feedback;

    setTimeout(() => {

        if (button.textContent === feedback) {

            button.textContent = original;
        }

    }, 2500);

}, true);
