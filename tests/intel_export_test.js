'use strict';

const assert = require('node:assert/strict');

const {
    build,
    txt,
    html
} = require('../js/intel-export.js');

const raw = {
    'radar-source': 'Snapshot loaded',
    'radar-state': '47 mapped / 50 reported',
    'radar-period': '2026-12-10 to 2026-12-17 UTC',
    'radar-retrieved': '2026-12-17T22:31:49+00:00',
    'radar-age': '6m · fresh',
    'radar-result': 'Last refresh failed',

    'kev-side': 'Snapshot loaded',
    'kev-total': '1852',
    'kev-recent': '70',
    'kev-release': '2026-12-17',
    'kev-fetched': '2026-12-17T22:31:49 UTC'
};

const report = build(
    id => raw[id],
    new Date('2026-12-17T22:37:00Z')
);

const t = txt(report);
const h = html(report);

let n = 0;

function check(name, fn) {
    fn();
    console.log('PASS', ++n, name);
}

check('Radar coverage exported', () => {
    assert.match(t, /47 mapped \/ 50 reported/);
});

check('CISA catalog total exported', () => {
    assert.match(t, /Catalog entries: 1852/);
});

check('Two global sources only', () => {
    assert.deepEqual(report.sections.map(s => s.title), ['Cloudflare Radar', 'CISA KEV']);
    assert.equal(report.sections.reduce((n, s) => n + s.rows.length, 0), 16);
});

check('Zero recent catalog count preserved', () => {
    assert.match(txt(build(id => id === 'kev-recent' ? '0' : raw[id])), /Added in 30 days ending at release: 0/);
});

check('Failed refresh explicitly reported', () => {
    assert.match(t, /Last refresh result: Failed/);
});

check('UTC timestamps normalized', () => {
    assert.match(t, /2026-12-17T22:31:49.000Z/);
});

check('Unavailable source does not export old value', () => {
    const result = txt(build(
        id => id === 'kev-total' ? '999' : undefined
    ));

    assert.match(
        result,
        /Catalog entries: Unavailable/
    );
});

check('Untrusted content rejected', () => {
    const result = txt(build(
        id => id === 'kev-total'
            ? '<script>secret</script>'
            : raw[id]
    ));

    assert.doesNotMatch(result, /secret/);
});

check('Standalone HTML has no scripts or remote URLs', () => {
    assert.doesNotMatch(h, /<script|https?:\/\//i);
});

check('HTML includes restrictive content policy', () => {
    assert.match(h, /Content-Security-Policy/);
});

check('HTML text escaped', () => {
    const result = html({
        ...report,
        sections: [{
            title: '<img>',
            note: 'x',
            rows: [['label', '<&"']]
        }]
    });

    assert.match(result, /&lt;img&gt;/);
});

check('Valid zero catalog count preserved', () => {
    const result = txt(build(
        id => id === 'kev-total' ? '0' : raw[id]
    ));

    assert.match(result, /Catalog entries: 0/);
});

console.log(`${n}/12 intelligence export tests passed.`);
