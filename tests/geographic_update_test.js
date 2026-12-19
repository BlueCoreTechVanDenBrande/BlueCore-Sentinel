'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');

const read = file =>
    fs.readFileSync(path.join(root, file), 'utf8');

let now = 1000;

const ctx = vm.createContext({
    matchMedia: () => ({matches:false}),
    performance: {now: () => now},
    countries: [
        {id:840},
        {id:124},
        {id:156},
        {id:528}
    ]
});

vm.runInContext(read('js/radar.js'), ctx);

const run = source => vm.runInContext(source, ctx);

run(`
const a = {
    provider_updated:'1',
    period_start:'a',
    period_end:'b',
    countries:{US:12, CA:4, CN:3}
};

const b = {
    provider_updated:'2',
    period_start:'a',
    period_end:'b',
    countries:{US:13, CA:4, NL:2}
};

radarMotionRememberDataset(a);
radarSnapshot=a;
`);

assert.equal(run('radarMotionChanges.size'), 0);
assert.equal(run('radarMotionPending()'), false);

run(`
radarMotionRememberDataset(b);
radarSnapshot=b;
`);

assert.equal(
    run("radarMotionChanges.get('840')"),
    1
);

assert.equal(
    run('radarMotionChanges.size'),
    1
);

assert.equal(
    run("radarMotionChanges.has('124')"),
    false
);

assert.equal(
    run("radarMotionChanges.has('156')"),
    false
);

assert.equal(
    run("radarMotionChanges.has('528')"),
    false
);

assert.equal(
    run('radarMotionPending()'),
    true
);

now = 1500;

run(`
radarMotionRememberDataset({
    ...b,
    retrieved:'later'
});
`);

assert.equal(
    run('radarMotionChangedAt'),
    1000
);

now = 3300;

assert.equal(
    run('radarMotionPending()'),
    false
);

run(`
radarMotionRememberDataset({
    ...b,
    provider_updated:'3'
});
`);

assert.equal(
    run('radarMotionChanges.size'),
    0
);

assert.equal(
    run('radarMotionPending()'),
    false
);

assert.equal(
    run("radarChangedCountries(b,a,new Set(['840'])).get('840')"),
    -1
);

const visual = read('js/visual-effects.js');

assert.equal(
    (visual.match(/visualCells\(/g) || []).length,
    1
);

assert.ok(
    visual.includes('dots.disabled = true')
);

assert.ok(
    visual.includes('rings.disabled = true')
);

assert.ok(
    visual.includes('if (sweep.checked)')
);

assert.ok(
    read('index.html').includes('id="radar-change-hud"')
);

console.log("Geographic update: 17 checks passed.");
