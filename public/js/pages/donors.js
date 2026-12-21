import { early } from '../api.js';
import { html, render } from '../html.js';
import { plural } from '../format.js';
import { callList, empty, pager, quietNote } from '../components.js';
import { liveList } from '../live-list.js';
import { setBack, start } from '../layout.js';

early(`/api/donors${location.search}`);

const donorRow = (d) => html`<li>
  <span class="group-chip">${d.blood_group}</span>
  <div><strong>${d.name}</strong><br><span class="muted">${d.city}, ${d.donations ? plural(d.donations, 'donation') : 'new donor'}</span></div>
</li>`;

function show(user, { donors, quiet, mine, chosen, city, pager: pages }, results, form) {
  // People with open requests choose which one they need donors for. Then the numbers appear.
  const field = document.getElementById('request-field');
  if (mine.length && field.hidden) {
    render(form.elements.request, html`<option value="">Just looking</option>${mine.map((r) => html`<option value="${r.id}">${r.blood_group} for ${r.patient_name}, ${r.city}</option>`)}`);
    field.hidden = false;
  }
  form.elements.request.value = chosen?.id ?? '';
  if (chosen) {
    if (!new URLSearchParams(location.search).has('city')) form.elements.city.value = city;
    setBack(['this request', `/requests/${chosen.id}`]);
  }
  render(results, html`<h2 class="visually-hidden">Donors</h2>
    <p class="count">${plural(pages.total, 'donor')} ${chosen ? 'you can call' : 'ready'}${city && ` in ${city}`}</p>
    ${donors.length
      ? html`${chosen ? callList(donors, chosen) : html`<ul class="people people-grid">${donors.map(donorRow)}</ul>`}${pager(pages)}
        ${!mine.length && user?.role !== 'admin' && html`<p class="tip">Need blood? <a href="/requests/new">Post a request</a> and you will see the numbers of matching donors.</p>`}`
      : empty(chosen
        ? { heading: 'No donors found', text: 'Clear the city to look further away, or share your request on WhatsApp.', href: `/donors?request=${chosen.id}&city=`, action: 'Look in every city' }
        : { heading: 'No donors found', text: 'Try another blood group or a bigger city nearby.', href: '/donors', action: 'Clear filters' })}
    ${quietNote(quiet)}`);
}

start((user) => liveList({
  url: '/api/donors',
  reloadOn: 'request',
  // With a request chosen, an empty city means "every city", so it must stay in the address.
  keepEmpty: (name, form) => name === 'city' && Boolean(form.elements.request.value),
  show: (...args) => show(user, ...args)
}));
