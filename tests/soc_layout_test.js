'use strict';

const assert = require('node:assert/strict');

const {

    socFrameAltitude,

    socRestoreView,

    socAdaptiveLabel

} = require('../js/soc-display.js');


assert.equal(
    socFrameAltitude(1.7),
    1.4
);

assert.equal(
    socFrameAltitude(0.8),
    0.8
);

assert.equal(
    socFrameAltitude(0.8, true),
    1.4
);

assert.equal(
    socFrameAltitude(NaN),
    null
);

assert.equal(
    socFrameAltitude(0),
    null
);

assert.deepEqual(

    socRestoreView(
        {
            lat: 25,
            lng: 10,
            altitude: 1.4
        },
        1.7
    ),

    {
        lat: 25,
        lng: 10,
        altitude: 1.7
    }
);

assert.equal(

    socRestoreView(
        {
            lat: 25,
            lng: 10,
            altitude: 1.4
        },
        null
    ),

    null
);

assert.equal(

    socRestoreView(
        {
            lat: NaN,
            lng: 10
        },
        1.7
    ),

    null
);


const flags = {

    adaptive: true,

    paused: false,

    hidden: false,

    offscreen: false,

    ready: true,

    limited: false

};


assert.equal(

    socAdaptiveLabel(flags),

    'Adaptive overlay monitoring'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        paused: true
    }),

    'Adaptive overlay paused'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        hidden: true
    }),

    'Adaptive overlay suspended'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        offscreen: true
    }),

    'Adaptive overlay suspended'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        limited: true
    }),

    'Overlay capped at 4 updates/s'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        ready: false
    }),

    'Awaiting renderer'
);

assert.equal(

    socAdaptiveLabel({
        ...flags,
        adaptive: false
    }),

    'Adaptive overlay off'
);

console.log('SOC layout: 15 checks passed');
