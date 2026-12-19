'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const elements = {};
const handlers = {};

function element() {
    return {
        addEventListener: (event,fn) => {
            handlers[event] = fn;
        },

        setAttribute(name,value) {
            this[name] = value;
        }
    };
}

let focused = false;
let intersection;
let visibility = true;
let interval;
let frame;
let scrolls = 0;

const stage = {};

const document = {
    hidden:false,

    body:{
        classList:{
            toggle:(name,on) => {
                focused = on;
            }
        }
    },

    getElementById: id => elements[id] ||= element(),

    addEventListener: (event,fn) => {
        handlers[event] = fn;
    }
};

class IntersectionObserver {
    constructor(callback) {
        intersection = callback;
    }

    observe(target) {
        assert.equal(target,stage);
    }
}

const context = vm.createContext({
    document,
    stage,
    IntersectionObserver,

    window:{
        scrollTo:() => {
            scrolls++;
        }
    },

    setInterval: fn => {
        interval = fn;
    },

    requestAnimationFrame: fn => {
        frame = fn;
    },

    onVisibility: value => {
        visibility = value;
    }
});

vm.runInContext(
    fs.readFileSync(
        path.join(__dirname,'../js/monitor.js'),
        'utf8'
    ),
    context
);

assert.equal(
    vm.runInContext('estimateCadence(30,500)',context),
    60
);

assert.equal(
    vm.runInContext('estimateCadence(0,0)',context),
    null
);

const controller = vm.runInContext(
    'configureMonitor(stage,onVisibility)',
    context
);

handlers.click();

assert.equal(focused,true);
assert.equal(scrolls,1);

assert.equal(
    elements['focus-map']['aria-pressed'],
    'true'
);

handlers.keydown({key:'Escape'});

assert.equal(focused,false);

intersection([
    {
        target:stage,
        isIntersecting:false,
        intersectionRatio:0
    }
]);

assert.equal(visibility,false);

intersection([
    {
        target:stage,
        isIntersecting:true,
        intersectionRatio:1
    }
]);

assert.equal(visibility,true);

controller.setState('offscreen');

assert.match(
    elements['render-state'].textContent,
    /offscreen/
);

frame = null;

interval();

assert.equal(frame,null);

controller.setState('active');

interval();
frame(0);

for (let t=20;t<=500;t+=20) {
    frame(t);
}

assert.equal(
    elements['frame-cadence'].textContent,
    'Browser cadence: 50 FPS (est.)'
);

controller.setState('paused');

assert.equal(
    elements['frame-cadence'].textContent,
    'Browser cadence: —'
);

console.log(
    'Monitor: focus, visibility, states and cadence tests passed.'
);
