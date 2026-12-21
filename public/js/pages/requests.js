import { early } from '../api.js';
import { html, render } from '../html.js';
import { plural } from '../format.js';
import { empty, pager, requestList } from '../components.js';
import { liveList } from '../live-list.js';
import { start } from '../layout.js';

early(`/api/requests${location.search}`);

start((user) => {
  document.getElementById('match-only').hidden = !user?.isDonor;
  return liveList({
    url: '/api/requests',
    show: (data, results) => render(results, html`
      <h2 class="visually-hidden">Open requests</h2>
      <p class="count">${plural(data.pager.total, 'open request')}</p>
      ${data.requests.length ? html`${requestList(data.requests)}${pager(data.pager)}` : empty({
        heading: 'No open requests here', text: 'Try another blood group or city, or clear the filters to see everything.', href: '/requests', action: 'Clear filters'
      })}`)
  });
});
