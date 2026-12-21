// The parts every page shares: menu, Home and Back buttons, footer, phone tabs, dialog and messages.
import { api } from './api.js';
import { html, render } from './html.js';
import { icon } from './components.js';
import { ask, showWaitingToast, toast, toastNext } from './messages.js';

const here = location.pathname;
const CITIES = ['Abbottabad', 'Bahawalpur', 'Faisalabad', 'Gujranwala', 'Gujrat', 'Hyderabad', 'Islamabad', 'Jhelum', 'Karachi', 'Lahore',
  'Larkana', 'Mardan', 'Multan', 'Murree', 'Okara', 'Peshawar', 'Quetta', 'Rahim Yar Khan', 'Rawalpindi', 'Sahiwal', 'Sargodha',
  'Sheikhupura', 'Sialkot', 'Sukkur', 'Swat'];

const brand = (name, className) => html`<svg class="${className}" aria-hidden="true" focusable="false"><use href="/images/brand.svg#${name}"></use></svg>`;
const current = (on) => on && html`aria-current="page"`;
const badge = (unread) => html`<span class="badge" data-unread ${!unread && html`hidden`}>${unread}</span>`;

function header(user) {
  const links = [['/requests', 'Requests'], ['/donors', 'Find donors'], ['/community', 'Community'], ['/can-i-donate', 'Can I donate?'], ['/about', 'About']];
  if (user) links.unshift(user.role === 'admin' ? ['/admin', 'Admin'] : ['/dashboard', 'Dashboard']);
  const account = user
    ? html`<a class="nav-icon" href="/notifications" ${current(here === '/notifications')}>${icon('bell')}<span class="nav-text">Alerts</span> ${badge(user.unread)}</a>
        <a class="nav-icon" href="/profile" ${current(here === '/profile')}>${icon('user')}<span class="nav-name">${user.name}</span></a>
        <button class="nav-pill" type="button" data-send="/api/logout">Log out</button>`
    : html`<a class="nav-link" href="/login" ${current(here === '/login')}>Log in</a>
        <a class="nav-pill" href="/register">Join BloodLink</a>`;
  return html`<div class="container header-row">
    <a class="brand" href="/">${brand('logo', 'logo-mark')}${brand('wordmark', 'wordmark')}<span class="visually-hidden">BloodLink home</span></a>
    <button class="menu-button" type="button" aria-expanded="false" aria-controls="site-menu">${icon('menu')}Menu</button>
    <nav id="site-menu" class="site-nav" aria-label="Main">
      <ul>${links.map(([href, label]) => html`<li><a href="${href}" ${current(here === href || here.startsWith(`${href}/`))}>${label}</a></li>`)}</ul>
      <div class="nav-account">${account}</div>
    </nav>
  </div>`;
}

// Where the Back button goes from pages that belong to another page.
function backLink(user) {
  const edit = here.match(/^\/requests\/(\d+)\/edit$/);
  if (edit) return ['this request', `/requests/${edit[1]}`];
  if (here === '/requests/new') return ['dashboard', '/dashboard'];
  if (here.startsWith('/requests/')) return ['requests', '/requests'];
  if (here.startsWith('/register/')) return ['account types', '/register'];
  if (here === '/forgot-password') return ['log in', '/login'];
  if (user && ['/profile', '/notifications'].includes(here)) return user.role === 'admin' ? ['admin', '/admin'] : ['dashboard', '/dashboard'];
  return null;
}
export function setBack(back) {
  const bar = document.getElementById('page-bar');
  if (!bar) return;
  render(bar, html`<div class="container">
    <a class="page-link" href="/">${icon('house')}Home</a>
    ${back && html`<a class="page-link" href="${back[1]}" data-back>${icon('arrow-left')}Back to ${back[0]}</a>`}
  </div>`);
}

const footer = html`<div class="container footer-grid">
    <div class="footer-brand">${brand('logo', 'logo-mark')}<p>Connecting blood donors with those in need.</p></div>
    <nav aria-label="Get help"><h2>Need blood</h2><ul><li><a href="/requests/new">Request blood</a></li><li><a href="/donors">Find donors</a></li><li><a href="/register/requester">Register to request</a></li></ul></nav>
    <nav aria-label="Give blood"><h2>Give blood</h2><ul><li><a href="/requests">Open requests</a></li><li><a href="/can-i-donate">Can I donate?</a></li><li><a href="/register/donor">Become a donor</a></li></ul></nav>
    <nav aria-label="BloodLink"><h2>BloodLink</h2><ul><li><a href="/community">Community</a></li><li><a href="/about">About</a></li></ul></nav>
  </div>
  <p class="container footer-note">BloodLink helps people find each other. The hospital always does the final blood matching and health checks.</p>`;

function tabBar(user) {
  const tabs = user.role === 'admin'
    ? [['/admin', 'gauge', 'Admin'], ['/requests', 'droplet', 'Requests'], ['/notifications', 'bell', 'Alerts'], ['/profile', 'user', 'Profile']]
    : [['/dashboard', 'gauge', 'Dashboard'], ['/requests', 'droplet', 'Requests'], ['/requests/new', 'plus', 'Request'], ['/notifications', 'bell', 'Alerts'], ['/profile', 'user', 'Profile']];
  return html`<nav class="tab-bar" aria-label="Quick links">${tabs.map(([href, name, label]) =>
    html`<a href="${href}" ${current(here === href)}>${icon(name)}${label}${name === 'bell' && badge(user.unread)}</a>`)}</nav>`;
}

const extras = html`<dialog id="dialog" class="dialog" aria-labelledby="dialog-title">
    <form method="dialog">
      <h2 id="dialog-title"></h2><p id="dialog-text"></p><output id="dialog-value" hidden></output>
      <div class="dialog-actions"><button class="button button-quiet" value="no">Go back</button><button class="button" value="yes" id="dialog-yes">Yes</button></div>
    </form>
  </dialog>
  <div id="toasts" class="toasts" role="status" aria-live="polite"></div>
  <datalist id="cities">${CITIES.map((c) => html`<option value="${c}"></option>`)}</datalist>`;

function setupMenu() {
  const button = document.querySelector('.menu-button');
  const menu = document.getElementById('site-menu');
  const setOpen = (open) => { button.setAttribute('aria-expanded', String(open)); menu.classList.toggle('is-open', open); };
  button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape' && menu.classList.contains('is-open')) { setOpen(false); button.focus(); }
  });
}

// Buttons that do something on the server: <button data-send="/api/...">
async function handleClick(event) {
  const back = event.target.closest('[data-back]');
  if (back && document.referrer && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    // "Back to requests" returns to the list exactly as it was, with the same filters.
    const from = new URL(document.referrer);
    if (from.origin === location.origin && from.search && from.pathname === back.pathname) {
      event.preventDefault();
      location.assign(from.href);
    }
    return;
  }
  const button = event.target.closest('[data-send], [data-copy]');
  if (!button) return;
  const { send, method = 'POST', body, title, confirm, yes, copy } = button.dataset;
  if (copy) {
    try { await navigator.clipboard.writeText(copy); toast('Message copied. Paste it anywhere.'); }
    catch { await ask({ title: 'Copy this message', text: copy, yes: 'Done', info: true }); }
    return;
  }
  if (confirm && !(await ask({ title, text: confirm, yes }))) return;
  button.disabled = true;
  try {
    const result = await api(send, { method, body: body ? JSON.parse(body) : {} });
    if (result.show) await ask({ title: result.title, text: result.message, value: result.show, yes: 'Done', info: true });
    else toastNext(result.message);
    if (result.redirect) location.assign(result.redirect); else location.reload();
  } catch (error) {
    button.disabled = false;
    toast(error.message, 'error');
  }
}

// Keeps the number on the bell up to date while the page is open.
function watchAlerts() {
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const { unread } = await api('/api/notifications/count');
      document.querySelectorAll('[data-unread]').forEach((el) => { el.textContent = unread; el.hidden = !unread; });
    } catch { /* try again next time */ }
  }, 30000);
}

// Chrome may have prepared this page before the click. If something changed since then, or it is over a minute old, get it again.
if (document.prerendering) {
  document.addEventListener('prerenderingchange', () => {
    let changed = 0;
    try { changed = Number(sessionStorage.getItem('changed')); } catch { /* storage blocked */ }
    if (changed > performance.timeOrigin || Date.now() - performance.timeOrigin > 60000) location.reload();
  });
}

function draw(user) {
  render(document.getElementById('site-header'), header(user));
  setBack(backLink(user));
  setupMenu();
  if (user) {
    document.body.classList.add('has-tabs');
    document.getElementById('site-footer').insertAdjacentHTML('afterend', tabBar(user).text);
    watchAlerts();
  }
}

render(document.getElementById('site-footer'), footer);
document.body.insertAdjacentHTML('beforeend', extras.text);
document.addEventListener('click', handleClick);
showWaitingToast();

// Every page starts here: draw the menu, run the page's own code, and show a clear message if something fails.
export async function start(run) {
  const main = document.getElementById('main');
  let user = null;
  let failure;
  const visitor = document.getElementById('visitor');
  try { ({ user } = visitor ? JSON.parse(visitor.textContent) : await api('/api/me')); } catch (error) { failure = error; }
  draw(user);
  try {
    if (failure) throw failure;
    await run?.(user);
  } catch (error) {
    if (!error.status) console.error(error);
    render(main, html`<div class="container page"><div class="empty">
      <img src="/images/mascot.webp" width="270" height="285" alt=""><h1>This page could not load</h1><p>${error.message}</p>
      <button class="button" type="button" id="retry">Try again</button></div></div>`);
    document.getElementById('retry').addEventListener('click', () => location.reload());
  }
  main.removeAttribute('aria-busy');
  document.body.dataset.ready = 'true';
  // The part a link points to, such as /profile#donor, may only exist now.
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
