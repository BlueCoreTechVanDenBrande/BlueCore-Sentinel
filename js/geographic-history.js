(() => {
    'use strict';

    // =====================================================
    // CONFIGURATION
    // =====================================================

    const CONFIG = Object.freeze({
        refreshMs: 60000,
        maxPoints: 2300,
        height: 200,
        color: '#4dd6ef'
    });

    const own = (object, key) =>
        Object.prototype.hasOwnProperty.call(object, key);


    // =====================================================
    // DATA VALIDATION
    // =====================================================

    function valid(data) {

        if (
            !data ||
            data.schema !== 1 ||
            data.source !== 'Cloudflare Radar' ||
            data.metric !== 'layer7_origin_percentage' ||
            !Array.isArray(data.rows) ||
            data.rows.length > CONFIG.maxPoints
        ) return false;

        let previous = -Infinity;

        return data.rows.every(row => {

            if (
                !row ||
                ![
                    'time',
                    'period_start',
                    'period_end',
                    'provider_updated'
                ].every(key =>
                    typeof row[key] === 'string' &&
                    Number.isFinite(Date.parse(row[key]))
                )
            ) return false;

            const time = Date.parse(row.time);

            if (
                time < previous ||
                Date.parse(row.period_start) >=
                    Date.parse(row.period_end)
            ) return false;

            previous = time;

            if (
                !row.countries ||
                typeof row.countries !== 'object' ||
                Array.isArray(row.countries)
            ) return false;

            const entries = Object.entries(row.countries);

            return entries.length >= 1 &&
                entries.length <= 50 &&
                entries.every(([code, value]) =>
                    /^[A-Z]{2}$/.test(code) &&
                    Number.isFinite(value) &&
                    value >= 0 &&
                    value <= 100
                ) &&
                entries.reduce(
                    (sum, [, value]) => sum + value,
                    0
                ) <= 100.05;
        });
    }


    function selectRows(rows, code, days, now) {

        return rows.filter(row =>

            Date.parse(row.time) >=
                now - days * 86400000 &&

            Date.parse(row.time) <=
                now + 300000

        ).map(row => ({

            time: row.time,

            period:
                row.period_start.slice(0,10) +
                ' to ' +
                row.period_end.slice(0,10),

            updated: row.provider_updated,

            value: own(row.countries, code)
                ? row.countries[code]
                : null
        }));
    }


    function compare(rows) {

        const current = rows.at(-1) ?? null;
        const previous = rows.at(-2) ?? null;

        const delta =
            current &&
            previous &&
            Number.isFinite(current.value) &&
            Number.isFinite(previous.value)

                ? current.value - previous.value

                : null;

        return {
            current,
            previous,
            delta
        };
    }


    // =====================================================
    // OFFLINE TEST SUPPORT
    // =====================================================

    if (
        typeof module !== 'undefined' &&
        module.exports
    ) {

        module.exports = {
            valid,
            selectRows,
            compare
        };

        return;
    }


    // =====================================================
    // INTERFACE
    // =====================================================

    const $ = id => document.getElementById(id);

    const panel = $('geo-history-panel');

    if (!panel) return;

    const country = $('geo-history-country');
    const range = $('geo-history-range');

    let data = null;
    let busy = false;
    let visible = true;
    let pending = false;

    const names = typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames(
            ['en'],
            {type:'region'}
        )
        : null;


    function date(time) {

        return new Date(time)
            .toISOString()
            .slice(0,16)
            .replace('T',' ') + ' UTC';
    }


    function populate() {

        const previous = country.value;

        const codes = [...new Set(
            data.rows.flatMap(
                row => Object.keys(row.countries)
            )
        )];

        const items = codes.map(code => ({
            code,
            label: names?.of(code) || code
        })).sort((a,b) =>
            a.label.localeCompare(b.label)
        );

        country.replaceChildren(
            ...items.map(item => new Option(
                item.label + ' (' + item.code + ')',
                item.code
            ))
        );

        if (codes.includes(previous)) {
            country.value = previous;
        } else if (codes.includes('US')) {
            country.value = 'US';
        }

        country.disabled = !codes.length;
    }


    // =====================================================
    // SNAPSHOT COMPARISON AND CHART
    // =====================================================

    function render() {

        if (!visible || document.hidden) return;

        const rows = data

            ? selectRows(
                data.rows,
                country.value,
                Number(range.value) || 7,
                Date.now()
            )

            : [];

        const {
            current,
            previous,
            delta
        } = compare(rows);

        const format = row =>

            !row
                ? 'Unavailable'
                : row.value === null
                    ? 'Not reported'
                    : row.value.toFixed(2) + '%';

        $('geo-current').textContent =
            format(current);

        $('geo-previous').textContent =
            format(previous);

        $('geo-delta').textContent =

            delta === null

                ? 'Unavailable'

                : (delta > 0 ? '+' : '') +
                  delta.toFixed(2) +
                  ' pp';

        $('geo-current-time').textContent =

            current
                ? date(current.time) +
                  ' · ' + current.period + ' UTC'
                : 'No stored snapshot';

        $('geo-previous-time').textContent =

            previous
                ? date(previous.time) +
                  ' · ' + previous.period + ' UTC'
                : 'No preceding snapshot';

        $('geo-history-count').textContent =

            rows.length +
            ' distinct snapshots · ' +
            rows.filter(
                row => row.value !== null
            ).length +
            ' reported values';

        const canvas = $('geo-history-chart');

        const w = Math.max(
            100,
            canvas.clientWidth
        );

        const h = CONFIG.height;

        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext('2d');

        if (!ctx) return;

        ctx.fillStyle = '#0a1621';
        ctx.fillRect(0,0,w,h);

        ctx.font = '11px monospace';
        ctx.fillStyle = '#abd1de';

        const measured = rows.filter(
            row => row.value !== null
        );

        if (!measured.length || w < 110) {

            ctx.textAlign = 'center';

            ctx.fillText(
                'No reported values in this period',
                w/2,
                h/2
            );

            return;
        }

        const left = 48;
        const right = w - 14;
        const top = 12;
        const bottom = h - 30;

        const minTime = Date.parse(rows[0].time);
        const maxTime = Date.parse(rows.at(-1).time);

        const peak = Math.min(
            100,
            Math.max(
                1,
                Math.ceil(
                    Math.max(
                        ...measured.map(row => row.value)
                    )
                )
            )
        );

        const x = row =>

            minTime === maxTime

                ? (left + right) / 2

                : left +
                  (Date.parse(row.time) - minTime) /
                  (maxTime - minTime) *
                  (right - left);

        const y = value =>

            bottom -
            value / peak *
            (bottom - top);


        // Horizontal percentage grid.

        for (let i = 0; i <= 4; i++) {

            const value = peak * i / 4;
            const py = y(value);

            ctx.strokeStyle = '#20394a';

            ctx.beginPath();
            ctx.moveTo(left, py);
            ctx.lineTo(right, py);
            ctx.stroke();

            ctx.textAlign = 'right';

            ctx.fillText(
                value.toFixed(2) + '%',
                left - 5,
                py + 4
            );
        }


        // Missing coverage breaks the line.

        ctx.strokeStyle = CONFIG.color;
        ctx.fillStyle = CONFIG.color;
        ctx.lineWidth = 1.5;

        ctx.beginPath();

        let connected = false;

        for (const row of rows) {

            if (row.value === null) {

                connected = false;
                continue;
            }

            if (connected) {

                ctx.lineTo(
                    x(row),
                    y(row.value)
                );

            } else {

                ctx.moveTo(
                    x(row),
                    y(row.value)
                );
            }

            connected = true;
        }

        ctx.stroke();


        // Actual stored observations.

        for (const row of measured) {

            ctx.beginPath();

            ctx.arc(
                x(row),
                y(row.value),
                2,
                0,
                Math.PI * 2
            );

            ctx.fill();
        }

        ctx.fillStyle = '#abd1de';
        ctx.textAlign = 'left';

        ctx.fillText(
            date(rows[0].time).slice(5,16),
            left,
            h - 8
        );

        if (rows.length > 1 && w > 240) {

            ctx.textAlign = 'right';

            ctx.fillText(
                date(rows.at(-1).time).slice(5,16),
                right,
                h - 8
            );
        }
    }


    // =====================================================
    // DATA REFRESH
    // =====================================================

    async function refresh() {

        if (
            busy ||
            !visible ||
            document.hidden
        ) return;

        busy = true;

        try {

            const response = await fetch(
                'data/geographic-history.json',
                {cache:'no-store'}
            );

            if (!response.ok) {
                throw new Error('Unavailable');
            }

            const next = await response.json();

            if (!valid(next)) {
                throw new Error('Invalid history');
            }

            data = next;

            populate();

            $('geo-history-status').textContent =

                data.rows.length

                    ? 'STORED SNAPSHOTS'

                    : 'AWAITING FIRST COLLECTION';

        } catch {

            $('geo-history-status').textContent =

                data

                    ? 'RETAINED HISTORY'

                    : 'AWAITING FIRST COLLECTION';

        } finally {

            busy = false;
            render();
        }
    }


    country.addEventListener('change', render);
    range.addEventListener('change', render);

    $('geo-history-reload').addEventListener(
        'click',
        refresh
    );

    document.addEventListener(
        'visibilitychange',
        () => {
            if (!document.hidden) refresh();
        }
    );

    new ResizeObserver(() => {

        if (pending) return;

        pending = true;

        requestAnimationFrame(() => {

            pending = false;
            render();
        });

    }).observe(panel);

    new IntersectionObserver(entries => {

        visible = entries.some(
            entry => entry.isIntersecting
        );

        if (visible) refresh();

    }).observe(panel);

    refresh();

    setInterval(
        refresh,
        CONFIG.refreshMs
    );
})();
