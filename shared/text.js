const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };

/** Google event descriptions may contain HTML. Reduce them to readable plain text. */
export function plainText(input) {
  let s = String(input ?? '');
  if (/<\/?[a-z][^>]*>/i.test(s)) {
    s = s
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<br\s*\/?>|<\/(?:p|div|ul|ol|h[1-6]|tr)>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '');
  }
  return s
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code) => {
      if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    })
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
