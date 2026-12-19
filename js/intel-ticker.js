(() => {
    'use strict';

    // =====================================================
    // CONFIGURATION
    // =====================================================

    const CONFIG = Object.freeze({
        intervalMs: 5000,
        maxTextLength: 180
    });

    function available(value) {

        return Boolean(
            value &&
            value !== '—' &&
            !/^(unavailable|not available|not recorded|loading|awaiting|no snapshot)/i.test(value)
        );
    }

    function count(value) {

        const normalized = String(value)
            .replace(/,/g, '')
            .trim();

        return /^\d+$/.test(normalized)
            ? normalized
            : null;
    }

    function timestamp(value) {

        if (!available(value)) {
            return 'Unavailable';
        }

        return String(value)
            .replace('T', ' ')
            .replace(/\.\d+(?=Z|\+00:00)/, '')
            .replace(/(?:Z|\+00:00)$/, ' UTC');
    }

    function buildEntries(read) {

        const radarState = read('radar-state');

        const radarMatch = radarState.match(
            /^(\d+)\s+mapped\s*\/\s*(\d+)\s+reported$/i
        );

        const radarPeriod = read('radar-period');
        const radarRetrieved = read('radar-retrieved');
        const radarUpdated = read('radar-updated');

        const radarAvailable = Boolean(
            radarMatch &&
            available(radarPeriod) &&
            available(radarRetrieved)
        );

        const kevTotal = count(read('kev-total'));
        const kevRecent = count(read('kev-recent'));
        const kevRelease = read('kev-release');
        const kevFetched = read('kev-fetched');

        const kevAvailable = Boolean(
            kevTotal !== null &&
            available(kevRelease)
        );

        const entries = [

            {
                source: 'CLOUDFLARE RADAR',
                available: radarAvailable,

                headline: radarAvailable
                    ? radarMatch[1] +
                      ' mapped regions / ' +
                      radarMatch[2] +
                      ' reported'
                    : 'Radar snapshot unavailable',

                detail: radarAvailable
                    ? 'Historical aggregate · ' +
                      radarPeriod +
                      ' · Provider updated ' +
                      timestamp(radarUpdated)
                    : 'Awaiting valid provider data'
            },

            {
                source: 'CLOUDFLARE RADAR',
                available: radarAvailable,

                headline: radarAvailable
                    ? 'Retrieved ' +
                      timestamp(radarRetrieved)
                    : 'Retrieval unavailable',

                detail:
                    'Local retrieval status · ' +
                    (
                        read('radar-result') ||
                        'Awaiting refresh status'
                    )
            },

            {
                source: 'CISA KEV',
                available: kevAvailable,

                headline: kevAvailable
                    ? kevTotal +
                      ' catalog entries' +
                      (
                          kevRecent !== null
                              ? ' · ' + kevRecent +
                                ' added in 30 days'
                              : ''
                      )
                    : 'Catalog snapshot unavailable',

                detail: kevAvailable
                    ? 'Catalog release ' +
                      kevRelease +
                      ' · Remediation intelligence'
                    : 'Awaiting catalog snapshot'
            },

            {
                source: 'CISA KEV',
                available: kevAvailable,

                headline: kevAvailable &&
                          available(kevFetched)
                    ? 'Retrieved ' +
                      timestamp(kevFetched)
                    : 'Retrieval unavailable',

                detail:
                    'Local retrieval status · ' +
                    (
                        read('kev-result') ||
                        'Awaiting refresh status'
                    )
            }
        ];

        return entries;
    }

    // Export the pure functions for offline regression tests.
    if (
        typeof module !== 'undefined' &&
        module.exports
    ) {
        module.exports = {
            buildEntries,
            count,
            timestamp
        };

        return;
    }

    const ticker = document.getElementById(
        'intel-ticker'
    );

    if (!ticker) return;

    const element = id =>
        document.getElementById(id);

    const reducedMotion = matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    let index = 0;
    let paused = reducedMotion.matches;
    let visible = true;
    let timer = null;

    function read(id) {

        const node = element(id);

        return node
            ? node.textContent.trim().slice(
                0,
                CONFIG.maxTextLength
              )
            : '';
    }

    function render() {

        const entries = buildEntries(read);

        index = (
            index + entries.length
        ) % entries.length;

        const entry = entries[index];

        element('ticker-source').textContent =
            entry.source;

        element('ticker-headline').textContent =
            entry.headline;

        element('ticker-detail').textContent =
            entry.detail;

        element('ticker-count').textContent =
            `${index + 1} / ${entries.length}`;

        ticker.dataset.state =
            entry.available
                ? 'available'
                : 'unavailable';

        element('ticker-pause').textContent =
            paused ? 'Resume' : 'Pause';

        element('ticker-pause').setAttribute(
            'aria-pressed',
            String(paused)
        );
    }

    function animate() {

        if (reducedMotion.matches) return;

        const message = element('ticker-message');

        message.classList.remove(
            'ticker-enter'
        );

        // Restart only the small text transition.

        void message.offsetWidth;

        message.classList.add(
            'ticker-enter'
        );
    }

    function advance(direction) {

        index += direction;

        render();
        animate();
    }

    function schedule() {

        if (timer !== null) {

            clearInterval(timer);

            timer = null;
        }

        if (
            paused ||
            !visible ||
            document.hidden
        ) return;

        timer = setInterval(
            () => advance(1),
            CONFIG.intervalMs
        );
    }

    element('ticker-prev').addEventListener(
        'click',
        () => {
            advance(-1);
            schedule();
        }
    );

    element('ticker-next').addEventListener(
        'click',
        () => {
            advance(1);
            schedule();
        }
    );

    element('ticker-pause').addEventListener(
        'click',
        () => {
            paused = !paused;
            render();
            schedule();
        }
    );

    document.addEventListener(
        'visibilitychange',
        () => {
            if (!document.hidden) render();
            schedule();
        }
    );

    reducedMotion.addEventListener(
        'change',
        () => {

            if (reducedMotion.matches) {
                paused = true;
            }

            render();
            schedule();
        }
    );

    if ('IntersectionObserver' in window) {

        const observer = new IntersectionObserver(
            entries => {

                visible = entries.some(
                    entry => entry.isIntersecting
                );

                if (visible) render();

                schedule();
            },
            {threshold: 0}
        );

        observer.observe(ticker);
    }

    // Keep a paused ticker current when the displayed
    // source summaries change.

    let pending = false;

    const observer = new MutationObserver(
        () => {

            if (pending) return;

            pending = true;

            queueMicrotask(() => {

                pending = false;

                if (visible && !document.hidden) {
                    render();
                }
            });
        }
    );

    [
        'radar-state',
        'radar-period',
        'radar-updated',
        'radar-retrieved',
        'radar-result',
        'kev-total',
        'kev-recent',
        'kev-release',
        'kev-fetched',
        'kev-result'
    ].forEach(id => {

        const node = element(id);

        if (node) {
            observer.observe(node, {
                childList: true,
                characterData: true,
                subtree: true
            });
        }
    });

    render();
    schedule();
})();
