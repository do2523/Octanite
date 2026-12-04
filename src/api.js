export const SIGNED_OUT = 'ocanite:signed-out';

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { 'x-ocanite': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Couldn’t reach Ocanite. Check your connection and try again.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (data.code === 'signed_out') window.dispatchEvent(new Event(SIGNED_OUT));
    const error = new Error(data.error || 'Something went wrong. Try again.');
    error.code = data.code;
    error.status = response.status;
    throw error;
  }
  return data;
}
