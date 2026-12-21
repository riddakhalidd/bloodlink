// Pieces of the page that are used in more than one place.
import { html } from './html.js';
import { date, daysFromToday, neededText, plural } from './format.js';

export const icon = (name) =>
  html`<svg class="icon" aria-hidden="true" focusable="false"><use href="/images/icons.svg#${name}"></use></svg>`;

export const verifiedBadge = (text = 'Verified') => html`<span class="verified">${icon('shield-check')}${text}</span>`;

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
  bag({ group: r.blood_group, level: r.donated / r.units, label: `${r.blood_group} blood, ${r.donated} of ${plural(r.units, 'unit')} received` });

function requestRow(r) {
  const left = r.units - r.donated;
  const urgent = r.state === 'open' && daysFromToday(r.needed_by) <= 1;
  return html`<li class="request-row ${urgent && 'is-urgent'}">
    ${requestBag(r)}
    <div class="request-main">
      <h3><a href="/requests/${r.id}">${r.blood_group} needed at ${r.hospital_name}</a></h3>
      <ul class="facts">
        <li>${icon('map-pin')}${r.city}</li>
        <li>${icon('calendar')}${neededText(r.needed_by)}</li>
        ${r.owner_verified && html`<li>${verifiedBadge('Verified hospital')}</li>`}
      </ul>
    </div>
    <p class="request-units">
      ${left > 0 ? html`<strong>${left}</strong> ${left === 1 ? 'unit' : 'units'} still needed` : html`<strong>Complete</strong>`}${r.offered > 0 && left > 0 && html`<br><span>${plural(r.offered, 'donor')} offered</span>`}
    </p>
  </li>`;
}
export const requestList = (requests) => html`<ul class="request-list">${requests.map(requestRow)}</ul>`;

// The requests someone made themselves.
export const myRequests = (requests) => html`<table class="table">
  <caption class="visually-hidden">Your requests, open ones first</caption>
  <thead><tr><th scope="col">Patient</th><th scope="col">Group</th><th scope="col">Received</th><th scope="col">Offers</th><th scope="col">Needed by</th><th scope="col">Status</th></tr></thead>
  <tbody>${requests.map((r) => html`<tr>
    <td data-label="Patient"><a href="/requests/${r.id}">${r.patient_name}</a></td>
    <td data-label="Group">${r.blood_group}</td>
    <td data-label="Received">${r.donated} of ${r.units}</td>
    <td data-label="Offers">${r.offered ? plural(r.offered, 'donor') : 'None'}</td>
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

// Simple columns. The value is printed on each one.
export function chart({ heading, data, emptyText }) {
  if (data.every((d) => !d.value)) return html`<figure class="chart"><figcaption>${heading}</figcaption><p class="chart-empty">${emptyText}</p></figure>`;
  const max = Math.max(...data.map((d) => d.value));
  const step = 600 / data.length;
  const wide = Math.min(44, step * 0.6);
  const column = (d, i) => {
    const h = d.value ? Math.max(6, Math.round((145 * d.value) / max)) : 0;
    const x = step * i + step / 2;
    return html`<g class="chart-col"><title>${d.label}: ${plural(d.value, 'unit')}</title>
      <rect class="chart-hit" x="${step * i}" y="0" width="${step}" height="215"></rect>
      ${h > 0 && html`<path class="chart-bar" d="M${x - wide / 2} 184v${4 - h}q0 -4 4 -4h${wide - 8}q4 0 4 4v${h - 4}z"></path>`}
      <text class="${d.value ? 'chart-value' : 'chart-zero'}" x="${x}" y="${175 - h}" text-anchor="middle">${d.value}</text>
      <text class="chart-label" x="${x}" y="208" text-anchor="middle">${d.label.replace('-', '−')}</text></g>`;
  };
  return html`<figure class="chart"><figcaption>${heading}</figcaption>
    <svg viewBox="0 0 600 220" role="img" aria-label="${heading}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}">
      <line class="chart-base" x1="0" y1="184.5" x2="600" y2="184.5"></line>${data.map(column)}
    </svg></figure>`;
}
