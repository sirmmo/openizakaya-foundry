// The module's words in a given language, whatever the GM's own Foundry language is: what players
// read (their cards, their notebook, their requests) follows the tavern's language (EN or IT).

const cache = new Map();

/** "{name}" placeholders filled from data. */
export const fmt = (s, d = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (d[k] !== undefined ? String(d[k]) : m));

/** A nested language file as flat dotted keys. */
export function flatten(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out); else out[key] = v;
  }
  return out;
}

/** The flat words of a language (fetched from languages/<lang>.json once). */
export async function wordsFor(lang, read = null) {
  if (cache.has(lang)) return cache.get(lang);
  let raw = {};
  try {
    if (read) raw = await read(lang);
    else {
      const res = await fetch(new URL(`../languages/${lang}.json`, import.meta.url));
      raw = res.ok ? await res.json() : {};
    }
  } catch { raw = {}; }
  const words = flatten(raw);
  cache.set(lang, words);
  return words;
}
