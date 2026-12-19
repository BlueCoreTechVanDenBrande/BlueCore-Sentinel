'use strict';

const assert = require('node:assert/strict');

const {
    utc,
    upstream
} = require('../js/soc-source-health.js');

const stamp = '2026-12-17T22:07:16 UTC';

let count = 0;

function check(name, fn) {
    fn();
    console.log('PASS', ++count, name);
}

check('UTC timestamp variants', () => {
    assert.equal(
        utc(stamp),
        utc('2026-12-17T22:07:16Z')
    );

    assert.equal(
        utc('2026-12-17 22:07:16 UTC'),
        utc(stamp)
    );

    assert.equal(utc('not available'), null);
    assert.equal(utc('2026-12-17'), null);
});

check('Fresh source', () => {
    assert.equal(
        upstream(
            true, stamp,
            'fresh', '', 'success', ''
        ).state,
        'fresh'
    );
});

check('Aging text fallback', () => {
    assert.equal(
        upstream(
            true, stamp,
            '', '4h · aging', 'success', ''
        ).state,
        'aging'
    );
});

check('Stale source', () => {
    assert.equal(
        upstream(
            true, stamp,
            'stale', '', 'success', ''
        ).state,
        'stale'
    );
});

check('Failed refresh retains cached snapshot age', () => {
    const value = upstream(
        true, stamp,
        'fresh', '', 'failed', ''
    );

    assert.equal(value.state, 'failed');
    assert.match(value.label, /Fresh · refresh failed/);

    assert.match(
        value.detail,
        /Retrieved 2026-12-17 22:07 UTC/
    );
});

check('Running refresh', () => {
    assert.match(
        upstream(
            true, stamp,
            'fresh', '', 'running', ''
        ).label,
        /refreshing/
    );
});

check('Invalid retrieval time', () => {
    assert.equal(
        upstream(
            true, 'invalid',
            'fresh', '', 'success', ''
        ).state,
        'unknown'
    );
});

check('Missing remote snapshot', () => {
    assert.equal(
        upstream(
            false, stamp,
            'fresh', '', 'success', ''
        ).label,
        'No snapshot'
    );
});

console.log(`${count}/8 SOC source health tests passed.`);
