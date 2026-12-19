'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname,'../js/demo.js'),
    'utf8'
);

let interval;
let hidden = false;
let paused = false;
let handlers = {};
let state = {};

let toggle = {
    checked: true,

    addEventListener: (e,f) => {
        handlers.toggle = f;
    }
};

let status = {};

let pause = {
    getAttribute: () => String(paused)
};

let motion = {
    matches: false,

    addEventListener: (e,f) => {
        handlers.motion = f;
    }
};

let globe = new Proxy({}, {
    get: (_,name) => (value) => {
        state[name] = value;
        return globe;
    }
});

let document = {
    get hidden() {
        return hidden;
    },

    getElementById: id => ({
        'demo-paths': toggle,
        'demo-status': status,
        pause
    })[id]
};

const context = vm.createContext({
    document,
    globe,
    matchMedia: () => motion,

    setInterval: fn => {
        interval = fn;
    }
});

vm.runInContext(source,context);
vm.runInContext('function createDemoHistory(){return {observe(){},snapshot(){return {}}}} function renderDemoHistory(){}',context);
vm.runInContext('function readDemoFilters(){return {}} function filterDemoEvents(events){return events} function configureDemoFilters(){}',context);

const engine = vm.runInContext(
    'createDemoEngine(()=>0.5)',
    context
);

assert.equal(engine.current().length,5);

const first = engine.current()[0].id;

for (let i=0; i<1000; i++) {
    const routes = engine.tick();

    assert.ok(
        routes.length > 0 &&
        routes.length <= 8
    );

    assert.equal(
        new Set(routes.map(r=>r.id)).size,
        routes.length
    );

    for (const r of routes) {
        assert.ok(
            r.startLat !== r.endLat ||
            r.startLng !== r.endLng
        );
    }
}

assert.ok(
    !engine.current().some(r=>r.id===first)
);

vm.runInContext('configureDemo(globe)',context);

assert.equal(state.arcsData.length,5);

let previous = state.arcsData.map(r=>r.id).join(',');

interval();

assert.notEqual(
    state.arcsData.map(r=>r.id).join(','),
    previous
);

previous = state.arcsData.map(r=>r.id).join(',');

paused = true;
interval();

assert.equal(
    state.arcsData.map(r=>r.id).join(','),
    previous
);

paused = false;
hidden = true;

interval();

assert.equal(
    state.arcsData.map(r=>r.id).join(','),
    previous
);

hidden = false;

toggle.checked = false;
handlers.toggle();

assert.equal(state.arcsData.length,0);
assert.equal(state.pointsData.length,0);
assert.equal(state.ringsData.length,0);

interval();

toggle.checked = true;
handlers.toggle();

assert.equal(
    state.arcsData.map(r=>r.id).join(','),
    previous
);

motion.matches = true;
handlers.motion();

assert.equal(state.arcDashAnimateTime,0);
assert.equal(state.ringsData.length,0);

console.log(
    'Simulation engine: 1000 ticks and UI state checks passed.'
);
