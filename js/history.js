'use strict';

// CONFIGURATION: session-only fictional history.

const HISTORY = Object.freeze({
    maxEntries: 40,
    visibleEntries: 10,

    categories: {
        '#ffad5c': 'Traffic anomaly',
        '#ff587d': 'Policy alert',
        '#47d9fb': 'Network activity'
    }
});

function createDemoHistory(now = Date.now) {
    let lastId = 0;
    let total = 0;
    let entries = [];

    const quadrants = {
        NW: 0,
        NE: 0,
        SW: 0,
        SE: 0
    };

    const quadrant = (lat,lng) =>
        (lat >= 0 ? 'N' : 'S') +
        (lng >= 0 ? 'E' : 'W');

    return {
        observe(routes) {
            const fresh = routes
                .filter(r => r.id > lastId)
                .sort((a,b) => a.id-b.id);

            for (const r of fresh) {
                if (r.id <= lastId) continue;

                lastId = r.id;

                const destination = quadrant(
                    r.endLat,r.endLng
                );

                const source = quadrant(
                    r.startLat,r.startLng
                );

                total++;
                quadrants[destination]++;

                entries.unshift({
                    id: r.id,
                    time: new Date(now()).toISOString(),

                    category:
                        HISTORY.categories[r.color] ||
                        'Other activity',

                    color: r.color,
                    source,
                    destination
                });
            }

            entries.length = Math.min(
                entries.length,
                HISTORY.maxEntries
            );
        },

        snapshot() {
            return {
                total,
                quadrants: {...quadrants},
                entries: entries.map(e => ({...e}))
            };
        }
    };
}

function renderDemoHistory(snapshot, active, enabled, filters=null) {
    const $ = id => document.getElementById(id);

    $('sim-total').textContent = String(snapshot.total);
    $('sim-active').textContent = String(active);

    $('sim-status').textContent = enabled
        ? 'Visible'
        : 'Hidden';

    for (const q of ['NW','NE','SW','SE']) {
        $('sim-'+q.toLowerCase()).textContent =
            String(snapshot.quadrants[q]);
    }

    const list = $('sim-history');
    const fragment = document.createDocumentFragment();

    const matching = filters
        ? filterDemoEvents(snapshot.entries,filters)
        : snapshot.entries;

    if (!matching.length) {
        const empty = document.createElement('div');
        empty.className = 'event';
        empty.textContent = 'No matching fictional events.';
        fragment.append(empty);
    }

    for (
        const item of matching.slice(
            0,HISTORY.visibleEntries
        )
    ) {
        const row = document.createElement('div');
        row.className = 'sim-event';

        const dot = document.createElement('span');
        dot.className = 'event-dot';
        dot.style.backgroundColor = item.color;
        dot.setAttribute('aria-hidden','true');

        const time = document.createElement('time');
        time.dateTime = item.time;
        time.textContent = item.time.slice(11,19)+' UTC';

        const category = document.createElement('strong');
        category.textContent = item.category;

        const route = document.createElement('span');

        route.textContent =
            item.source+' → '+item.destination;

        const id = document.createElement('small');
        id.textContent = 'SIM #'+item.id;

        row.append(dot,time,category,route,id);
        fragment.append(row);
    }

    list.replaceChildren(fragment);
}
