export const BATCH_LIMIT = 10;

/** Takes as many files as there is room for and says how many were left out. */
export function takeBatch(existingCount, incoming, limit = BATCH_LIMIT) {
  const room = Math.max(0, limit - existingCount);
  return { accepted: incoming.slice(0, room), rejected: incoming.slice(room) };
}

export function uniqueName(name, used) {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let i = 2; used.has(candidate.toLowerCase()); i += 1) candidate = `${stem} (${i})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

export const stem = (name) => name.replace(/\.[^.]+$/, '') || 'image';
