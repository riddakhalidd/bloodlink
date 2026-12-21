// One blood request. What you see depends on who you are.
import { api, early } from '../api.js';
import { html, render } from '../html.js';
import { date, neededText, phone, plural } from '../format.js';
import { callList, contact, quietNote, requestBag, stateBadge } from '../components.js';
import { setBack, start } from '../layout.js';

const id = location.pathname.split('/')[2];
early(`/api/requests/${id}`);
// A button that asks first, then does something on the server.
const action = ({ send, body, label, title, confirm, yes, style = '' }) => html`<button class="button ${style}" type="button" data-send="${send}"
  ${body && html`data-body="${JSON.stringify(body)}"`}
  ${confirm && html`data-title="${title}" data-confirm="${confirm}" data-yes="${yes}"`}>${label}</button>`;
const link = (href, label, style = '') => html`<a class="button ${style}" href="${href}">${label}</a>`;

const row = (term, value) => html`<div><dt>${term}</dt><dd>${value}</dd></div>`;

function details({ request: r, isOwner, isAdmin, donorGroups }) {
  return html`<dl class="details">
    ${row('Hospital', `${r.hospital_name}, ${r.city}`)}
    ${row('When', `${neededText(r.needed_by)} (${date(r.needed_by)})`)}
    ${row('Requested by', r.owner_name)}
    ${row('Donors who match', donorGroups.join(', '))}
    ${(isOwner || isAdmin) && html`
      ${row('Patient', `${r.patient_name}, ${r.patient_age === 0 ? 'under 1 year' : plural(r.patient_age, 'year')}, ${r.patient_gender}`)}
      ${row('Contact', r.contact_phone ? html`<a href="tel:${r.contact_phone}">${phone(r.contact_phone)}</a>` : 'Removed')}`}
    ${r.note && html`<div class="wide"><dt>Note</dt><dd>${r.note}</dd></div>`}
  </dl>`;
}

function donorsToCall({ request: r, nearby }) {
  if (!nearby) return '';
  return html`<section class="to-call" aria-labelledby="donors-title">
    <h2 id="donors-title">Donors you can call</h2>
    ${nearby.donors.length ? callList(nearby.donors, r)
      : html`<p class="muted">No donors in ${r.city} have shared their number for this blood group yet.</p>`}
    ${quietNote(nearby.quiet)}
    <p class="tip"><a href="/donors?request=${r.id}&city=">See donors in every city</a></p>
  </section>`;
}

const count = (r, step) => ({ send: `/api/requests/${r.id}/received`, body: { was: r.received, received: r.received + step } });

function ownerPanel(r) {
  const text = {
    open: 'Call a donor. Each time one unit is given, press the button below.',
    expired: 'The date has passed. If you received the blood, count it below. If you still need it, change the date.',
    fulfilled: 'All the blood you asked for has arrived. We hope the patient recovers soon.',
    cancelled: 'This request is cancelled. Donors can no longer see it.'
  }[r.state];
  const active = r.status === 'open';
  return html`<h2>Your request</h2><p>${text}</p>
    ${active && action({ ...count(r, 1), label: 'Blood received' })}
    ${r.received > 0 && r.status !== 'cancelled' && action({ ...count(r, -1), label: 'Undo last unit', style: 'button-text' })}
    ${active && html`${link(`/requests/${r.id}/edit`, r.state === 'expired' ? 'Change the date' : 'Edit request', 'button-quiet')}
      ${action({ send: `/api/requests/${r.id}/cancel`, label: 'Cancel request', style: 'button-text', title: 'Cancel this request?', confirm: 'Donors will no longer see it. This cannot be undone.', yes: 'Cancel request' })}`}
    ${!active && link('/requests/new', 'Make a new request', 'button-quiet')}`;
}

// The panel on the right: the one thing this person can do next.
function nextStep({ request: r, isOwner, isAdmin, canCall, compatible, readiness }, user) {
  if (isOwner) return ownerPanel(r);
  if (r.state !== 'open') return html`<h2>This request is closed</h2><p>${r.state === 'fulfilled' ? 'All the blood needed has arrived.' : 'It no longer needs donors.'}</p>${link('/requests', 'See open requests')}`;
  if (isAdmin) {
    return html`<h2>Admin</h2><p>Close this request if it looks fake or breaks the rules.</p>
      ${action({ send: `/api/admin/requests/${r.id}/close`, label: 'Close request', style: 'button-quiet', title: 'Close this request?', confirm: 'The requester will be told. This cannot be undone.', yes: 'Close request' })}`;
  }
  if (canCall) {
    const message = `Assalam o Alaikum. I saw your request on BloodLink for ${r.blood_group} blood at ${r.hospital_name}, ${r.city}. I can donate. Is it still needed? ${location.origin}/requests/${r.id}`;
    return html`<h2>You can help here</h2><p>Your ${user.blood_group} blood matches. Call the family to agree on a time.</p>
      <p class="number">${phone(r.contact_phone)}</p><div class="actions">${contact(r.contact_phone, message)}</div>
      <p class="hint">Eat, drink water and take your CNIC with you. After you give blood, press "I donated today" on your <a href="/dashboard">dashboard</a>.</p>`;
  }
  if (!user) return html`<h2>Can you help?</h2><p>Log in or join as a donor to see the contact number.</p>${link(`/login?next=/requests/${r.id}`, 'Log in to help')}${link('/register/donor', 'Become a donor', 'button-quiet')}`;
  if (!user.isDonor) return html`<h2>Can you help?</h2><p>Add your donor details once, then you can see the contact number.</p>${link('/profile#donor', 'Become a donor')}`;
  if (user.blood_group === 'unknown') return html`<h2>Add your blood group</h2><p>We need it to know who you can help.</p>${link('/profile#donor', 'Update my profile')}`;
  if (!compatible) return html`<h2>Your group does not match</h2><p>${user.blood_group} blood cannot go to a ${r.blood_group} patient. You can still share this with someone who can help.</p>${link('/requests?match=1', 'See who I can help')}`;
  return html`<h2>${readiness.title}</h2><p>You can still share this request with someone who can help.</p>`;
}

function share(r) {
  if (r.state !== 'open') return '';
  const text = `${r.blood_group} blood is needed at ${r.hospital_name}, ${r.city}. ${neededText(r.needed_by)}. Can you help? ${location.origin}/requests/${r.id}`;
  return html`<div class="share"><h3>Share this request</h3>
    <a class="button button-quiet button-small" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">WhatsApp</a>
    <button class="button button-quiet button-small" type="button" data-copy="${text}">Copy message</button></div>`;
}

start(async (user) => {
  const data = await api(`/api/requests/${id}`);
  const { request: r, isOwner } = data;
  const title = `${r.blood_group} blood needed in ${r.city}`;
  document.title = `${title} | BloodLink`;
  if (isOwner) setBack(['dashboard', '/dashboard']);
  render(document.getElementById('main'), html`<div class="container page"><div class="detail">
    <div class="detail-main">
      <header class="detail-head">${requestBag(r)}<div>${stateBadge(r.state)}<h1>${title}</h1>
        <p class="progress-text"><strong>${r.received} of ${plural(r.units, 'unit')}</strong> received</p></div></header>
      ${details(data)}
      ${donorsToCall(data)}
    </div>
    <aside class="detail-side panel" aria-label="What you can do">${nextStep(data, user)}${share(r)}</aside>
  </div></div>`);
});
