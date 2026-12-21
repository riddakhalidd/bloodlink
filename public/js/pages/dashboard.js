import { api } from '../api.js';
import { html, render } from '../html.js';
import { date } from '../format.js';
import { bag, chart, empty, myRequests, requestList, verifiedBadge } from '../components.js';
import { start } from '../layout.js';

const block = (id, title, content, link = '') => html`<section class="block" aria-labelledby="${id}"><div class="section-head"><h2 id="${id}">${title}</h2>${link}</div>${content}</section>`;
const askButton = html`<a class="button" href="/requests/new">Request blood</a>`;

// ---------- Donors and requesters ----------
function donorBand(user, { readiness: state, active, history }) {
  const text = active ? 'Please keep in touch with the requester until it is done.' : {
    resting: `Your last donation was on ${user.last_donation && date(user.last_donation)}. The bag fills as you recover.`,
    group: 'A blood test will tell you. Then add it in your profile.',
    paused: 'Turn requests back on whenever you like.',
    age: 'Thank you for wanting to help. You can still share requests.'
  }[state.reason] ?? `We alert you when someone in ${user.city} needs blood you can give.`;
  const level = state.reason === 'resting' ? 1 - state.left / state.total : state.ready || state.reason === 'paused' ? 1 : 0;
  return html`<section class="status-band ${state.ready && 'is-ready'}" aria-labelledby="status-title">
    ${bag({ group: user.blood_group === 'unknown' ? '?' : user.blood_group, level, label: `Your blood group: ${user.blood_group}` })}
    <div><h2 id="status-title">${active ? 'You have promised a donation' : state.title}</h2><p>${text}</p>
      ${state.reason === 'group' && html`<a class="button button-small" href="/profile#donor">Add blood group</a>`}
      ${!active && (state.ready || state.reason === 'paused') && html`<button class="button button-small button-quiet" type="button" data-send="/api/profile/availability" data-method="PUT"
        data-body="${JSON.stringify({ available: !state.ready })}">${state.ready ? 'Pause requests' : 'Get requests again'}</button>`}</div>
    <p class="status-count"><strong>${history.length}</strong> ${history.length === 1 ? 'unit' : 'units'} given through BloodLink</p>
  </section>`;
}

const joinBand = html`<section class="status-band join"><img src="/images/mascot.webp" width="270" height="285" alt="">
  <div><h2>You can give blood too</h2><p>Add your blood group and date of birth, and we will tell you when someone near you needs it.</p>
  <a class="button button-small" href="/profile#donor">Become a donor</a></div></section>`;

const givenTable = (history) => html`<table class="table"><caption class="visually-hidden">Donations you gave</caption>
  <thead><tr><th scope="col">Date</th><th scope="col">Hospital</th><th scope="col">City</th></tr></thead>
  <tbody>${history.map((h) => html`<tr><td data-label="Date">${date(h.donated_on)}</td><td data-label="Hospital"><a href="/requests/${h.id}">${h.hospital_name}</a></td><td data-label="City">${h.city}</td></tr>`)}</tbody></table>`;

const personDashboard = (user, data) => html`
  <div class="page-head"><h1>Hello, ${user.name.split(' ')[0]}</h1>${askButton}</div>
  ${user.isDonor ? donorBand(user, data) : joinBand}
  ${data.active && block('active-title', 'Your current offer', requestList([data.active]))}
  ${data.invites.length > 0 && block('invite-title', 'You are invited', requestList(data.invites))}
  ${data.readiness?.ready && !data.active && block('match-title', 'People you can help',
    data.matching.length ? requestList(data.matching) : html`<p class="muted">No one needs your blood group right now. We will alert you when they do.</p>`,
    html`<a href="/requests?match=1">See all matches</a>`)}
  ${block('mine-title', 'Requests you made', data.requests.length ? myRequests(data.requests)
    : html`<p class="muted">You have not asked for blood. If you ever need to, <a href="/requests/new">post a request</a> and nearby donors are told at once.</p>`)}
  ${data.history.length > 0 && block('given-title', 'Your donations', givenTable(data.history))}`;

// ---------- Hospitals ----------
function hospitalDashboard(user, { requests, need, months }) {
  const open = requests.filter((r) => r.state === 'open');
  const waiting = open.filter((r) => r.offered);
  const sum = (list, value) => list.reduce((total, r) => total + value(r), 0);
  const numbers = [['Open requests', open.length], ['Units still needed', sum(open, (r) => r.units - r.donated)],
    ['Donors on the way', sum(open, (r) => r.offered)], ['Units received so far', sum(requests, (r) => r.donated)]];
  return html`<div class="page-head"><div><h1>${user.name}</h1>
      ${user.verified ? verifiedBadge('Verified hospital') : html`<p class="unverified">Not verified yet. An admin will check your details. You can already post requests.</p>`}</div>${askButton}</div>
    <dl class="numbers">${numbers.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
    ${waiting.length > 0 && block('wait-title', 'Waiting for you to confirm', requestList(waiting))}
    <div class="charts block">
      ${chart({ heading: 'Units still needed, by blood group', data: need, emptyText: 'Nothing is needed right now.' })}
      ${chart({ heading: 'Units received, last 6 months', data: months, emptyText: 'No donations in the last 6 months.' })}
    </div>
    ${block('mine-title', 'All requests', requests.length ? myRequests(requests)
      : empty({ heading: 'No requests yet', text: 'Post your first request and matching donors nearby are told at once.', href: '/requests/new', action: 'Request blood' }))}`;
}

start(async (user) => {
  const data = await api('/api/dashboard');
  const show = user.role === 'hospital' ? hospitalDashboard : personDashboard;
  render(document.getElementById('main'), html`<div class="container page">${show(user, data)}</div>`);
});
