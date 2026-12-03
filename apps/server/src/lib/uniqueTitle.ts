/** Appends " 2", " 3", ... to `baseTitle` until it's not already in
 * `existingTitles` — same "file, file 2, file 3" convention most apps use
 * to keep names unique within their own list. Exact-match only (the caller
 * is expected to have already trimmed both `baseTitle` and whatever it
 * collected `existingTitles` from) — this doesn't fuzzy-match casing or
 * whitespace. */
export function makeUniqueTitle(baseTitle: string, existingTitles: Iterable<string>): string {
  const taken = new Set(existingTitles);
  if (!taken.has(baseTitle)) return baseTitle;
  let n = 2;
  while (taken.has(`${baseTitle} ${n}`)) n++;
  return `${baseTitle} ${n}`;
}
