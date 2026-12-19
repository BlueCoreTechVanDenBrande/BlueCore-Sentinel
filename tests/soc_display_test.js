'use strict';

const assert = require('node:assert/strict');

const {
    socCadenceStep,
    socEffectInterval
} = require('../js/soc-display.js');

let state = {
    low: 0,
    high: 0,
    limited: false
};

state = socCadenceStep(state, 13);

assert.equal(state.limited, false);

state = socCadenceStep(state, 13);

assert.equal(state.limited, false);

state = socCadenceStep(state, 13);

assert.equal(state.limited, true);

state = socCadenceStep(state, 16);

assert.equal(state.limited, true);

for (let i = 0; i < 3; i++) {

    state = socCadenceStep(state, 24);
}

assert.equal(state.limited, true);

state = socCadenceStep(state, 24);

assert.equal(state.limited, false);

state = socCadenceStep(state, 13);
state = socCadenceStep(state, 20);

assert.equal(state.low, 0);

assert.deepEqual(
    socCadenceStep(state, NaN),
    state
);

assert.equal(
    socEffectInterval(125),
    125
);

console.log('SOC display: 9 checks passed');
