import { api } from '../api.js';
import { html, render } from '../html.js';
import { date } from '../format.js';
import { bag, myRequests, requestList } from '../components.js';
import { start } from '../layout.js';

const block = (id, title, content, link = '') => html`<section class="block" aria-labelledby="${id}"><div class="section-head"><h2 id="${id}">${title}</h2>${link}</div>${content}</section>`;
const askButton = html`<a class="button" href="/requests/new">Request blood</a>`;

function donorBand(user, { readiness: state, history }) {
  const text = {
    resting: `Your last donation was on ${user.last_donation && date(user.last_donation)}. The bag fills as you recover.`,
    group: 'A blood test will tell you. Then add it in your profile.',
    paused: 'Turn requests back on whenever you like.',
    age: 'Thank you for wanting to help. You can still share requests.'
  }[state.reason] ?? `Families in ${user.city} can find you when they need blood you can give.`;
  const level = state.reason === 'resting' ? 1 - state.left / state.total : state.ready || state.reason === 'paused' ? 1 : 0;
  return html`<section class="status-band ${state.ready && 'is-ready'}" aria-labelledby="status-title">
    ${bag({ group: user.blood_group === 'unknown' ? '?' : user.blood_group, level, label: `Your blood group: ${user.blood_group}` })}
    <div><h2 id="status-title">${state.title}</h2><p>${text}</p>
      ${state.reason === 'group' && html`<a class="button button-small" href="/profile#donor">Add blood group</a>`}
      ${(state.ready || state.reason === 'paused') && html`<div class="actions">
        <button class="button button-small" type="button" data-send="/api/profile/donated" data-title="Did you give blood today?" data-confirm="Your rest time starts and families stop calling you." data-yes="Yes, I donated">I donated today</button>
        <button class="button button-small button-quiet" type="button" data-send="/api/profile/availability" data-method="PUT"
          data-body="${JSON.stringify({ available: !state.ready })}">${state.ready ? 'Pause requests' : 'Get requests again'}</button></div>`}
      ${history[0]?.today > 0 && html`<button class="button button-small button-quiet" type="button" data-send="/api/profile/donated" data-method="DELETE">Undo today's donation</button>`}</div>
    <p class="status-count"><strong>${history.length}</strong> ${history.length === 1 ? 'unit' : 'units'} given through BloodLink</p>
  </section>`;
}

// Families can only call donors who agreed to share their number.
const shareNote = html`<div class="notice share-note"><p><strong>Families cannot call you yet.</strong> Your number is hidden. If you share it, only people with an open request that matches your blood can see it.</p>
  <button class="button button-small" type="button" data-send="/api/profile/sharing" data-method="PUT" data-body='{"share": true}'>Share my number</button></div>`;

const joinBand = html`<section class="status-band join"><img src="/images/mascot.webp" width="270" height="285" alt="">
  <div><h2>You can give blood too</h2><p>Add your blood group and date of birth, and we will tell you when someone near you needs it.</p>
  <a class="button button-small" href="/profile#donor">Become a donor</a></div></section>`;

const givenTable = (history) => html`<table class="table"><caption class="visually-hidden">Donations you gave</caption>
  <thead><tr><th scope="col">Date</th><th scope="col">City</th></tr></thead>
  <tbody>${history.map((h) => html`<tr><td data-label="Date">${date(h.donated_on)}</td><td data-label="City">${h.city}</td></tr>`)}</tbody></table>`;

// Requests whose date passed without being completed.
const waiting = ({ requests }) => requests.filter((r) => r.state === 'expired');

const personDashboard = (user, data) => html`
  <div class="page-head"><h1>Hello, ${user.name.split(' ')[0]}</h1>${askButton}</div>
  ${user.isDonor ? donorBand(user, data) : joinBand}
  ${user.isDonor && !user.share_phone && shareNote}
  ${waiting(data).length > 0 && block('late-title', 'Did you receive the blood?', requestList(waiting(data)))}
  ${data.readiness?.ready && block('match-title', 'People you can help',
    data.matching.length ? requestList(data.matching) : html`<p class="muted">No one needs your blood group right now. We will alert you when they do.</p>`,
    html`<a href="/requests?match=1">See all matches</a>`)}
  ${block('mine-title', 'Requests you made', data.requests.length ? myRequests(data.requests)
    : html`<p class="muted">You have not asked for blood. If you ever need to, <a href="/requests/new">post a request</a> and nearby donors are told at once.</p>`)}
  ${data.history.length > 0 && block('given-title', 'Your donations', givenTable(data.history))}`;

start(async (user) => {
  const data = await api('/api/dashboard');
  render(document.getElementById('main'), html`<div class="container page">${personDashboard(user, data)}</div>`);
});
