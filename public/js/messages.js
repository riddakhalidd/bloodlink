// Small messages in the corner, and the one dialog every page shares.
export function toast(message, type = 'success') {
  const box = document.createElement('p');
  box.className = `toast toast-${type}`;
  box.textContent = message;
  document.getElementById('toasts').append(box);
  setTimeout(() => box.remove(), type === 'error' ? 9000 : 6000);
}

// Shows the message after the next page has loaded.
export function toastNext(message) {
  try { sessionStorage.setItem('toast', message); } catch { /* storage blocked */ }
}
export function showWaitingToast() {
  try {
    const message = sessionStorage.getItem('toast');
    sessionStorage.removeItem('toast');
    if (message) toast(message);
  } catch { /* storage blocked */ }
}

// Asks a question. The answer is true when the person says yes.
export function ask({ title, text, yes = 'Yes', value = '', info = false }) {
  const dialog = document.getElementById('dialog');
  const output = document.getElementById('dialog-value');
  document.getElementById('dialog-title').textContent = title;
  document.getElementById('dialog-text').textContent = text;
  document.getElementById('dialog-yes').textContent = yes;
  dialog.querySelector('[value="no"]').hidden = info;
  output.hidden = !value;
  output.textContent = value;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}
