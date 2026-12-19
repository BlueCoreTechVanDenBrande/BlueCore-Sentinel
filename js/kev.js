'use strict';

async function loadKevSummary() {
    const el = id => document.getElementById(id);

    try {
        const response = await fetch(
            'data/kev-summary.json',
            {cache:'no-store'}
        );

        if (!response.ok) {
            throw new Error('Snapshot unavailable');
        }

        const data = await response.json();

        if (
            data.status !== 'ready' ||
            !Number.isInteger(data.catalogCount) ||
            data.catalogCount <= 0 ||
            !Number.isInteger(data.recent30) ||
            data.recent30 < 0 ||
            data.recent30 > data.catalogCount ||
            !Array.isArray(data.recentDates) ||
            data.recentDates.length > 7 ||
            !Number.isFinite(Date.parse(data.dateReleased)) ||
            !Number.isFinite(Date.parse(data.fetchedAt))
        ) {
            throw new Error('No valid catalog snapshot');
        }

        const rows = document.createDocumentFragment();

        for (const item of data.recentDates) {
            if (
                !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
                !Number.isInteger(item.count) ||
                item.count <= 0 ||
                item.count > data.catalogCount
            ) {
                throw new Error('Invalid daily count');
            }

            const row = document.createElement('div');
            row.className = 'kev-date-row';

            const label = document.createElement('span');
            label.textContent = item.date;

            const value = document.createElement('strong');
            value.textContent = String(item.count);

            row.append(label,value);
            rows.append(row);
        }

        el('kev-total').textContent =
            String(data.catalogCount);

        el('kev-recent').textContent =
            String(data.recent30);

        el('kev-release').textContent =
            data.dateReleased.slice(0,10);

        el('kev-fetched').textContent =
            new Date(data.fetchedAt)
                .toISOString().slice(0,19)+' UTC';

        el('kev-dates').replaceChildren(rows);

        el('kev-state').textContent = 'CATALOG LOADED';
        el('kev-side').textContent = 'Snapshot loaded';
        el('intel-status').textContent = 'SNAPSHOT';
        return data.fetchedAt;

    } catch {
        el('kev-state').textContent = 'UNAVAILABLE';
        el('kev-side').textContent = 'No snapshot';
        el('intel-status').textContent = 'OFFLINE';
        el('kev-total').textContent='—';
        el('kev-recent').textContent='—';
        el('kev-release').textContent='—';
        el('kev-fetched').textContent='Not available';
        el('kev-dates').replaceChildren();
        return null;
    }
}

refreshKevPanel();

setInterval(refreshKevPanel,KEV_POLL_MS);

document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) refreshKevPanel();
});
