// A filter form and the list it controls. The filters live in the address, so refresh, Back and sharing all work.
import { api } from './api.js';
import { toast } from './messages.js';

export async function liveList({ url, show, keepEmpty = () => false, reloadOn = '' }) {
  const form = document.getElementById('filters');
  const results = document.getElementById('results');
  let latest = 0;
  let timer;

  const readAddress = () => {
    const params = new URLSearchParams(location.search);
    for (const input of form.elements) {
      if (!input.name) continue;
      if (input.type === 'checkbox') input.checked = params.get(input.name) === input.value;
      else input.value = params.get(input.name) ?? '';
    }
  };

  const load = async () => {
    const turn = ++latest;
    results.setAttribute('aria-busy', 'true');
    try {
      const data = await api(url + location.search);
      if (turn === latest) show(data, results, form); // ignore answers that arrive too late
    } finally {
      if (turn === latest) results.removeAttribute('aria-busy');
    }
  };
  const reload = () => load().catch((error) => toast(error.message, 'error'));

  const change = () => {
    const params = new URLSearchParams([...new FormData(form)].filter(([name, value]) => value || keepEmpty(name, form)));
    history.pushState(null, '', params.size ? `${location.pathname}?${params}` : location.pathname);
    reload();
  };
  form.addEventListener('submit', (event) => { event.preventDefault(); clearTimeout(timer); change(); });
  form.addEventListener('input', ({ target }) => {
    if (target.name === reloadOn) {
      return location.assign(target.value ? `${location.pathname}?${reloadOn}=${target.value}` : location.pathname);
    }
    clearTimeout(timer);
    timer = setTimeout(change, target.matches('select, [type=checkbox]') ? 0 : 450);
  });
  addEventListener('popstate', () => { readAddress(); reload(); });

  readAddress();
  await load();
}
