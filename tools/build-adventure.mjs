// Builds the compendium's source and the venue pictures from the vendored tavern modules:
//   node tools/build-adventure.mjs          → packs/_source/taverns/<tavern>-<lang>.json, assets/<dir>/venue-<lang>.svg
//   node tools/build-adventure.mjs --check  → fails if the committed files differ from a fresh build
// Then tools/pack.mjs compiles packs/_source/taverns into the LevelDB pack Foundry reads (packs/taverns).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAVERNS, MODULE_ID } from '../scripts/const.mjs';
import { loadTavern } from '../scripts/loader.mjs';
import { adventureOf, venueSvg } from '../scripts/adventure.mjs';
import { createTavern } from '../vendor/openizakaya/hosts/gm/runner.js';
import { venueScene } from '../vendor/openizakaya/hosts/gm/scene.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

/** The tavern data from the vendored folder. */
export async function loadLocal(t) {
  const base = join(ROOT, 'vendor/openizakaya/modules', t.dir);
  return loadTavern(t, { read: async (p) => JSON.parse(readFileSync(join(base, p), 'utf8')), readText: async (p) => (existsSync(join(base, p)) ? readFileSync(join(base, p), 'utf8') : '') });
}

/** Every file the build makes: [{ path, text }]. */
export async function buildAll() {
  const out = [];
  for (const t of TAVERNS) {
    const data = await loadLocal(t);
    for (const lang of data.content.M.languages) {
      const desc = venueScene({ content: data.content, gm: data.gm, plan: data.plan, lang });
      const board = createTavern(data.content, data.gm, { seed: 'build', party: [{ id: 'pc', name: 'PC' }], lang }).board();
      const svgPath = `assets/${t.dir}/venue-${lang}.svg`;
      out.push({ path: svgPath, text: venueSvg(desc, { lang }) });
      const adv = adventureOf({ tavern: t.id, content: data.content, gm: data.gm, desc, board, creditsLine: t.credits?.[lang] || t.credits?.en || '', lang, background: `modules/${MODULE_ID}/${svgPath}` });
      out.push({ path: `packs/_source/taverns/${t.id}-${lang}.json`, text: `${JSON.stringify(adv, null, 1)}\n` });
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = await buildAll();
  let stale = 0;
  for (const f of files) {
    const p = join(ROOT, f.path);
    const old = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (old === f.text) continue;
    if (check) { console.error(`stale: ${f.path} (run node tools/build-adventure.mjs)`); stale++; continue; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, f.text);
    console.log(`wrote ${f.path}`);
  }
  if (stale) process.exit(1);
  if (!check) console.log(`${files.length} files up to date`);
}
