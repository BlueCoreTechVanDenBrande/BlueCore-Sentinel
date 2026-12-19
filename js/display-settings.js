(() => {
    'use strict';

    // CONFIGURATION
    const KEY = 'bluecore.sentinel.display.v1';

    const fields = {
        quality: ['eco', 'balanced', 'high'],
        grid: null,
        'radar-motion-intensity': [
            'subtle', 'standard', 'vivid'
        ],
        'visual-intensity': [
            'subtle', 'standard', 'vivid'
        ],
        rotate: null,
        'radar-motion': null,
        'visual-sweep': null,
        'visual-dots': null,
        'visual-rings': null,
        'soc-adaptive': null
    };

    const get = id => document.getElementById(id);

    const reduced = () => window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    ).matches;

    const motion = id =>
        id === 'rotate' || id === 'radar-motion';

    const valid = (id, value) =>
        id === 'soc' || fields[id] === null
            ? typeof value === 'boolean'
            : fields[id].includes(value);

    let prefs = {};
    let domReady = false;
    let appReady = false;
    let started = false;

    function report(message) {
        const status = get('display-settings-status');

        if (status) {
            status.textContent = message;
        }
    }

    function read() {
        try {
            const raw = JSON.parse(
                window.localStorage.getItem(KEY) || '{}'
            );

            if (
                !raw ||
                typeof raw !== 'object' ||
                Array.isArray(raw)
            ) {
                return {};
            }

            const result = {};

            for (const id of [...Object.keys(fields), 'soc']) {
                if (
                    Object.prototype.hasOwnProperty.call(raw, id) &&
                    valid(id, raw[id])
                ) {
                    result[id] = raw[id];
                }
            }

            return result;

        } catch (_) {
            return {};
        }
    }

    function save() {
        try {
            window.localStorage.setItem(
                KEY,
                JSON.stringify(prefs)
            );
        } catch (_) {
            report(
                'Browser storage unavailable. Settings are session only.'
            );
        }
    }

    function start() {
        if (!domReady || !appReady || started) {
            return;
        }

        const soc = get('soc-mode');
        const reset = get('display-settings-reset');

        if (
            !soc ||
            !reset ||
            Object.keys(fields).some(id => !get(id))
        ) {
            report('Display preferences unavailable.');
            return;
        }

        started = true;
        prefs = read();

        // Restore preferences after existing controls initialize.
        for (const [id, options] of Object.entries(fields)) {
            const element = get(id);

            if (
                !Object.prototype.hasOwnProperty.call(prefs, id)
            ) {
                continue;
            }

            // Respect existing accessibility motion preferences.
            if (motion(id) && reduced()) {
                continue;
            }

            const value = prefs[id];

            if (options === null) {
                if (element.checked === value) {
                    continue;
                }

                element.checked = value;

            } else {
                if (
                    !Array.from(element.options).some(
                        option => option.value === value
                    )
                ) {
                    continue;
                }

                if (element.value === value) {
                    continue;
                }

                element.value = value;
            }

            // Reuse the original control handlers.
            element.dispatchEvent(
                new Event('change', {bubbles: true})
            );
        }

        if (
            prefs.soc === true &&
            soc.getAttribute('aria-pressed') !== 'true'
        ) {
            soc.click();
        }

        // Save only explicit display preference changes.
        for (const [id, options] of Object.entries(fields)) {
            const element = get(id);

            element.addEventListener('change', () => {
                if (
                    element.disabled ||
                    (motion(id) && reduced())
                ) {
                    return;
                }

                const value = options === null
                    ? element.checked
                    : element.value;

                if (!valid(id, value)) {
                    return;
                }

                prefs[id] = value;
                save();
            });
        }

        // Observe SOC entry and exit, including existing controls.
        new MutationObserver(() => {
            const value =
                soc.getAttribute('aria-pressed') === 'true';

            if (prefs.soc === value) {
                return;
            }

            prefs.soc = value;
            save();

        }).observe(soc, {
            attributes: true,
            attributeFilter: ['aria-pressed']
        });

        reset.disabled = false;

        reset.addEventListener('click', () => {
            if (!window.confirm(
                'Reset display preferences to defaults and reload Sentinel? ' +
                'Intelligence snapshots will be preserved.'
            )) {
                return;
            }

            try {
                window.localStorage.removeItem(KEY);
            } catch (_) {
                report('Could not clear browser display preferences.');
                return;
            }

            window.location.reload();
        });
    }

    function safeStart() {
        try {
            start();
        } catch (_) {
            report('Display preferences could not be initialized.');
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        domReady = true;
        safeStart();
    }, {once: true});

    window.sentinelDisplaySettingsReady = () => {
        appReady = true;
        safeStart();
    };

})();
