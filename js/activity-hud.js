(() => {
    'use strict';

    function summary(
        layer,
        d,
        snapshotOK,
        refreshState,
        now = Date.now()
    ) {

        const name = layer === 'layer7'
            ? 'L7 HTTP'
            : 'L3/4 network';

        const point = d?.points?.[d.points.length - 1];

        if (
            !point ||
            !Number.isFinite(point.value) ||
            point.value < 0 ||
            point.value > 1 ||
            !Number.isFinite(Date.parse(point.time))
        ) {
            return {
                text: name + ' · No measurements',
                state: 'unknown'
            };
        }

        const minutes = Math.floor(
            (now - Date.parse(point.time)) / 60000
        );

        const age = minutes < 0
            ? 'clock mismatch'
            : minutes >= 60
                ? Math.floor(minutes / 60) +
                  'h ' + minutes % 60 + 'm'
                : minutes + 'm';

        const failure =
            refreshState === 'Last retrieval failed';

        const suffix = !snapshotOK
            ? ' · RETAINED'
            : failure
                ? ' · REFRESH FAILED'
                : refreshState !== 'Last retrieval succeeded'
                    ? ' · UNCONFIRMED'
                    : '';

        return {
            text:
                name +
                ' ' +
                Math.round(point.value * 100) +
                '% · bucket ' +
                age +
                suffix,

            state:
                minutes < 0 ||
                failure ||
                !snapshotOK ||
                refreshState !== 'Last retrieval succeeded'
                    ? 'warning'
                    : 'observed'
        };
    }

    if (
        typeof module !== 'undefined' &&
        module.exports
    ) {
        module.exports = {summary};
        return;
    }

    window.paintGlobalActivityHud = (
        layer,
        d,
        snapshotOK,
        refreshState
    ) => {

        const el = document.getElementById(
            'hud-activity-' + layer
        );

        if (!el) return;

        const result = summary(
            layer,
            d,
            snapshotOK,
            refreshState
        );

        el.textContent = result.text;
        el.dataset.state = result.state;
    };

})();
