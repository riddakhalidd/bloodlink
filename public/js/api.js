// Talks to the server and shows messages.
// Answers that were asked for early, before the page needed them.
const waiting = new Map();
export function early(url) {
  const answer = api(url);
  answer.catch(() => {}); // the page shows the error later, when it uses the answer
  waiting.set(url, answer);
}

export async function api(url, { method = 'GET', body } = {}) {
  if (method === 'GET' && waiting.has(url)) {
    const answer = waiting.get(url);
    waiting.delete(url);
    return answer;
  }
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body)
    });
  } catch {
    throw new Error('Cannot reach BloodLink. Check your internet and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: response.status, fields: data.fields });
  if (method !== 'GET') {
    try { sessionStorage.setItem('changed', Date.now()); } catch { /* storage blocked */ }
  }
  return data;
}

