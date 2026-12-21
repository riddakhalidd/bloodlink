import { early } from '../api.js';
import { html, render } from '../html.js';
import { phone, plural } from '../format.js';
import { pager } from '../components.js';
import { liveList } from '../live-list.js';
import { start } from '../layout.js';

early(`/api/admin/users${location.search}`);

const badge = (style, text) => html`<span class="state state-${style}">${text}</span>`;
function status(u) {
  if (!u.active) return badge('cancelled', 'Blocked');
  if (u.reset_requested) return badge('expired', 'Needs a password');
  if (u.role === 'hospital') return u.verified ? badge('fulfilled', 'Verified') : badge('expired', 'Not verified');
  return '';
}

function actions(u) {
  const send = `/api/admin/users/${u.id}`;
  const verify = u.verified
    ? html`<button class="button button-small button-quiet" type="button" data-send="${send}/verified" data-method="PUT" data-body='{"verified": false}'>Remove badge</button>`
    : html`<button class="button button-small" type="button" data-send="${send}/verified" data-method="PUT" data-body='{"verified": true}' data-title="Verify this hospital?" data-confirm="Call ${phone(u.phone)} first and make sure ${u.name} is real." data-yes="Verify">Verify</button>`;
  const block = u.active
    ? html`<button class="button button-small button-text" type="button" data-send="${send}/active" data-method="PUT" data-body='{"active": false}' data-title="Block this account?" data-confirm="${u.name} is logged out, and their open requests and offers are closed." data-yes="Block">Block</button>`
    : html`<button class="button button-small button-text" type="button" data-send="${send}/active" data-method="PUT" data-body='{"active": true}'>Unblock</button>`;
  return html`${u.role === 'hospital' && u.active > 0 && verify}
    ${u.active > 0 && html`<button class="button button-small button-quiet" type="button" data-send="${send}/password" data-title="Give a temporary password?" data-confirm="The current password of ${u.name} stops working." data-yes="Make password">New password</button>`}
    ${block}`;
}

const kind = (u) => (u.role === 'hospital' ? 'Hospital' : u.blood_group ? `Donor, ${u.blood_group}` : 'Requester');
const account = (u) => html`<li><div><strong>${u.name}</strong> ${status(u)}<br>
  <span class="muted">${kind(u)}, ${u.address && `${u.address}, `}${u.city}, ${phone(u.phone)}</span></div><div class="people-actions">${actions(u)}</div></li>`;

start(() => liveList({
  url: '/api/admin/users',
  show({ users, totals, pager: pages }, results) {
    document.querySelectorAll('[data-number]').forEach((el) => { el.textContent = totals[el.dataset.number]; });
    render(results, html`<p class="count">${plural(pages.total, 'account')}</p>
      ${users.length ? html`<ul class="people">${users.map(account)}</ul>${pager(pages)}` : html`<p class="muted">No accounts match.</p>`}`);
  }
}));
