import { early } from '../api.js';
import { html, render } from '../html.js';
import { date, plural } from '../format.js';
import { pager } from '../components.js';
import { liveList } from '../live-list.js';
import { start } from '../layout.js';

early(`/api/community${location.search}`);

const leader = (d) => html`<li>
  <span class="place"><span class="visually-hidden">Place </span>${d.place}</span><span class="group-chip">${d.blood_group}</span>
  <div><strong>${d.name}</strong><br><span class="muted">${d.city}</span></div>
  <span class="tier tier-${d.tier.toLowerCase()}">${d.tier}</span>
  <span class="leader-units"><strong>${d.units}</strong> ${d.units === 1 ? 'unit' : 'units'}</span></li>`;

const table = (donations) => html`<table class="table"><caption class="visually-hidden">Donations, newest first</caption>
  <thead><tr><th scope="col">Donor</th><th scope="col">Group</th><th scope="col">City</th><th scope="col">Date</th></tr></thead>
  <tbody>${donations.map((d) => html`<tr><td data-label="Donor">${d.name}</td><td data-label="Group">${d.blood_group || '–'}</td><td data-label="City">${d.city}</td><td data-label="Date">${date(d.donated_on)}</td></tr>`)}</tbody></table>`;

function show({ top, donations, pager: pages }, results, form) {
  render(document.getElementById('top'), top.length
    ? html`<ol class="leaders">${top.map(leader)}</ol><p class="hint">Bronze starts at 1 unit, Silver at 5 and Gold at 10.</p>`
    : html`<p class="muted">No donations yet. The first donor will be shown here.</p>`);
  const { from, to } = form.elements;
  const swapped = from.value && to.value && from.value > to.value;
  render(results, html`<p class="count">${plural(pages.total, 'donation')}</p>
    ${donations.length ? html`${table(donations)}${pager(pages)}`
      : html`<p class="muted">${swapped ? 'The "From" date is after the "To" date. Swap them to see results.' : 'No donations match these filters.'}</p>`}`);
}

start(() => liveList({ url: '/api/community', show }));
