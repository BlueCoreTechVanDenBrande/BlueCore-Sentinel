(() => {
    'use strict';

    // CONFIGURATION

    const VERSION = '0.1.0-dev28';
    const NA = 'Unavailable';

    const clean = value =>
        String(value ?? '').trim();

    const count = value => {
        const s = clean(value);

        if (
            !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)
        ) {
            return NA;
        }

        const n = Number(s.replaceAll(',', ''));

        return Number.isSafeInteger(n) && n >= 0
            ? String(n)
            : NA;
    };

    const date = value => {
        const s = clean(value);

        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
            return NA;
        }

        const d = new Date(s + 'T00:00:00Z');

        return Number.isFinite(+d) &&
               d.toISOString().slice(0, 10) === s
            ? s
            : NA;
    };

    const timestamp = value => {
        const s = clean(value)
            .replace(/\s+UTC$/i, 'Z')
            .replace(
                /^(\d{4}-\d{2}-\d{2}) /,
                '$1T'
            );

        if (
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(s) ||
            date(s.slice(0, 10)) === NA
        ) {
            return NA;
        }

        const t = Date.parse(s);

        return Number.isFinite(t)
            ? new Date(t).toISOString()
            : NA;
    };

    const period = value => {
        const m = clean(value).match(
            /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2}) UTC$/
        );

        return m &&
               date(m[1]) !== NA &&
               date(m[2]) !== NA &&
               m[1] <= m[2]
            ? m[1] + ' to ' + m[2] + ' UTC'
            : NA;
    };

    const coverage = value => {
        const m = clean(value).match(
            /^(\d+) mapped \/ (\d+) reported$/i
        );

        return m &&
               count(m[1]) !== NA &&
               count(m[2]) !== NA &&
               Number(m[1]) <= Number(m[2])
            ? count(m[1]) + ' mapped / ' +
              count(m[2]) + ' reported'
            : NA;
    };

    const freshness = value => {
        const m = clean(value).match(
            /^(?:\d+h \d+m|\d+m)\s*·\s*(fresh|aging|stale)$/i
        );

        return m
            ? m[1].toLowerCase()
            : 'Unknown';
    };

    const refresh = value => {
        const s = clean(value).toLowerCase();

        if (s === 'last refresh succeeded') {
            return 'Succeeded';
        }

        if (s === 'last refresh failed') {
            return 'Failed';
        }

        if (/^refresh (running|in progress)$/.test(s)) {
            return 'Running';
        }

        return 'Unknown';
    };

    function build(read, now = new Date()) {

        const loaded = id =>
            clean(read(id)).toLowerCase() ===
            'snapshot loaded';

        const r = loaded('radar-source');
        const k = loaded('kev-side');

        const get = (ok, id, format) =>
            ok ? format(read(id)) : NA;

        const section = (title, note, rows) => ({
            title,
            note,
            rows
        });

        return {
            version: VERSION,
            generated: now.toISOString(),

            sections: [

                section(
                    'Cloudflare Radar',

                    'Historical provider aggregate. ' +
                    'Coverage is not attack volume or attacker attribution.',

                    [
                        ['Snapshot', r ? 'Loaded' : 'Not loaded'],

                        ['Observation period',
                         get(r, 'radar-period', period)],

                        ['Region coverage',
                         get(r, 'radar-state', coverage)],

                        ['Provider dataset updated',
                         get(r, 'radar-updated', timestamp)],

                        ['Snapshot retrieved',
                         get(r, 'radar-retrieved', timestamp)],

                        ['Snapshot freshness',
                         get(r, 'radar-age', freshness)],

                        ['Last refresh attempt',
                         timestamp(read('radar-attempt'))],

                        ['Last refresh result',
                         refresh(read('radar-result'))]
                    ]
                ),

                section(
                    'CISA KEV',

                    'Catalog statistics for defensive remediation. ' +
                    'Entries are not incidents.',

                    [
                        ['Snapshot', k ? 'Loaded' : 'Not loaded'],

                        ['Catalog entries',
                         get(k, 'kev-total', count)],

                        ['Added in 30 days ending at release',
                         get(k, 'kev-recent', count)],

                        ['Catalog release',
                         get(k, 'kev-release', date)],

                        ['Snapshot retrieved',
                         get(k, 'kev-fetched', timestamp)],

                        ['Snapshot freshness',
                         get(k, 'kev-age', freshness)],

                        ['Last refresh attempt',
                         timestamp(read('kev-attempt'))],

                        ['Last refresh result',
                         refresh(read('kev-result'))]
                    ]
                )
            ]
        };
    }

    const disclosure =
        'Snapshot summary of loaded dashboard fields, ' +
        'not a live incident feed. Fictional demonstrations, ' +
        'raw logs, addresses and credentials are excluded.';

    function txt(report) {
        return [
            'BLUECORE SENTINEL',
            'Defensive intelligence summary',
            'Version: ' + report.version,
            'Generated: ' + report.generated,
            disclosure,

            ...report.sections.flatMap(s => [
                '',
                s.title,
                s.note,
                ...s.rows.map(([label, value]) =>
                    label + ': ' + value
                )
            ]),

            '',
            'BLUECORE TECH SECURITY | SEE. DETECT. DEFEND.',
            ''
        ].join('\n');
    }

    const esc = text =>
        String(text).replace(
            /[&<>"']/g,
            c => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[c])
        );

    function html(report) {

        const sections = report.sections.map(s =>
            '<section>' +
            '<h2>' + esc(s.title) + '</h2>' +
            '<p>' + esc(s.note) + '</p>' +
            '<table><tbody>' +

            s.rows.map(([label, value]) =>
                '<tr><th scope="row">' +
                esc(label) +
                '</th><td>' +
                esc(value) +
                '</td></tr>'
            ).join('') +

            '</tbody></table></section>'
        ).join('');

        return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">

<meta name="viewport"
      content="width=device-width,initial-scale=1">

<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'">

<title>BlueCore Sentinel | Intelligence summary</title>

<style>
body {
    font: 15px/1.5 system-ui, sans-serif;
    background: #09111c;
    color: #d8e4ef;
    max-width: 900px;
    margin: 28px auto;
    padding: 0 18px;
}

h1, h2 {
    color: #52c7df;
}

p {
    color: #a8bdce;
}

section {
    border: 1px solid #2b4355;
    border-radius: 8px;
    padding: 16px;
    margin: 18px 0;
}

table {
    width: 100%;
    border-collapse: collapse;
}

th, td {
    text-align: left;
    vertical-align: top;
    padding: 7px;
    border-bottom: 1px solid #2b4355;
    overflow-wrap: anywhere;
}

th {
    width: 45%;
}

footer {
    color: #87a1b4;
    font-size: 12px;
}

@media print {
    body {
        color: #131b25;
        background: #fff;
    }

    h1, h2, p, footer {
        color: #131b25;
    }

    section {
        break-inside: avoid;
    }
}
</style>
</head>

<body>

<h1>BLUECORE SENTINEL</h1>
<h2>Defensive intelligence summary</h2>

<p>
Version: ${esc(report.version)}
| Generated: ${esc(report.generated)}
</p>

<p>${esc(disclosure)}</p>

${sections}

<footer>
BLUECORE TECH SECURITY | SEE. DETECT. DEFEND.
</footer>

</body>
</html>`;
    }

    // Node regression testing support.

    if (
        typeof module === 'object' &&
        module.exports
    ) {
        module.exports = {
            build,
            txt,
            html
        };

        return;
    }

    document.addEventListener('DOMContentLoaded', () => {

        const read = id =>
            document.getElementById(id)?.textContent || '';

        function download(ext) {

            const status = document.getElementById(
                'intel-export-status'
            );

            let url;

            try {
                const report = build(read);

                const data = ext === 'html'
                    ? html(report)
                    : txt(report);

                const type = ext === 'html'
                    ? 'text/html;charset=utf-8'
                    : 'text/plain;charset=utf-8';

                url = URL.createObjectURL(
                    new Blob([data], {type})
                );

                const link = document.createElement('a');

                link.href = url;

                link.download =
                    'BlueCore_Sentinel_' +
                    report.generated.replace(/[:.]/g, '-') +
                    '.' + ext;

                document.body.appendChild(link);

                try {
                    link.click();
                } finally {
                    link.remove();
                }

                status.textContent = 'Download requested.';

            } catch (_) {

                status.textContent =
                    'Report export could not start.';

            } finally {

                if (url) {
                    setTimeout(
                        () => URL.revokeObjectURL(url),
                        60000
                    );
                }
            }
        }

        for (const ext of ['txt', 'html']) {

            document.getElementById(
                'intel-export-' + ext
            )?.addEventListener(
                'click',
                () => download(ext)
            );
        }

    }, {once: true});

})();
