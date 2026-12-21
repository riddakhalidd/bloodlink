// Builds HTML safely.  html`<p>${name}</p>`  turns < and > in a name into plain text,
// so nobody can put a script in their name and have it run.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

class SafeHtml {
  constructor(text) { this.text = text; }
}
const toText = (value) => {
  if (Array.isArray(value)) return value.map(toText).join('');
  if (value instanceof SafeHtml) return value.text;
  return value === false ? '' : escape(value);
};

export const html = (parts, ...values) =>
  new SafeHtml(parts.reduce((out, part, i) => out + toText(values[i - 1]) + part));

// Shows the result of html`...` inside an element.
export const render = (element, content) => { element.innerHTML = toText(content); };
