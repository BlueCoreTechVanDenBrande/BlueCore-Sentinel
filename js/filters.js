'use strict';

// CONFIGURATION: fictional event filters.

const FILTER_DEFAULTS = Object.freeze({
    category: 'all',
    destination: 'all'
});

function filterDemoEvents(events,selection=FILTER_DEFAULTS) {
    return events.filter(event => {
        const destination = event.destination ||
            (
                (event.endLat >= 0 ? 'N' : 'S') +
                (event.endLng >= 0 ? 'E' : 'W')
            );

        const categoryMatch =
            selection.category === 'all' ||
            event.color === selection.category;

        const destinationMatch =
            selection.destination === 'all' ||
            destination === selection.destination;

        return categoryMatch && destinationMatch;
    });
}

function readDemoFilters() {
    return {
        category: document.getElementById(
            'filter-category'
        ).value,

        destination: document.getElementById(
            'filter-destination'
        ).value
    };
}

function configureDemoFilters(onChange) {
    const category = document.getElementById(
        'filter-category'
    );

    const destination = document.getElementById(
        'filter-destination'
    );

    category.addEventListener('change',onChange);
    destination.addEventListener('change',onChange);

    document.getElementById('filter-reset')
        .addEventListener('click',() => {
            category.value = FILTER_DEFAULTS.category;
            destination.value = FILTER_DEFAULTS.destination;
            onChange();
        });
}
