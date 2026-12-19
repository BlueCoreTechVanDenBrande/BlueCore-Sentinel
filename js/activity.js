(() => {
    'use strict';

    const panel = document.getElementById('activity-panel');

    if (!panel) return;

    const layers = ['layer7', 'layer3'];
    const data = new Map();

    let busy = false;

    function valid(d, layer) {
        return d &&
            d.schema === 1 &&
            d.source === 'Cloudflare Radar' &&
            d.scope === 'worldwide' &&
            d.layer === layer &&
            d.normalization === 'MIN0_MAX' &&
            d.interval === '1h' &&
            Number.isFinite(Date.parse(d.provider_updated)) &&
            Number.isFinite(Date.parse(d.retrieved)) &&
            Number.isFinite(Date.parse(d.period_start)) &&
            Number.isFinite(Date.parse(d.period_end)) &&
            Date.parse(d.period_end) > Date.parse(d.period_start) &&
            Array.isArray(d.points) &&
            d.points.length > 0 &&
            d.points.length <= 26 &&
            d.points.every((p, i) =>
                p &&
                Number.isFinite(Date.parse(p.time)) &&
                Date.parse(p.time) >= Date.parse(d.period_start) &&
                Date.parse(p.time) <= Date.parse(d.period_end) &&
                (!i || Date.parse(p.time) >
                    Date.parse(d.points[i-1].time)) &&
                Number.isFinite(p.value) &&
                p.value >= 0 &&
                p.value <= 1
            );
    }

    function utc(v) {
        return new Date(v).toISOString()
            .slice(0, 16)
            .replace('T', ' ') + ' UTC';
    }

    function draw(layer) {

        const d = data.get(layer);

        const canvas = document.getElementById(
            'activity-' + layer + '-chart'
        );

        if (!d || !canvas || !canvas.clientWidth) return;

        const w = canvas.clientWidth;
        const h = 165;

        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext('2d');

        const left = 35;
        const right = w - 13;
        const top = 13;
        const bottom = h - 25;

        if (!ctx || right <= left) return;

        ctx.font = '10px monospace';

        for (const n of [0, .5, 1]) {

            const y = bottom - n * (bottom - top);

            ctx.strokeStyle = '#294353';
            ctx.beginPath();
            ctx.moveTo(left, y);
            ctx.lineTo(right, y);
            ctx.stroke();

            ctx.fillStyle = '#9bb3c4';
            ctx.fillText(String(n * 100), 2, y + 3);
        }

        const start = Date.parse(d.period_start);
        const end = Date.parse(d.period_end);

        ctx.strokeStyle = layer === 'layer7'
            ? '#4dd6ef'
            : '#57dbb3';

        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 2;

        ctx.beginPath();

        let prev = null;

        for (const p of d.points) {

            const t = Date.parse(p.time);

            const x = left +
                (t - start) / (end - start) * (right - left);

            const y = bottom -
                p.value * (bottom - top);

            if (prev === null || t - prev > 3600000) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }

            prev = t;
        }

        ctx.stroke();

        for (const p of d.points) {

            const x = left +
                (Date.parse(p.time) - start) /
                (end - start) * (right - left);

            ctx.beginPath();

            ctx.arc(
                x,
                bottom - p.value * (bottom - top),
                2,
                0,
                Math.PI * 2
            );

            ctx.fill();
        }

        ctx.fillStyle = '#9bb3c4';

        ctx.fillText(
            utc(d.points[0].time).slice(5, 16),
            left,
            h - 5
        );

        const last = utc(
            d.points[d.points.length-1].time
        ).slice(5, 16);

        ctx.fillText(
            last,
            Math.max(left, right - ctx.measureText(last).width),
            h - 5
        );
    }

    async function refresh() {

        if (
            busy ||
            document.hidden
        ) return;

        busy = true;

        try {

            await Promise.all(layers.map(async layer => {

                const status = document.getElementById(
                    'activity-' + layer + '-status'
                );

                let snapshotOK = false;

                let refreshState = 'Refresh status unavailable';

                try {

                    const r = await fetch(
                        'data/activity-' + layer + '.json',
                        {cache: 'no-store'}
                    );

                    if (!r.ok) throw Error('Snapshot unavailable');

                    const d = await r.json();

                    if (!valid(d, layer)) {
                        throw Error('Invalid data');
                    }

                    data.set(layer, d);

                    snapshotOK = true;

                } catch {}

                try {

                    const r = await fetch(
                        'data/activity-' + layer + '-status.json',
                        {cache: 'no-store'}
                    );

                    if (r.ok) {

                        const s = await r.json();

                        if (s.state === 'failed') {
                            refreshState = 'Last retrieval failed';
                        }

                        if (s.state === 'success') {
                            refreshState = 'Last retrieval succeeded';
                        }
                    }

                } catch {}

                const d = data.get(layer);

                status.textContent = d
                    ? (snapshotOK
                        ? 'Snapshot loaded'
                        : 'Retained snapshot') +
                        ' · ' + refreshState +
                        ' · Provider updated ' + utc(d.provider_updated) +
                        ' · Retrieved ' + utc(d.retrieved) +
                        ' · Latest bucket ' +
                        utc(d.points[d.points.length-1].time) +
                        ' · ' +
                        Math.round(
                            d.points[d.points.length-1].value * 100
                        ) +
                        '% of window peak'
                    : 'Awaiting provider data · ' + refreshState;

                window.paintGlobalActivityHud(
                    layer,
                    d,
                    snapshotOK,
                    refreshState
                );

                draw(layer);

            }));

        } finally {
            busy = false;
        }
    }

    document.getElementById('activity-reload')
        .addEventListener('click', refresh);

    if ('ResizeObserver' in window) {

        const ro = new ResizeObserver(
            () => layers.forEach(draw)
        );

        layers.forEach(layer => ro.observe(
            document.getElementById(
                'activity-' + layer + '-chart'
            )
        ));
    }

    document.addEventListener('visibilitychange', refresh);

    setInterval(refresh, 60000);

    refresh();

})();
