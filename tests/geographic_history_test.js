'use strict';

const assert = require('node:assert/strict');

const {
    valid,
    selectRows,
    compare
} = require('../js/geographic-history.js');

const a = {
    time:'2026-12-18T01:00:00Z',
    period_start:'2026-12-11T00:00:00Z',
    period_end:'2026-12-18T00:00:00Z',
    provider_updated:'2026-12-17T23:00:00Z',
    countries:{
        US:10,
        CA:0
    }
};

const b = {
    ...a,
    time:'2026-12-18T02:00:00Z',
    countries:{
        US:12
    }
};

const data = {
    schema:1,
    source:'Cloudflare Radar',
    metric:'layer7_origin_percentage',
    rows:[a,b]
};

assert.ok(valid(data));

assert.equal(
    valid({
        ...data,
        rows:[b,a]
    }),
    false
);

assert.equal(
    valid({
        ...data,
        rows:[{
            ...a,
            countries:{US:-1}
        }]
    }),
    false
);

const now = Date.parse(b.time);

assert.equal(
    compare(
        selectRows(data.rows,'US',1,now)
    ).delta,
    2
);

assert.equal(
    compare(
        selectRows(data.rows,'CA',1,now)
    ).delta,
    null
);

assert.equal(
    selectRows(data.rows,'CA',1,now)[0].value,
    0
);

assert.equal(
    selectRows(data.rows,'CA',1,now)[1].value,
    null
);

assert.equal(
    compare(
        selectRows([a],'US',1,now)
    ).delta,
    null
);

assert.equal(
    selectRows(
        [a],
        'US',
        1,
        now + 86400000
    ).length,
    0
);

console.log('Geographic history: 9 checks passed.');
