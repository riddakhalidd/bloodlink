// Turns raw data into text people can read.
const toDate = (day) => new Date(`${String(day).slice(0, 10)}T00:00:00`);

export const date = (day) => toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;
export const phone = (p) => (/^03\d{9}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4)}` : p);

export function daysFromToday(day) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((toDate(day) - today) / 86400000);
}

export function neededText(day) {
  const days = daysFromToday(day);
  if (days < 0) return `Was needed by ${date(day)}`;
  if (days === 0) return 'Needed today';
  if (days === 1) return 'Needed tomorrow';
  return days <= 14 ? `Needed in ${days} days` : `Needed by ${date(day)}`;
}

export function ago(time) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(time.replace(' ', 'T'))) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return date(time);
}
