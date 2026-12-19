(() => {
    'use strict';

    // =====================================================
    // CONFIGURATION
    // =====================================================

    const CONFIG = Object.freeze({
        refreshMs: 60000,
        chartHeight: 165,
        maxPoints: 2300
    });

    const charts = [
        {
            id: 'history-radar-chart',
            countId: 'history-radar-count',
            source: 'radar',
            fields: [
                {
                    key: 'reported',
                    color: '#4dd6ef'
                }
            ]
        },
        {
            id: 'history-kev-chart',
            countId: 'history-kev-count',
            source: 'kev',
            fields: [
                {
                    key: 'catalog',
                    color: '#57dbb3'
                }
            ]
        }
    ];

    const $ = id =>
        document.getElementById(id);

    const panel = $('intel-history-panel');

    if (!panel) return;

    let history = null;
    let busy = false;
    let visible = true;

    function valid(data) {

        if (
            !data ||
            data.schema !== 1 ||
            !data.series
        ) return false;

        return charts.every(chart => {

            const rows = data.series[chart.source];

            return Array.isArray(rows) &&
                rows.length <= CONFIG.maxPoints &&
                rows.every(row =>

                    row &&
                    Number.isFinite(Date.parse(row.time)) &&
                    chart.fields.every(field =>

                        Number.isSafeInteger(row[field.key]) &&
                        row[field.key] >= 0

                    )
                );
        });
    }

    function selectedRows(source) {

        if (!history) return [];

        const days = Number(
            $('history-range').value
        ) || 7;

        const cutoff =
            Date.now() -
            days * 24 * 60 * 60 * 1000;

        return history.series[source]
            .filter(row =>
                Date.parse(row.time) >= cutoff
            )
            .sort((a, b) =>
                Date.parse(a.time) -
                Date.parse(b.time)
            );
    }

    function shortDate(value) {

        return new Date(value)
            .toISOString()
            .slice(5, 16)
            .replace('T', ' ');
    }

    function draw(chart) {

        const canvas = $(chart.id);
        const rows = selectedRows(chart.source);

        $(chart.countId).textContent =
            rows.length +
            (
                rows.length === 1
                    ? ' snapshot'
                    : ' snapshots'
            );

        const width = Math.max(
            100,
            Math.floor(canvas.clientWidth)
        );

        const height = CONFIG.chartHeight;

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0a1621';
        ctx.fillRect(0, 0, width, height);

        ctx.font = '11px monospace';

        if (!rows.length) {

            ctx.fillStyle = '#8aa8bc';
            ctx.textAlign = 'center';

            ctx.fillText(
                'No snapshots in this period',
                width / 2,
                height / 2
            );

            return;
        }

        const padding = {
            left: 60,
            right: 14,
            top: 14,
            bottom: 28
        };

        const plotWidth =
            width - padding.left - padding.right;

        const plotHeight =
            height - padding.top - padding.bottom;

        if (plotWidth <= 0) return;

        const values = [];

        rows.forEach(row => {
            chart.fields.forEach(field => {
                values.push(row[field.key]);
            });
        });

        let min = Math.min(...values);
        let max = Math.max(...values);

        const gap = Math.max(
            1,
            Math.ceil((max - min) * 0.1)
        );

        min = Math.max(0, min - gap);
        max += gap;

        const start = Date.parse(rows[0].time);

        const end = Date.parse(
            rows[rows.length - 1].time
        );

        const span = Math.max(1, end - start);

        const x = value =>

            rows.length === 1 ||
            start === end

                ? padding.left + plotWidth / 2

                : padding.left +
                  ((value - start) / span) *
                  plotWidth;

        const y = value =>

            padding.top +
            plotHeight -
            ((value - min) / (max - min)) *
            plotHeight;

        for (let i = 0; i <= 2; i++) {

            const v =
                min + ((max - min) * i / 2);

            const py = y(v);

            ctx.strokeStyle = '#20394a';

            ctx.beginPath();
            ctx.moveTo(padding.left, py);
            ctx.lineTo(
                width - padding.right,
                py
            );
            ctx.stroke();

            ctx.fillStyle = '#8aa8bc';
            ctx.textAlign = 'right';

            ctx.fillText(
                String(Math.round(v)),
                padding.left - 7,
                py + 4
            );
        }

        chart.fields.forEach(field => {

            ctx.strokeStyle = field.color;
            ctx.fillStyle = field.color;
            ctx.lineWidth = 2;

            if (rows.length > 1) {

                ctx.beginPath();

                rows.forEach((row, index) => {

                    const px = x(Date.parse(row.time));
                    const py = y(row[field.key]);

                    if (index === 0) {
                        ctx.moveTo(px, py);
                    } else {
                        ctx.lineTo(px, py);
                    }
                });

                ctx.stroke();
            }

            const last = rows[rows.length - 1];

            ctx.beginPath();

            ctx.arc(
                x(Date.parse(last.time)),
                y(last[field.key]),
                3.5,
                0,
                Math.PI * 2
            );

            ctx.fill();
        });

        ctx.fillStyle = '#8aa8bc';

        if (rows.length === 1) {

            ctx.textAlign = 'center';

            ctx.fillText(
                shortDate(start) + ' UTC',
                padding.left + plotWidth / 2,
                height - 8
            );

        } else {

            ctx.textAlign = 'left';

            ctx.fillText(
                shortDate(start),
                padding.left,
                height - 8
            );

            ctx.textAlign = 'right';

            ctx.fillText(
                shortDate(end),
                width - padding.right,
                height - 8
            );
        }
    }

    function render() {

        if (!visible || document.hidden) return;

        charts.forEach(draw);
    }

    async function refresh() {

        if (busy || !visible || document.hidden) return;

        busy = true;

        try {

            const response = await fetch(
                'data/intel-history.json',
                {cache: 'no-store'}
            );

            if (!response.ok) {
                throw new Error('History unavailable');
            }

            const data = await response.json();

            if (!valid(data)) {
                throw new Error('Invalid history');
            }

            history = data;

            $('history-status').textContent =
                'LOCAL HISTORY LOADED';

            render();

        } catch {

            $('history-status').textContent =
                history
                    ? 'RETAINED HISTORY'
                    : 'AWAITING FIRST COLLECTION';

            render();

        } finally {

            busy = false;
        }
    }

    $('history-range').addEventListener(
        'change',
        render
    );

    $('history-reload').addEventListener(
        'click',
        refresh
    );

    document.addEventListener(
        'visibilitychange',
        () => {
            if (!document.hidden && visible) {
                refresh();
            }
        }
    );

    let resizePending = false;

    const resizeObserver = new ResizeObserver(
        () => {

            if (resizePending) return;

            resizePending = true;

            requestAnimationFrame(() => {

                resizePending = false;
                render();
            });
        }
    );

    resizeObserver.observe(panel);

    const observer = new IntersectionObserver(
        entries => {

            visible = entries.some(
                entry => entry.isIntersecting
            );

            if (visible) refresh();
        }
    );

    observer.observe(panel);

    refresh();

    setInterval(
        refresh,
        CONFIG.refreshMs
    );

})();
