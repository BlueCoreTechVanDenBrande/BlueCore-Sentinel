'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(
    path.join(__dirname, '../js/display-settings.js'),
    'utf8'
);

const key = 'bluecore.sentinel.display.v1';

const selectors = {
    quality: ['eco', 'balanced', 'high'],
    'radar-motion-intensity': [
        'standard', 'subtle', 'vivid'
    ],
    'visual-intensity': [
        'subtle', 'standard', 'vivid'
    ]
};

function fixture(initial, {
    reduced = false,
    blocked = false,
    appFirst = false
} = {}) {
    let stored = initial;
    let writes = 0;
    let reloads = 0;
    let domCallback;

    const elements = {};

    const ids = [
        ...Object.keys(selectors),
        'grid', 'rotate', 'radar-motion',
        'visual-sweep', 'visual-dots',
        'visual-rings', 'soc-adaptive',
        'soc-mode', 'display-settings-reset',
        'display-settings-status'
    ];

    for (const id of ids) {
        const listeners = {};

        elements[id] = {
            checked:
                id !== 'soc-adaptive' &&
                !(reduced &&
                  ['rotate', 'radar-motion'].includes(id)),

            value: selectors[id]?.[0],

            options: (selectors[id] || []).map(
                value => ({value})
            ),

            disabled: false,
            attr: 'false',
            changes: 0,

            addEventListener(name, fn) {
                (listeners[name] ||= []).push(fn);
            },

            dispatchEvent(event) {
                this.changes++;

                for (const fn of listeners[event.type] || []) {
                    fn();
                }
            },

            getAttribute() {
                return this.attr;
            },

            click() {
                if (id === 'soc-mode') {
                    this.attr = this.attr === 'true'
                        ? 'false' : 'true';

                    this.observer?.();
                }

                for (const fn of listeners.click || []) {
                    fn();
                }
            }
        };
    }

    const document = {
        getElementById: id => elements[id],

        addEventListener(name, fn) {
            if (name === 'DOMContentLoaded') {
                domCallback = fn;
            }
        }
    };

    const window = {
        matchMedia: () => ({matches: reduced}),

        confirm: () => true,

        location: {
            reload() {
                reloads++;
            }
        },

        localStorage: {
            getItem(k) {
                assert.equal(k, key);
                if (blocked) throw Error();
                return stored;
            },

            setItem(k, v) {
                assert.equal(k, key);
                if (blocked) throw Error();
                stored = v;
                writes++;
            },

            removeItem(k) {
                assert.equal(k, key);
                if (blocked) throw Error();
                stored = null;
            }
        }
    };

    vm.runInNewContext(source, {
        window,
        document,

        Event: class {
            constructor(type) {
                this.type = type;
            }
        },

        MutationObserver: class {
            constructor(fn) {
                this.fn = fn;
            }

            observe(element) {
                element.observer = this.fn;
            }
        }
    });

    if (appFirst) {
        window.sentinelDisplaySettingsReady();
        domCallback();
    } else {
        domCallback();
        window.sentinelDisplaySettingsReady();
    }

    return {
        elements,
        stored: () => stored,
        writes: () => writes,
        reloads: () => reloads
    };
}

let count = 0;

function check(name, fn) {
    fn();
    console.log('PASS', ++count, name);
}

check('Existing defaults untouched', () => {
    const f = fixture(null);

    assert.equal(f.elements.quality.value, 'eco');
    assert.equal(f.writes(), 0);
});

check('Restore controls and SOC mode', () => {
    const f = fixture(JSON.stringify({
        quality: 'balanced',
        grid: false,
        soc: true,
        'visual-rings': false
    }));

    assert.equal(f.elements.quality.value, 'balanced');
    assert.equal(f.elements.grid.checked, false);
    assert.equal(f.elements['visual-rings'].checked, false);
    assert.equal(f.elements['soc-mode'].attr, 'true');
    assert.equal(f.elements.quality.changes, 1);
    assert.equal(f.writes(), 0);
});

check('Application ready before DOM', () => {
    const f = fixture(
        '{"quality":"high"}',
        {appFirst: true}
    );

    assert.equal(f.elements.quality.value, 'high');
});

check('Invalid preferences ignored', () => {
    const f = fixture(
        '{"quality":"invalid","grid":"false","soc":1,"foreign":true}'
    );

    assert.equal(f.elements.quality.value, 'eco');
    assert.equal(f.elements.grid.checked, true);

    f.elements.grid.dispatchEvent({type: 'change'});

    assert.deepEqual(
        JSON.parse(f.stored()),
        {grid: true}
    );
});

check('Malformed JSON handled', () => {
    assert.equal(
        fixture('{broken').elements.quality.value,
        'eco'
    );
});

check('Reduced motion respected', () => {
    const f = fixture(
        '{"rotate":true,"radar-motion":true}',
        {reduced: true}
    );

    assert.equal(f.elements.rotate.checked, false);
    assert.equal(f.elements['radar-motion'].checked, false);
});

check('Display changes saved', () => {
    const f = fixture(null);

    f.elements.grid.checked = false;
    f.elements.grid.dispatchEvent({type: 'change'});

    assert.deepEqual(
        JSON.parse(f.stored()),
        {grid: false}
    );
});

check('SOC exit saved', () => {
    const f = fixture('{"soc":true}');

    f.elements['soc-mode'].click();

    assert.equal(
        JSON.parse(f.stored()).soc,
        false
    );
});

check('Reset removes display preferences', () => {
    const f = fixture('{"quality":"high"}');

    f.elements['display-settings-reset'].click();

    assert.equal(f.stored(), null);
    assert.equal(f.reloads(), 1);
});

check('Blocked storage does not break controls', () => {
    const f = fixture(null, {blocked: true});

    f.elements.grid.dispatchEvent({type: 'change'});

    assert.match(
        f.elements['display-settings-status'].textContent,
        /session only/
    );
});

console.log(`${count}/10 display settings tests passed.`);
