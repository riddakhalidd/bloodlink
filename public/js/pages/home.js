import { api } from '../api.js';
import { html, render } from '../html.js';
import { plural } from '../format.js';
import { requestList } from '../components.js';
import { start } from '../layout.js';

// Which groups each blood group can give to.
const GROUPS = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
const GIVES_TO = {
  'O-': GROUPS,
  'O+': ['O+', 'A+', 'B+', 'AB+'],
  'A-': ['A-', 'A+', 'AB-', 'AB+'],
  'A+': ['A+', 'AB+'],
  'B-': ['B-', 'B+', 'AB-', 'AB+'],
  'B+': ['B+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+']
};
const nice = (group) => group.replace('-', '−');

function setupExplorer() {
  const root = document.querySelector('.explorer');
  const show = (group) => {
    const lists = { gives: GIVES_TO[group], takes: GROUPS.filter((g) => GIVES_TO[g].includes(group)) };
    root.querySelectorAll('[data-picked]').forEach((el) => { el.textContent = nice(group); });
    for (const [row, groups] of Object.entries(lists)) {
      root.querySelectorAll(`[data-row="${row}"] li`).forEach((li) => {
        const on = groups.includes(li.dataset.group);
        li.classList.toggle('is-on', on);
        li.toggleAttribute('aria-hidden', !on);
      });
    }
    let note = `${nice(group)} donors can help ${lists.gives.length} of the 8 groups.`;
    if (group === 'O-') note = 'O− can go to anyone, so it is often used in emergencies.';
    if (group === 'AB+') note = 'AB+ patients can receive every group.';
    document.getElementById('explorer-note').textContent = note;
    const link = document.getElementById('explorer-link');
    link.href = `/requests?group=${encodeURIComponent(group)}`;
    link.textContent = `See ${nice(group)} requests`;
  };
  root.addEventListener('change', ({ target }) => show(target.value));
  show(root.querySelector('input:checked').value);
}

function setupButtons(user) {
  const ask = document.getElementById('ask-link');
  const give = document.getElementById('give-link');
  if (user?.role === 'admin') { ask.href = '/admin'; ask.textContent = 'Open admin'; give.hidden = true; }
  else if (user?.isDonor) { give.href = '/dashboard'; give.textContent = 'See who I can help'; }
  else if (user?.role === 'hospital') { give.href = '/dashboard'; give.textContent = 'My dashboard'; }
  else if (user) give.href = '/profile#donor';
}

setupExplorer();
start(async (user) => {
  setupButtons(user);
  const { urgent, totals } = await api('/api/home');
  document.querySelector('.needed .section-head a').textContent = `See all ${totals.open_requests} open requests`;
  document.getElementById('totals').textContent =
    `${plural(totals.donors, 'donor')} in ${totals.cities} ${totals.cities === 1 ? 'city' : 'cities'} have given ${plural(totals.donations, 'unit')} so far`;
  render(document.getElementById('urgent'), urgent.length ? requestList(urgent) : html`<p class="on-red">No one is waiting for blood right now.</p>`);
});
