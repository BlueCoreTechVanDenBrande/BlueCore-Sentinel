'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('js/radar.js', 'utf8');

const start = source.indexOf(
    'const RADAR_MOTION_CONFIG'
);

const end = source.indexOf(
    'function configureRadar()'
);

assert.ok(start >= 0 && end > start);

let tests = 0;

const context = vm.createContext({

    matchMedia: () => ({
        matches: false
    }),

    performance: {
        now: () => 1000
    },

    document: {
        hidden: false
    },

    paused: false,
    globeOffscreen: false,

    earth: {},

    radarSnapshot: {},
    radarValues: new Map([['001', 1]]),

    radarMode: () => true,

    radarEl: () => ({
        checked: true,
        value: 'standard'
    }),

    RADAR_CONFIG: {
        colors: {
            missing: '#182b39',
            low: '#167c96',
            medium: '#46c9db',
            elevated: '#ffad5c',
            highest: '#ef6477'
        }
    },

    radarColor(value) {

        if (value === undefined) return '#182b39';
        if (value < 1) return '#167c96';
        if (value < 5) return '#46c9db';
        if (value < 10) return '#ffad5c';

        return '#ef6477';
    }
});

vm.runInContext(
    source.slice(start, end),
    context
);

function check(expression, expected) {

    assert.equal(
        vm.runInContext(expression, context),
        expected
    );

    tests++;
}

check(
    "radarMotionMix('#123456', 0)",
    '#123456'
);

check(
    "radarMotionMix('#000000', 0.5)",
    '#808080'
);

check(
    "radarMotionMix('#ffffff', 0.5)",
    '#ffffff'
);

check(
    "radarMotionMix('#123456', -1)",
    '#123456'
);

check(
    "radarMotionColor(undefined, radarMotionPalette(0.4))",
    '#182b39'
);

check(
    "radarMotionColor(0, radarMotionPalette(0.4))",
    '#167c96'
);

check(
    "radarMotionPalette(0.4).size",
    4
);

check(
    "RADAR_MOTION_CONFIG.interval.eco",
    500
);

check(
    "radarMotionAllowed()",
    false
);

vm.runInContext(
    "radarMotionReady = true",
    context
);

check(
    "radarMotionAllowed()",
    true
);

context.paused = true;

check(
    "radarMotionAllowed()",
    false
);

context.paused = false;
context.globeOffscreen = true;

check(
    "radarMotionAllowed()",
    false
);

context.globeOffscreen = false;
context.document.hidden = true;

check(
    "radarMotionAllowed()",
    false
);

context.document.hidden = false;

vm.runInContext(
    "radarMotionReduced.matches = true",
    context
);

check(
    "radarMotionAllowed()",
    false
);

console.log(
    `Radar motion: ${tests} checks passed.`
);
