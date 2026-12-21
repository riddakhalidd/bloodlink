// One blood request. What you see depends on who you are.
import { api, early } from '../api.js';
import { html, render } from '../html.js';
import { date, neededText, phone, plural } from '../format.js';
import { icon, requestBag, stateBadge, verifiedBadge } from '../components.js';
import { setBack, start } from '../layout.js';

const id = location.pathname.split('/')[2];
early(`/api/requests/${id}`);
const STATUS = { invited: 'Invited, no answer yet', offered: 'Offered to donate', donated: 'Donated', declined: 'Said no', withdrawn: 'Withdrew', released: 'Closed' };

// A button that asks first, then does something on the server.
const action = ({ send, label, title, confirm, yes, style = '' }) => html`<button class="button ${style}" type="button" data-send="${send}"
  ${confirm && html`data-title="${title}" data-confirm="${confirm}" data-yes="${yes}"`}>${label}</button>`;
const link = (href, label, style = '') => html`<a class="button ${style}" href="${href}">${label}</a>`;

const row = (term, value) => html`<div><dt>${term}</dt><dd>${value}</dd></div>`;

function details({ request: r, canSeeDetails, donorGroups }) {
  const owner = r.owner_role === 'hospital'
    ? html`${r.owner_name} ${r.owner_verified ? verifiedBadge() : html`<span class="unverified">Not verified yet</span>`}` : r.owner_name;
  return html`<dl class="details">
    ${row('Hospital', `${r.hospital_name}, ${r.city}`)}
    ${row('When', `${neededText(r.needed_by)} (${date(r.needed_by)})`)}
    ${row('Requested by', owner)}
    ${row('Donors who match', donorGroups.join(', '))}
    ${canSeeDetails && html`
      ${row('Patient', `${r.patient_name}, ${r.patient_age === 0 ? 'under 1 year' : plural(r.patient_age, 'year')}, ${r.patient_gender}`)}
      ${row('Contact', r.contact_phone ? html`<a href="tel:${r.contact_phone}">${phone(r.contact_phone)}</a>` : 'Removed')}`}
    ${r.note && html`<div class="wide"><dt>Note</dt><dd>${r.note}</dd></div>`}
  </dl>`;
}

function donorList({ request: r, people, isOwner }) {
  const open = r.state === 'open';
  const person = (p) => html`<li>
    <span class="group-chip">${p.blood_group || '–'}</span>
    <div><strong>${p.name}</strong><br><span class="muted">${STATUS[p.status]}${p.donated_on && ` on ${date(p.donated_on)}`}</span></div>
    ${p.status === 'offered' && html`<div class="people-actions">
      ${link(`tel:${p.phone}`, `Call ${phone(p.phone)}`, 'button-small button-quiet')}
      ${isOwner && r.status === 'open' && html`
        ${action({ send: `/api/matches/${p.id}/confirm`, label: 'Confirm donation', style: 'button-small', title: 'Confirm this donation?', confirm: `Only confirm after ${p.name} has given blood. This cannot be undone.`, yes: 'Yes, donated' })}
        ${action({ send: `/api/matches/${p.id}/release`, label: 'Did not come', style: 'button-small button-text', title: 'Remove this offer?', confirm: `Use this if ${p.name} could not come. Another donor can then offer to help.`, yes: 'Remove offer' })}`}
    </div>`}</li>`;
  return html`<section aria-labelledby="donors-title">
    <div class="section-head"><h2 id="donors-title">Donors</h2>
      ${isOwner && open && r.donated + r.offered < r.units && link(`/donors?request=${r.id}`, 'Invite donors', 'button-small')}</div>
    ${people.length ? html`<ul class="people">${people.map(person)}</ul>`
      : html`<p class="muted">No donors yet.${isOwner && open && ' Matching donors nearby have been told. You can also invite them yourself.'}</p>`}
  </section>`;
}

function ownerPanel(r) {
  const text = {
    open: 'We tell you when a donor offers. Confirm each donation after it happens.',
    expired: 'The date has passed, so donors cannot see this. Change the date to open it again.',
    fulfilled: 'All the blood you asked for has arrived. We hope the patient recovers soon.',
    cancelled: 'This request is cancelled. Donors can no longer see it in the list.'
  }[r.state];
  return html`<h2>Your request</h2><p>${text}</p>
    ${r.status === 'open' ? html`${link(`/requests/${r.id}/edit`, r.state === 'expired' ? 'Change the date' : 'Edit request')}
      ${action({ send: `/api/requests/${r.id}/cancel`, label: 'Cancel request', style: 'button-quiet', title: 'Cancel this request?', confirm: 'Donors who offered will be told it is no longer needed. This cannot be undone.', yes: 'Cancel request' })}`
      : link('/requests/new', 'Make a new request')}`;
}

// The panel on the right: the one thing this person can do next.
function nextStep({ request: r, isOwner, isAdmin, match, activeElsewhere, compatible, readiness }, user) {
  if (isOwner) return ownerPanel(r);
  if (match?.status === 'offered') {
    return html`<h2>You offered to donate</h2><p>Call to agree on a time, then go to ${r.hospital_name}. Eat, drink water and take your CNIC with you.</p>
      ${link(`tel:${r.contact_phone}`, html`${icon('phone')}Call ${phone(r.contact_phone)}`)}
      ${action({ send: `/api/matches/${match.id}/withdraw`, label: "I can't make it", style: 'button-quiet', title: 'Withdraw your offer?', confirm: 'The requester will be told, so they can find someone else.', yes: 'Withdraw offer' })}`;
  }
  if (match?.status === 'donated') return html`<h2>You helped here</h2><p>You gave one unit on ${date(match.donated_on)}. Thank you.</p>${link('/dashboard', 'Go to dashboard')}`;
  if (r.state !== 'open') return html`<h2>This request is closed</h2><p>${r.state === 'fulfilled' ? 'All the blood needed has arrived.' : 'It no longer needs donors.'}</p>${link('/requests', 'See open requests')}`;
  if (r.donated + r.offered >= r.units) return html`<h2>Enough donors for now</h2><p>If someone cannot come, this request opens up again.</p>${link('/requests', 'See other requests')}`;
  if (isAdmin) {
    return html`<h2>Admin</h2><p>Close this request if it looks fake or breaks the rules.</p>
      ${action({ send: `/api/admin/requests/${r.id}/close`, label: 'Close request', style: 'button-quiet', title: 'Close this request?', confirm: 'The requester and waiting donors will be told. This cannot be undone.', yes: 'Close request' })}`;
  }
  if (!user) return html`<h2>Can you help?</h2><p>Log in or join as a donor to offer. You will then see the contact number.</p>${link(`/login?next=/requests/${r.id}`, 'Log in to help')}${link('/register/donor', 'Become a donor', 'button-quiet')}`;
  if (user.role === 'hospital') return html`<h2>For donors</h2><p>Only personal accounts can offer to donate.</p>`;
  if (!user.isDonor) return html`<h2>Can you help?</h2><p>Add your donor details once, then you can offer to donate.</p>${link('/profile#donor', 'Become a donor')}`;
  if (user.blood_group === 'unknown') return html`<h2>Add your blood group</h2><p>We need it to know who you can help.</p>${link('/profile#donor', 'Update my profile')}`;
  if (!compatible) return html`<h2>Your group does not match</h2><p>${user.blood_group} blood cannot go to a ${r.blood_group} patient. You can still share this with someone who can help.</p>${link('/requests?match=1', 'See who I can help')}`;
  if (!readiness.ready && readiness.reason !== 'paused') return html`<h2>${readiness.title}</h2><p>You can still share this request with someone who can help.</p>`;
  if (activeElsewhere) return html`<h2>You already have an offer open</h2><p>You can give one unit at a time. Finish or withdraw that offer first.</p>${link('/dashboard', 'See my offer')}`;
  const invited = match?.status === 'invited';
  return html`<h2>${invited ? 'You are invited to help' : 'You can help here'}</h2>
    <p>Your ${user.blood_group} blood matches. If you offer, you and the requester will see each other's phone number.</p>
    ${action({ send: `/api/requests/${r.id}/offer`, label: 'Offer to donate', title: 'Offer to donate?', confirm: `You are promising one unit of blood at ${r.hospital_name}, ${r.city}. Please only offer if you can really go.`, yes: "Yes, I'll donate" })}
    ${invited && action({ send: `/api/matches/${match.id}/decline`, label: "No, I can't", style: 'button-quiet' })}`;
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
  const { request: r, isOwner, isAdmin } = data;
  const title = `${r.blood_group} blood needed in ${r.city}`;
  document.title = `${title} | BloodLink`;
  if (isOwner) setBack(['dashboard', '/dashboard']);
  render(document.getElementById('main'), html`<div class="container page"><div class="detail">
    <div class="detail-main">
      <header class="detail-head">${requestBag(r)}<div>${stateBadge(r.state)}<h1>${title}</h1>
        <p class="progress-text"><strong>${r.donated} of ${plural(r.units, 'unit')}</strong> received${r.offered > 0 && `, ${plural(r.offered, 'donor')} on the way`}</p></div></header>
      ${details(data)}
      ${(isOwner || isAdmin) && donorList(data)}
    </div>
    <aside class="detail-side panel" aria-label="What you can do">${nextStep(data, user)}${share(r)}</aside>
  </div></div>`);
});
