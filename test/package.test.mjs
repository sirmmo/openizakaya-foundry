// The package: the manifest, the languages (EN and IT, the same keys, every key used is there), no
// ad-like class names (the user's ad blocker hides them), no Wizards of the Coast product identity,
// light and dark colours, the vendored engine unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT } from './fake-foundry.mjs';
import { flatten } from '../scripts/words.mjs';

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const files = (dir, ext) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`);

test('the manifest', () => {
  const M = JSON.parse(read('module.json'));
  assert.equal(M.id, 'openizakaya');
  assert.equal(M.title, 'OpenIzakaya: Tavern Evenings');
  assert.deepEqual(M.compatibility, { minimum: '13', verified: '13' });
  assert.equal(M.socket, true);
  for (const f of [...M.esmodules, ...M.styles, ...M.languages.map((l) => l.path), M.license, M.readme, M.changelog]) assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
  assert.equal(M.packs[0].type, 'Adventure');
  assert.equal(M.packs[0].ownership.PLAYER, 'NONE', 'players cannot browse the GM journals in the compendium');
  assert.equal(JSON.parse(read('package.json')).license, 'GPL-3.0-or-later');
  assert.match(read('LICENSE'), /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
});

test('no Wizards of the Coast product identity in the title, the description or the windows', () => {
  const M = JSON.parse(read('module.json'));
  const shown = [M.title, M.description, read('languages/en.json'), read('languages/it.json'), read('README.md'), ...files('templates', '.hbs').map(read)].join('\n');
  assert.ok(!/D&D|D&amp;D|Dungeons\s*&\s*Dragons|Forgotten Realms|Beholder|Mind Flayer/i.test(shown));
  assert.match(M.description, /Works with any system; optional hints for 5e-compatible games via the SRD 5\.2\.1/);
});

test('the languages: EN and IT have the same keys, and every key the code uses', () => {
  const en = flatten(JSON.parse(read('languages/en.json')));
  const it = flatten(JSON.parse(read('languages/it.json')));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
  const code = [...files('scripts', '.mjs'), ...files('templates', '.hbs')].map(read).join('\n');
  for (const k of new Set(code.match(/OIZ\.[A-Za-z]+(?:\.[A-Za-z0-9]+)+|OIZ\.GMJournal/g))) assert.ok(k in en, `${k} is in languages/en.json`);
  for (const why of ['seatTaken', 'outOfEarshot', 'notNear', 'noAttention', 'nothingToHear', 'noSuchItem', 'alreadyHeard', 'cannotAsk']) assert.ok(`OIZ.Why.${why}` in en);
  for (const v of Object.values(en)) assert.ok(!/\{[a-z]+\}/i.test(v) || /\{\w+\}/.test(v));
});

test('no ad-like class names or ids', () => {
  const src = [...files('templates', '.hbs'), ...files('styles', '.css'), ...files('scripts', '.mjs')].map(read).join('\n');
  const names = new Set();
  for (const m of src.matchAll(/class(?:es)?[=:]\s*["'`[]([^"'`\]]+)/g)) for (const n of m[1].split(/[\s,'"]+/)) if (n) names.add(n);
  for (const m of src.matchAll(/\bid[=:]\s*["']([^"']+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/\.(oiz-[a-z0-9-]+)/g)) names.add(m[1]);
  const bad = [...names].filter((n) => /^ad[-_]|[-_]ad$|[-_]ad[-_]|^ads?$|[-_]ads?$|advert|banner|sponsor/i.test(n));
  assert.deepEqual(bad, []);
  assert.ok(names.has('oiz-card') && names.has('openizakaya-gm'));
});

test('light and dark: every colour token has a dark value', () => {
  const css = read('styles/openizakaya.css');
  const block = (sel) => css.slice(css.indexOf(sel)).split('}')[0];
  const light = new Set([...block('.oiz, .oiz-card {').matchAll(/(--oiz-[a-z-]+):/g)].map((m) => m[1]));
  const dark = new Set([...block('.theme-dark .oiz').matchAll(/(--oiz-[a-z-]+):/g)].map((m) => m[1]));
  assert.ok(light.size >= 8);
  assert.deepEqual([...light].sort(), [...dark].sort());
});

test('the vendored engine is OpenIzakaya’s, unchanged (when a checkout is around)', (t) => {
  const OI = process.env.OPENIZAKAYA || '/srv/games/openizakaya';
  if (!existsSync(join(OI, 'hosts/gm/runner.js'))) { t.skip('no OpenIzakaya checkout'); return; }
  const h = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  for (const f of ['engine/content.js', 'engine/i18n.js', 'engine/rules.js', 'engine/season.js', 'engine/story.js', 'hosts/layer.js', 'hosts/gm/runner.js', 'hosts/gm/scene.js', 'hosts/gm/ofm-scene.js', 'modules/milestone/data/gm.json']) {
    const ours = f.startsWith('modules/') ? join(ROOT, 'vendor/openizakaya', f) : join(ROOT, 'vendor/openizakaya', f);
    assert.equal(h(ours), h(join(OI, f)), `${f} is as in OpenIzakaya`);
  }
});
