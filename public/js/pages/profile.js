import { api } from '../api.js';
import { fillForm } from '../forms.js';
import { start } from '../layout.js';

const $ = (id) => document.getElementById(id);

start(async (user) => {
  $('change-password').querySelector('[name="username"]').value = user.phone;
  if (user.must_change_password) {
    $('temporary').hidden = false;
    $('change-password').querySelector('details').open = true;
    $('change-password').querySelector('label[for="current"]').textContent = 'Temporary password';
    return;
  }

  const hospital = user.role === 'hospital';
  const details = $('details').querySelector('form');
  if (hospital) {
    details.querySelector('label[for="name"]').textContent = 'Hospital name';
    details.elements.phone.dataset.mask = 'phone';
    $('address-field').hidden = false;
    if (user.verified) $('extra').textContent = 'If you change the name, an admin must verify you again.';
  } else {
    $('address-field').remove();
    if (user.cnic) $('extra').textContent = `CNIC: ${user.cnic}`;
  }
  fillForm(details, user);
  $('details').hidden = false;
  $('delete').hidden = user.role === 'admin';

  if (user.role === 'person') {
    $('donor').hidden = false;
    if (user.isDonor) {
      const { readiness } = await api('/api/profile');
      fillForm($('donor').querySelector('form'), user);
      $('donor-title').textContent = 'Your donor details';
      $('donor-intro').textContent = `${readiness.title}.`;
      $('donor-save').textContent = 'Save donor details';
    }
  }
});
