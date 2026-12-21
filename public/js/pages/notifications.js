import { api } from '../api.js';
import { html, render } from '../html.js';
import { ago } from '../format.js';
import { empty } from '../components.js';
import { start } from '../layout.js';

start(async (user) => {
  const { items } = await api('/api/notifications');
  render(document.getElementById('alerts'), items.length
    ? html`<ul class="alerts">${items.map((n) => html`<li class="${!n.is_read && 'is-new'}"><a href="${n.link}">${!n.is_read && html`<span class="visually-hidden">New: </span>`}${n.message}</a><span class="muted">${ago(n.created_at)}</span></li>`)}</ul>`
    : empty({ heading: 'Nothing new', text: 'You will see offers, invitations and matching requests here.', href: user.role === 'admin' ? '/admin' : '/dashboard', action: 'Go to dashboard' }));
  // They have been seen now, so the bell can stop counting them.
  if (items.some((n) => !n.is_read)) {
    await api('/api/notifications/read', { method: 'POST', body: { last: items[0].id } });
    document.querySelectorAll('[data-unread]').forEach((el) => { el.hidden = true; });
  }
});
