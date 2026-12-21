// The same form makes a new request and edits one.
import { api } from '../api.js';
import { fillForm } from '../forms.js';
import { start } from '../layout.js';

const form = document.querySelector('form[data-api]');
const id = location.pathname.match(/^\/requests\/(\d+)\/edit$/)?.[1];

start(async (user) => {
  if (!id) {
    const group = new URLSearchParams(location.search).get('group');
    return fillForm(form, { hospital_name: user.role === 'hospital' ? user.name : '', city: user.city, contact_phone: user.phone, blood_group: group });
  }
  const { request } = await api(`/api/requests/${id}`);
  form.dataset.api = `/api/requests/${id}`;
  form.dataset.method = 'PUT';
  fillForm(form, request);
  document.title = 'Edit request | BloodLink';
  document.getElementById('form-title').textContent = 'Edit request';
  document.getElementById('form-intro').textContent = 'Donors who already offered will be told about your changes.';
  document.getElementById('save').textContent = 'Save changes';
  document.getElementById('cancel').href = `/requests/${id}`;
});
