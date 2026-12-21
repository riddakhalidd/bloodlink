import { early } from '../api.js';
import { html, render } from '../html.js';
import { plural } from '../format.js';
import { empty, pager } from '../components.js';
import { liveList } from '../live-list.js';
import { setBack, start } from '../layout.js';

early(`/api/donors${location.search}`);

const CONTACTED = { invited: 'Invited', offered: 'Offered', declined: 'Said no' };

const donorRow = (d, chosen) => html`<li>
  <span class="group-chip">${d.blood_group}</span>
  <div><strong>${d.name}</strong><br><span class="muted">${d.city}, ${d.donations ? plural(d.donations, 'donation') : 'new donor'}</span></div>
  ${chosen && html`<div class="people-actions">${d.match_status
    ? html`<span class="muted">${CONTACTED[d.match_status] || 'Already contacted'}</span>`
    : html`<button class="button button-small" type="button" data-send="/api/requests/${chosen.id}/invite" data-body="${JSON.stringify({ donor_id: d.id })}">Invite<span class="visually-hidden"> ${d.name}</span></button>`}</div>`}
</li>`;

function show(user, { donors, mine, chosen, city, pager: pages }, results, form) {
  // People with open requests can choose which one they are inviting donors to.
  const field = document.getElementById('invite-field');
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
    <p class="count">${plural(pages.total, 'donor')} ready${city && ` in ${city}`}${chosen && ` who can give to ${chosen.blood_group}`}</p>
    ${donors.length
      ? html`<ul class="people people-grid">${donors.map((d) => donorRow(d, chosen))}</ul>${pager(pages)}
        ${!mine.length && user?.role !== 'admin' && html`<p class="tip">To contact a donor, <a href="/requests/new">post a blood request</a> first. Then you can invite donors to it.</p>`}`
      : empty(chosen
        ? { heading: 'No donors found', text: 'Clear the city to look further away, or share your request on WhatsApp.', href: `/donors?request=${chosen.id}&city=`, action: 'Look in every city' }
        : { heading: 'No donors found', text: 'Try another blood group or a bigger city nearby.', href: '/donors', action: 'Clear filters' })}`);
}

start((user) => liveList({
  url: '/api/donors',
  reloadOn: 'request',
  // While inviting, an empty city means "every city", so it must stay in the address.
  keepEmpty: (name, form) => name === 'city' && Boolean(form.elements.request.value),
  show: (...args) => show(user, ...args)
}));
