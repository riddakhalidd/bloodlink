// "Can I donate?" questions. Nothing is sent to the server.
import { setupForm } from '../forms.js';
import { start } from '../layout.js';

const form = document.getElementById('checker');
const result = document.getElementById('checker-result');
// The answer that is fine, and what to say otherwise.
const RULES = {
  age: ['yes', 'Donors need to be between 18 and 65 years old.'],
  weight: ['yes', 'Donors need to weigh at least 50 kg.'],
  well: ['yes', 'Wait until you are fully well again.'],
  dentist: ['no', 'Wait 24 hours after minor dental work, or one month after major work.'],
  tattoo: ['no', 'Wait 6 months after a tattoo or piercing.'],
  pregnant: ['no', 'Ask your doctor when it is safe. Pregnancy and breastfeeding use up your iron.'],
  recent: ['no', 'Wait 12 weeks between donations if you are a man, or 16 weeks if not.']
};

setupForm(form, (answers) => {
  const reasons = Object.entries(RULES).filter(([name, [good]]) => answers[name] !== good).map(([, [, text]]) => text);
  result.querySelector('h2').textContent = reasons.length ? 'Not right now' : 'It looks like you can donate';
  result.querySelector('ul').replaceChildren(...(reasons.length ? reasons : ['Eat a meal and drink plenty of water before you go.', 'Take your CNIC with you.', 'Staff will do a quick health and iron check first.'])
    .map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  document.getElementById('checker-next').hidden = reasons.length > 0;
  form.hidden = true;
  result.hidden = false;
  result.focus();
});
document.getElementById('checker-again').addEventListener('click', () => {
  form.reset();
  result.hidden = true;
  form.hidden = false;
  form.querySelector('input').focus();
});

start((user) => {
  const next = document.getElementById('checker-next');
  if (user?.isDonor) { next.href = '/dashboard'; next.textContent = 'Go to my dashboard'; }
  else if (user) next.href = '/profile#donor';
});
