// Pieces of the page that are used in more than one place.
import { html } from './html.js';
import { date, daysFromToday, neededText, phone, plural } from './format.js';

export const icon = (name) =>
  html`<svg class="icon" aria-hidden="true" focusable="false"><use href="/images/icons.svg#${name}"></use></svg>`;


const STATES = { open: 'Open', expired: 'Date passed', fulfilled: 'Complete', cancelled: 'Cancelled' };
export const stateBadge = (state) => html`<span class="state state-${state}">${STATES[state]}</span>`;

// The blood bag that fills up as donations arrive. level goes from 0 (empty) to 1 (full).
let bags = 0;
export function bag({ group, level, label }) {
  const id = `bag-${++bags}`;
  const height = Math.round(74 * Math.min(1, Math.max(0, level)));
  return html`<svg class="bag" viewBox="0 0 84 118" role="img" aria-label="${label}">
    <path class="bag-tube" d="M42 1v15"></path>
    <rect class="bag-neck" x="32" y="12" width="20" height="11" rx="3"></rect>
    <clipPath id="${id}"><rect x="9" y="27" width="66" height="74" rx="14"></rect></clipPath>
    <rect class="bag-shell" x="4" y="22" width="76" height="84" rx="18"></rect>
    <g clip-path="url(#${id})">
      <rect class="bag-empty" x="9" y="27" width="66" height="74"></rect>
      <rect class="bag-fill" x="9" y="${101 - height}" width="66" height="${height}"></rect>
    </g>
    <rect class="bag-label" x="17" y="47" width="50" height="34" rx="6"></rect>
    <text class="bag-group" x="42" y="71" text-anchor="middle">${group.replace('-', '−')}</text>
    <rect class="bag-neck" x="30" y="106" width="24" height="8" rx="3"></rect>
  </svg>`;
}
export const requestBag = (r) =>
  bag({ group: r.blood_group, level: r.received / r.units, label: `${r.blood_group} blood, ${r.received} of ${plural(r.units, 'unit')} received` });

function requestRow(r) {
  const left = r.units - r.received;
  const urgent = r.state === 'open' && daysFromToday(r.needed_by) <= 1;
  return html`<li class="request-row ${urgent && 'is-urgent'}">
    ${requestBag(r)}
    <div class="request-main">
      <h3><a href="/requests/${r.id}">${r.blood_group} needed at ${r.hospital_name}</a></h3>
      <ul class="facts">
        <li>${icon('map-pin')}${r.city}</li>
        <li>${icon('calendar')}${neededText(r.needed_by)}</li>
      </ul>
    </div>
    <p class="request-units">
      ${left > 0 ? html`<strong>${left}</strong> ${left === 1 ? 'unit' : 'units'} still needed` : html`<strong>Complete</strong>`}
    </p>
  </li>`;
}
export const requestList = (requests) => html`<ul class="request-list">${requests.map(requestRow)}</ul>`;

// Call and WhatsApp buttons. WhatsApp opens with the message already written, and only works for mobile numbers.
export const contact = (number, message) => html`<a class="button button-small" href="tel:${number}">${icon('phone')}Call</a>
  ${/^03\d{9}$/.test(number) && html`<a class="button button-small button-quiet" href="https://wa.me/92${number.slice(1)}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">WhatsApp</a>`}`;

// Donors a family can call for one request.
const askDonor = (r) => `Assalam o Alaikum. I found you on BloodLink. ${r.blood_group} blood is needed at ${r.hospital_name}, ${r.city}. ${neededText(r.needed_by)}. Can you help? ${location.origin}/requests/${r.id}`;
export const callList = (donors, request) => html`<ul class="people">${donors.map((d) => html`<li>
  <span class="group-chip">${d.blood_group}</span>
  <div><strong>${d.name}</strong><br><span class="muted">${d.city}, </span><span class="number">${phone(d.phone)}</span></div>
  <div class="people-actions">${contact(d.phone, askDonor(request))}</div></li>`)}</ul>`;
export const quietNote = (quiet) => quiet > 0 && html`<p class="tip muted">${quiet === 1 ? '1 more matching donor prefers' : `${quiet} more matching donors prefer`} to call you. They can see your contact number.</p>`;

// The requests someone made themselves.
export const myRequests = (requests) => html`<table class="table">
  <caption class="visually-hidden">Your requests, open ones first</caption>
  <thead><tr><th scope="col">Patient</th><th scope="col">Group</th><th scope="col">Received</th><th scope="col">Needed by</th><th scope="col">Status</th></tr></thead>
  <tbody>${requests.map((r) => html`<tr>
    <td data-label="Patient"><a href="/requests/${r.id}">${r.patient_name}</a></td>
    <td data-label="Group">${r.blood_group}</td>
    <td data-label="Received">${r.received} of ${r.units}</td>
    <td data-label="Needed by">${date(r.needed_by)}</td>
    <td data-label="Status">${stateBadge(r.state)}</td>
  </tr>`)}</tbody>
</table>`;

export const empty = ({ heading, text, href, action }) => html`<div class="empty">
  <img src="/images/mascot.webp" width="270" height="285" alt="">
  <h3>${heading}</h3>
  <p>${text}</p>
  ${href && html`<a class="button" href="${href}">${action}</a>`}
</div>`;

// Previous and next links that keep the current filters.
export function pager({ page, pages }) {
  if (pages <= 1) return '';
  const link = (n) => {
    const params = new URLSearchParams(location.search);
    if (n > 1) params.set('page', n); else params.delete('page');
    return `${location.pathname}${params.size ? `?${params}` : ''}`;
  };
  return html`<nav class="pager" aria-label="Pages">
    ${page > 1 && html`<a class="button button-quiet" href="${link(page - 1)}" rel="prev">Previous</a>`}
    <span>Page ${page} of ${pages}</span>
    ${page < pages && html`<a class="button button-quiet" href="${link(page + 1)}" rel="next">Next</a>`}
  </nav>`;
}
