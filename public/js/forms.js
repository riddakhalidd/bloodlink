// Makes every <form data-api="..."> check itself, show errors beside fields and save.
import { api } from './api.js';
import { ask, toastNext } from './messages.js';

const iso = (date) => new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const shift = ({ years = 0, days = 0 }) => { const d = new Date(); d.setFullYear(d.getFullYear() + years); d.setDate(d.getDate() + days); return iso(d); };

// Format while typing, and check when done.
const MASKS = {
  cnic: {
    format(v) { const d = v.replace(/\D/g, '').slice(0, 13); return [d.slice(0, 5), d.slice(5, 12), d.slice(12)].filter(Boolean).join('-'); },
    test: /^\d{5}-\d{7}-\d$/, message: 'Enter all 13 digits of the CNIC'
  },
  mobile: { format: (v) => v.replace(/\D/g, '').slice(0, 11), test: /^03\d{9}$/, message: 'Enter an 11-digit mobile number starting with 03' },
  phone: { format: (v) => v.replace(/[^\d-]/g, '').slice(0, 13), test: /^0\d{1,4}-?\d{5,9}$/, message: 'Enter a phone number with its code, e.g. 042-35905000' }
};

function problem(input) {
  const { validity: v, dataset, type } = input;
  if (v.badInput) return type === 'date' ? 'Enter a full date' : 'Enter a number';
  if (v.valueMissing) return type === 'radio' ? 'Please choose one' : 'Please fill this in';
  if (v.tooShort) return `Use at least ${input.minLength} characters`;
  if (v.rangeUnderflow || v.rangeOverflow || v.stepMismatch) {
    if (type === 'number') return `Enter a whole number from ${input.min} to ${input.max}`;
    if (dataset.minAge) return 'Donors must be 18 to 65 years old';
    if (dataset.past) return 'This date must be in the past';
    return `Choose a date in the next ${dataset.nextDays} days`;
  }
  const mask = MASKS[dataset.mask];
  return mask && input.value && !mask.test.test(input.value) ? mask.message : '';
}

function mark(form, name, message) {
  const slot = form.querySelector(`[id="${name}-error"]`);
  if (slot) slot.textContent = message;
  for (const input of form.querySelectorAll(`[name="${name}"]`)) {
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
}

// Returns the values, or null after showing what is wrong.
export function readForm(form) {
  const inputs = [...form.elements].filter((el) => el.name && !el.disabled && el.type !== 'submit');
  let first;
  for (const input of inputs) {
    if (input.type === 'hidden' || input.hidden) continue;
    const message = problem(input);
    mark(form, input.name, message);
    if (message) first ??= input;
  }
  if (first) { first.focus(); return null; }
  return Object.fromEntries(inputs.filter((el) => el.type !== 'radio' || el.checked).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]));
}

// Puts saved values into a form.
export function fillForm(form, values) {
  for (const input of form.elements) {
    if (!input.name || !(input.name in values)) continue;
    if (input.type === 'radio') input.checked = input.value === values[input.name];
    else if (input.type === 'checkbox') input.checked = Boolean(values[input.name]);
    else input.value = values[input.name] ?? '';
  }
}

export function setupForm(form, onValues) {
  for (const input of form.querySelectorAll('input')) {
    const { minAge, maxAge, past, nextDays } = input.dataset;
    if (minAge) { input.max = shift({ years: -minAge }); input.min = shift({ years: -maxAge - 1, days: 1 }); }
    if (past) input.max = shift({});
    if (nextDays) { input.min = shift({}); input.max = shift({ days: Number(nextDays) }); }
  }
  form.addEventListener('input', ({ target }) => {
    const mask = MASKS[target.dataset?.mask];
    // Only reformat while typing at the end, so editing in the middle does not jump.
    if (mask && target.selectionStart === target.value.length) target.value = mask.format(target.value);
    if (target.hasAttribute?.('aria-invalid')) mark(form, target.name, problem(target));
  });
  form.addEventListener('focusout', ({ target }) => {
    if (target.name && target.value && target.type !== 'radio' && !target.hidden) mark(form, target.name, problem(target));
  });
  form.addEventListener('click', ({ target }) => {
    if (!target.matches('.show-password')) return;
    const input = target.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    target.textContent = show ? 'Hide' : 'Show';
    target.setAttribute('aria-pressed', String(show));
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = readForm(form);
    if (values) onValues(values);
  });
}

function connect(form) {
  const errorBox = form.querySelector('.form-error');
  const button = form.querySelector('[type="submit"]');
  setupForm(form, async (body) => {
    errorBox.textContent = '';
    const { api: url, method = 'POST', title, confirm, yes } = form.dataset;
    if (confirm && !(await ask({ title, text: confirm, yes }))) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Please wait…';
    try {
      const { message, redirect } = await api(url, { method, body });
      toastNext(message);
      if (redirect) location.assign(redirect); else location.reload();
    } catch (error) {
      button.disabled = false;
      button.textContent = label;
      errorBox.textContent = error.message;
      const names = Object.keys(error.fields ?? {});
      names.forEach((name) => mark(form, name, error.fields[name]));
      if (names.length) form.querySelector(`[name="${names[0]}"]`)?.focus();
    }
  });
}
document.querySelectorAll('form[data-api]').forEach(connect);
