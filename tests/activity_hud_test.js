'use strict';

const assert = require('node:assert/strict');

const {
    summary
} = require('../js/activity-hud.js');

const now = Date.parse(
    '2026-12-18T00:06:00Z'
);

const d = {
    points: [{
        time: '2026-12-17T21:00:00Z',
        value: .92
    }]
};

const ok = 'Last retrieval succeeded';

assert.equal(
    summary('layer7', d, true, ok, now).text,
    'L7 HTTP 92% · bucket 3h 6m'
);

assert.equal(
    summary('layer3', d, true, ok, now).state,
    'observed'
);

assert.equal(
    summary('layer7', null, true, ok, now).state,
    'unknown'
);

assert.match(
    summary('layer7', d, false, ok, now).text,
    /RETAINED/
);

assert.match(
    summary(
        'layer7',
        d,
        true,
        'Last retrieval failed',
        now
    ).text,
    /REFRESH FAILED/
);

assert.match(
    summary(
        'layer7',
        d,
        true,
        ok,
        now - 20000000
    ).text,
    /clock mismatch/
);

assert.match(
    summary(
        'layer7',
        d,
        true,
        'Refresh status unavailable',
        now
    ).text,
    /UNCONFIRMED/
);

console.log('Activity HUD: 7 checks passed.');
