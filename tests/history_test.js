'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname,'../js/history.js'),
    'utf8'
);

const elements = {};

function element() {
    return {
        style: {},
        children: [],

        append(...nodes) {
            this.children.push(...nodes);
        },

        replaceChildren(...nodes) {
            this.children = nodes;
        },

        setAttribute(){}
    };
}

const document = {
    getElementById: id => elements[id] ||= element(),
    createElement: element,
    createDocumentFragment: element
};

const context = vm.createContext({document,Date});

vm.runInContext(source,context);

const history = vm.runInContext(
    'createDemoHistory(()=>0)',
    context
);

const route = id => ({
    id,
    startLat:20,
    startLng:-30,
    endLat:-10,
    endLng:40,
    color:'#47d9fb'
});

history.observe([route(1),route(2)]);
history.observe([route(1),route(2)]);

assert.equal(history.snapshot().total,2);
assert.equal(history.snapshot().quadrants.SE,2);

for (let i=3; i<=1000; i++) {
    history.observe([route(i)]);
}

let s = history.snapshot();

assert.equal(s.total,1000);
assert.equal(s.entries.length,40);
assert.equal(s.entries[0].id,1000);
assert.equal(s.entries[39].id,961);
assert.equal(s.entries[0].category,'Network activity');
assert.equal(s.entries[0].time,'1970-01-01T00:00:00.000Z');
assert.equal(s.quadrants.SE,1000);

s.entries[0].id = -1;

assert.equal(history.snapshot().entries[0].id,1000);

context.snapshot = history.snapshot();

vm.runInContext(
    'renderDemoHistory(snapshot,8,true)',
    context
);

assert.equal(elements['sim-total'].textContent,'1000');
assert.equal(elements['sim-active'].textContent,'8');
assert.equal(elements['sim-se'].textContent,'1000');

assert.equal(
    elements['sim-history'].children[0].children.length,
    10
);

console.log(
    'History: 1000 events, deduplication, bounds and UI checks passed.'
);
