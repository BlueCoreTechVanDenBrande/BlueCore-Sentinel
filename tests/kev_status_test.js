'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(
    path.join(__dirname,'../js/kev-status.js'),
    'utf8'
);

const context = vm.createContext({Date});

vm.runInContext(source,context);

function age(minutes) {
    context.now = Date.parse('2026-01-02T12:00:00Z');

    context.timestamp = new Date(
        context.now-minutes*60000
    ).toISOString();

    return vm.runInContext(
        'snapshotAge(timestamp,now)',
        context
    );
}

assert.equal(age(0).state,'fresh');
assert.equal(age(119).state,'fresh');
assert.equal(age(120).state,'aging');
assert.equal(age(1440).state,'stale');
assert.equal(age(-5).label,'Clock mismatch');

assert.equal(
    vm.runInContext('snapshotAge(null).state',context),
    'unknown'
);

console.log('Snapshot freshness boundaries passed.');
