'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const elements = {};

function element() {
    return {
        value: 'all',
        style: {},
        children: [],

        append(...nodes) {
            this.children.push(...nodes);
        },

        replaceChildren(...nodes) {
            this.children = nodes;
        },

        addEventListener(name,fn) {
            this[name] = fn;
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

for (const file of ['filters.js','history.js']) {
    vm.runInContext(
        fs.readFileSync(
            path.join(__dirname,'../js',file),
            'utf8'
        ),
        context
    );
}

const events = [
    {
        id:1,color:'#ff587d',
        startLat:12,startLng:-25,
        endLat:10,endLng:20
    },
    {
        id:2,color:'#47d9fb',
        startLat:12,startLng:-25,
        endLat:-10,endLng:-20
    },
    {
        id:3,color:'#ff587d',
        startLat:12,startLng:-25,
        endLat:-10,endLng:-20
    }
];

context.events = events;

const filter = (category,destination) => {
    context.selection = {category,destination};

    return vm.runInContext(
        'filterDemoEvents(events,selection)',
        context
    );
};

assert.equal(filter('all','all').length,3);
assert.equal(filter('#ff587d','all').length,2);
assert.equal(filter('all','SW').length,2);
assert.equal(filter('#ff587d','SW')[0].id,3);
assert.equal(filter('#ffad5c','NE').length,0);
assert.equal(events.length,3);

vm.runInContext(
    'let changes=0; configureDemoFilters(()=>{changes++})',
    context
);

const category = elements['filter-category'];
const destination = elements['filter-destination'];

category.value = '#ff587d';
destination.value = 'SW';

category.change();
destination.change();

assert.equal(vm.runInContext('changes',context),2);

assert.equal(
    vm.runInContext('readDemoFilters().destination',context),
    'SW'
);

elements['filter-reset'].click();

assert.equal(category.value,'all');
assert.equal(destination.value,'all');
assert.equal(vm.runInContext('changes',context),3);

const history = vm.runInContext(
    'createDemoHistory(()=>0)',
    context
);

history.observe(events);

context.snapshot = history.snapshot();

context.selection = {
    category:'#ff587d',
    destination:'SW'
};

vm.runInContext(
    'renderDemoHistory(snapshot,3,true,selection)',
    context
);

assert.equal(elements['sim-total'].textContent,'3');
assert.equal(elements['sim-active'].textContent,'3');
assert.equal(elements['sim-sw'].textContent,'2');

assert.equal(
    elements['sim-history'].children[0].children.length,
    1
);

assert.equal(
    elements['sim-history']
        .children[0].children[0].children[4].textContent,
    'SIM #3'
);

context.selection = {
    category:'#ffad5c',
    destination:'NE'
};

vm.runInContext(
    'renderDemoHistory(snapshot,3,true,selection)',
    context
);

assert.equal(
    elements['sim-history']
        .children[0].children[0].textContent,
    'No matching fictional events.'
);

assert.equal(elements['sim-total'].textContent,'3');

console.log(
    'Filters: category, destination, combined, empty, history, totals and reset passed.'
);
