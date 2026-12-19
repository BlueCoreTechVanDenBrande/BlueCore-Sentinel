'use strict';

const assert = require('node:assert/strict');

const {
    visualCells,
    visualFront,
    VISUAL_CONFIG
} = require('../js/visual-effects.js');


const f = (id, lng, lat) => ({

    id,

    geometry: {

        coordinates: [[
            [lng, lat],
            [lng + 1, lat],
            [lng, lat + 1],
            [lng, lat]
        ]]
    }
});


const shapes = [
    f(1, 1, 1),
    f(2, 3, 3),
    f(3, 41, 41),
    f(4, -70, -40)
];

const data = new Map([
    ['001', 2],
    ['002', 3],
    ['003', 0],
    ['004', 1]
]);

assert.equal(
    visualCells(shapes, data).length,
    2
);

assert.deepEqual(
    visualCells(shapes.slice(0, 2), data),
    [{lat: 15, lng: 15}]
);

assert.deepEqual(
    visualCells(shapes, new Map()),
    []
);

assert.deepEqual(
    visualCells(
        shapes,
        new Map([['003', 0]])
    ),
    []
);

assert.deepEqual(
    visualCells(
        shapes,
        new Map([['001', NaN]])
    ),
    []
);

assert.equal(
    visualFront(
        {lat: 0, lng: 0},
        {lat: 0, lng: 0, altitude: 1.7}
    ),
    true
);

assert.equal(
    visualFront(
        {lat: 0, lng: 180},
        {lat: 0, lng: 0, altitude: 1.7}
    ),
    false
);

assert.equal(
    visualFront(
        {lat: 0, lng: 89},
        {lat: 0, lng: 0, altitude: 1.7}
    ),
    false
);

assert.ok(
    VISUAL_CONFIG.interval.eco >
    VISUAL_CONFIG.interval.high
);

console.log(
    'Visual effects: 9 checks passed'
);
