import { start } from '../layout.js';
import '../forms.js';

// After logging in, go back to the page the person wanted.
const next = new URLSearchParams(location.search).get('next');
if (next) {
  document.querySelector('[name="next"]').value = next;
  const reason = document.getElementById('login-reason');
  reason.hidden = false;
  reason.textContent = next.startsWith('/requests/new') ? 'Please log in to request blood.'
    : /^\/requests\/\d+$/.test(next) ? 'Please log in to see the contact number.' : 'Please log in to open that page.';
}
start();
