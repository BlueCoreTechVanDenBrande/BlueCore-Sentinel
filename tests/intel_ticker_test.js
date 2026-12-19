'use strict';

const assert = require('node:assert/strict');

const {
    buildEntries,
    count,
    timestamp
} = require('../js/intel-ticker.js');

let tests = 0;

function check(actual, expected) {
    assert.equal(actual, expected);
    tests++;
}

const fixture = {
    'radar-state': '47 mapped / 50 reported',
    'radar-period': '2026-12-10 to 2026-12-17 UTC',
    'radar-updated': '2026-12-17T18:30:00+00:00',
    'radar-retrieved': '2026-12-17T20:20:07+00:00',
    'radar-result': 'Last refresh succeeded',

    'kev-total': '1852',
    'kev-recent': '70',
    'kev-release': '2026-12-17',
    'kev-fetched': '2026-12-17T20:20:07+00:00',
    'kev-result': 'Last refresh succeeded'
};

const read = id => fixture[id] || '';

const entries = buildEntries(read);

check(entries.length, 4);

check(
    entries[0].headline,
    '47 mapped regions / 50 reported'
);

check(entries[0].available, true);

check(
    entries[1].headline,
    'Retrieved 2026-12-17 20:20:07 UTC'
);

check(
    entries[2].headline,
    '1852 catalog entries · 70 added in 30 days'
);

check(entries[2].available, true);

check(entries[3].headline, 'Retrieved 2026-12-17 20:20:07 UTC');
check(entries[3].available, true);

check(count('1,852'), '1852');
check(count('—'), null);
check(count('-1'), null);
check(count('0'), '0');

check(
    timestamp('2026-12-17T05:22:44.000Z'),
    '2026-12-17 05:22:44 UTC'
);

check(
    timestamp('Unavailable'),
    'Unavailable'
);

const empty = buildEntries(() => '');

check(
    empty.every(entry => !entry.available),
    true
);

check(
    empty[0].headline,
    'Radar snapshot unavailable'
);

check(empty[3].headline, 'Retrieval unavailable');

fixture['radar-result'] = 'Refresh failed';

const failed = buildEntries(read);

check(
    failed[1].detail.includes('Refresh failed'),
    true
);

check(
    failed[0].available,
    true
);

fixture['kev-total'] = '0';
fixture['kev-recent'] = '0';
const zero = buildEntries(read);
check(zero[2].available, true);
check(zero[2].headline, '0 catalog entries · 0 added in 30 days');

console.log(
    `Intelligence ticker: ${tests} checks passed.`
);
