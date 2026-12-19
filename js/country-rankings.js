'use strict';

// Rankings describe the unfiltered sampled observations.
// They do not represent all worldwide attacks or people.

const COUNTRY_RANKINGS = Object.freeze({
    windowSeconds: 300,
    maxRecords: 5000,
    maxCountries: 5
});

const countryRankingRecords = new Map();

function countryFlag(code) {

    if (!/^[A-Z]{2}$/.test(code)) {
        return '🌐';
    }

    return [...code]
        .map(character => String.fromCodePoint(

            127397 + character.charCodeAt(0)

        ))
        .join('');
}

function accumulateRankRecords(records, now) {

    if (!Array.isArray(records)) return;

    for (const record of records) {

        if (
            !record ||
            typeof record.id !== 'string' ||
            !Number.isFinite(record.ts) ||
            record.ts < now - COUNTRY_RANKINGS.windowSeconds ||
            record.ts > now + 5
        ) {

            continue;
        }

        countryRankingRecords.set(
            record.id,
            record
        );
    }
}

function pruneRankRecords(now) {

    for (const [id, record] of countryRankingRecords) {

        if (
            record.ts <
            now - COUNTRY_RANKINGS.windowSeconds
        ) {

            countryRankingRecords.delete(id);
        }
    }

    while (
        countryRankingRecords.size >
        COUNTRY_RANKINGS.maxRecords
    ) {

        countryRankingRecords.delete(
            countryRankingRecords.keys().next().value
        );
    }
}

function countryRankRows(records, field) {

    const counts = new Map();
    let total = 0;

    for (const record of records) {

        const code = record[field];

        if (
            typeof code !== 'string' ||
            !/^[A-Z]{2}$/.test(code)
        ) {

            continue;
        }

        total++;

        counts.set(
            code,
            (counts.get(code) || 0) + 1
        );
    }

    return [...counts.entries()]

        .sort((a, b) =>

            b[1] - a[1] ||
            a[0].localeCompare(b[0])

        )

        .slice(0, COUNTRY_RANKINGS.maxCountries)

        .map(([code, count]) => ({

            code,
            count,
            percent: 100 * count / total

        }));
}

function renderCountryRanks(element, rows) {

    element.replaceChildren();

    const names = new Intl.DisplayNames(
        ['en'],
        {type: 'region'}
    );

    if (!rows.length) {

        const empty = document.createElement('div');

        empty.className = 'country-rank-empty';
        empty.textContent = 'Awaiting observations';

        element.append(empty);

        return;
    }

    for (const row of rows) {

        const item = document.createElement('div');
        item.className = 'country-rank-item';

        const label = document.createElement('div');
        label.className = 'country-rank-label';

        const flag = document.createElement('span');
        flag.className = 'country-rank-flag';
        flag.textContent = countryFlag(row.code);

        const name = document.createElement('span');
        name.className = 'country-rank-name';

        name.textContent =
            names.of(row.code) || row.code;

        const value = document.createElement('span');
        value.className = 'country-rank-value';

        value.textContent =
            row.percent.toFixed(1) + '%';

        label.append(flag, name, value);

        const track = document.createElement('div');
        track.className = 'country-rank-track';

        const bar = document.createElement('div');
        bar.className = 'country-rank-bar';

        bar.style.width =
            Math.min(100, row.percent) + '%';

        track.append(bar);
        item.append(label, track);

        item.title =
            row.count + ' sampled observations';

        element.append(item);
    }
}

function updateCountryRankings(records, available) {

    const sources =
        document.getElementById('top-source-countries');

    const targets =
        document.getElementById('top-target-countries');

    const status =
        document.getElementById('country-rank-status');

    if (!sources || !targets || !status) return;

    const now = Date.now() / 1000;

    if (available) {

        accumulateRankRecords(records, now);
    }

    pruneRankRecords(now);

    const rows = [
        ...countryRankingRecords.values()
    ];

    renderCountryRanks(

        sources,
        countryRankRows(rows, 'source')

    );

    renderCountryRanks(

        targets,
        countryRankRows(rows, 'target')

    );

    status.textContent = available

        ? 'Live sample · Last 5 minutes'

        : 'General feed unavailable';

    if (!available) {

        for (const element of [sources, targets]) {

            element.replaceChildren();

            const message = document.createElement('div');

            message.className = 'country-rank-empty';

            message.textContent = 'Feed unavailable';

            element.append(message);
        }
    }
}
