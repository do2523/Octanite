const MAX = 2000;

/** Validates a pasted web link. Returns { url } or { error }. */
export function checkLink(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { error: 'Paste a link to make a QR code.' };
  if (/\s/.test(raw)) return { error: 'Links can’t contain spaces. Check that you copied the whole address and nothing else.' };
  if (raw.length > MAX) return { error: `That link is longer than ${MAX} characters, too long for a QR code that scans reliably.` };

  const hasScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw);
  let url;
  try {
    url = new URL(hasScheme ? raw : `https://${raw}`);
  } catch {
    return { error: 'That doesn’t look like a web address. Try something like https://example.com.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'Only web links starting with http:// or https:// work here.' };
  }
  if (hasScheme && !/^https?:\/\//i.test(raw)) {
    return { error: 'A web link needs two slashes after the colon, like https://example.com.' };
  }
  const host = url.hostname;
  const looksReal = host === 'localhost' || host.startsWith('[')
    || /^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+|\d{1,3})\.?$/i.test(host);
  if (!looksReal || url.username || url.password) {
    return { error: 'That address is missing a real domain. Try something like https://example.com.' };
  }
  return { url: url.href, addedScheme: !hasScheme };
}
