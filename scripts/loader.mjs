// Reads a tavern module (module.json, data/…, its GM layer, its venue plan and its credits) for the
// GM runner. Only a GM's client calls this: it is the one place where data/gm.json is fetched, and
// a player's client never imports this file (scripts/main.mjs imports host.mjs, which imports it,
// only on a GM's client).
import { loadModule, makeContent } from '../vendor/openizakaya/engine/content.js';
import { TAVERNS } from './const.mjs';

const VENDOR = new URL('../vendor/openizakaya/modules/', import.meta.url);
/** A tavern the GM can open (bundled, or added with api.registerTavern). */
export function tavernById(id) {
  return TAVERNS.find((t) => t.id === id) || null;
}

/** The URL of a tavern module's folder. */
export function baseOf(t) {
  if (t.base) return t.base.endsWith('/') ? t.base : `${t.base}/`;
  return new URL(`${t.dir}/`, VENDOR).href;
}

/** A JSON reader over fetch for a module folder. */
export function fetchReader(base) {
  return async (path) => {
    const res = await fetch(new URL(path, base));
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  };
}

async function fetchText(base, path) {
  try {
    const res = await fetch(new URL(path, base));
    return res.ok ? await res.text() : '';
  } catch { return ''; }
}

/**
 * { content, gm, plan, credits } for a tavern. `read(path)` reads a module file as JSON and
 * `readText(path)` as text (both default to fetch from the module's folder).
 */
export async function loadTavern(t, { read = null, readText = null } = {}) {
  const base = baseOf(t);
  const R = read || fetchReader(base);
  const RT = readText || ((p) => fetchText(base, p));
  const raw = await loadModule(R);
  const content = makeContent(raw);
  content.ui = raw.ui || {};
  const opt = async (p) => { try { return await R(p); } catch { return null; } };
  const gm = (await opt(content.M.files.gm || 'data/gm.json')) || {};
  const plan = await opt(content.M.files.scene || 'data/scene.json');
  const credits = await RT('CREDITS.md');
  return { tavern: t, content, gm, plan, credits };
}
