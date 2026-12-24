// The bundled Adventure (The Crooked Milestone, EN and IT): ids, references, ownership, the venue's
// seats, the credits word for word, the source fresh from the vendored module, and the pack compiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildAll } from '../tools/build-adventure.mjs';
import { ROOT, LEVELS } from './fake-foundry.mjs';
import { adventureSource, gmSecrets, MODULE_ID } from './helpers.mjs';
import { stableId } from '../scripts/adventure.mjs';
import { castActorData, npcType } from '../scripts/cast.mjs';

const ID = /^[A-Za-z0-9]{16}$/;
const gm = JSON.parse(readFileSync(join(ROOT, 'vendor/openizakaya/modules/milestone/data/gm.json'), 'utf8'));

test('the committed source and pictures are what the vendored module builds', async () => {
  for (const f of await buildAll()) {
    assert.ok(existsSync(join(ROOT, f.path)), `${f.path} is committed`);
    assert.equal(readFileSync(join(ROOT, f.path), 'utf8'), f.text, `${f.path} is stale: run node tools/build-adventure.mjs`);
  }
});

for (const lang of ['en', 'it']) {
  test(`the adventure (${lang}): ids, references, ownership`, () => {
    const A = adventureSource(lang);
    assert.match(A._id, ID);
    assert.equal(A._key, `!adventures!${A._id}`);
    const ids = new Set();
    const see = (d, where) => { assert.match(d._id, ID, `${where}: a 16-character id`); assert.ok(!ids.has(d._id), `${where}: unique id ${d._id}`); ids.add(d._id); };
    see(A, 'adventure');
    for (const f of A.folders) see(f, `folder ${f.name}`);
    const folderIds = new Set(A.folders.map((f) => f._id));
    const journalIds = new Set(A.journal.map((j) => j._id));
    for (const j of A.journal) {
      see(j, `journal ${j.name}`);
      assert.ok(folderIds.has(j.folder), `${j.name}: its folder is in the adventure`);
      assert.equal(A.folders.find((f) => f._id === j.folder).type, 'JournalEntry');
      for (const p of j.pages) { see(p, `page ${p.name}`); assert.equal(p.type, 'text'); assert.ok(p.text.content.length > 20, `${j.name} / ${p.name} has text`); }
    }
    assert.equal(A.scenes.length, 1);
    const S = A.scenes[0];
    see(S, 'scene');
    assert.ok(folderIds.has(S.folder));
    assert.ok(journalIds.has(S.journal), 'the scene’s journal is the credits, in the adventure');
    for (const k of ['walls', 'lights', 'regions']) for (const d of S[k]) see(d, `${k}`);
    assert.ok(existsSync(join(ROOT, S.background.src.replace(`modules/${MODULE_ID}/`, ''))), 'the background is shipped');
    assert.equal(S.width, 1800); assert.equal(S.height, 1200); assert.equal(S.grid.size, 100); assert.equal(S.padding, 0);
    assert.ok(S.walls.some((x) => x.door === 1), 'doors');
    assert.ok(S.walls.some((x) => x.sight === 0 && x.move === 20), 'windows');
    assert.ok(S.lights.length >= 5);
    const seats = S.regions.map((r) => r.flags[MODULE_ID].seat).sort((a, b) => a - b);
    assert.deepEqual(seats, Array.from({ length: 20 }, (_, i) => i + 1), 'a Region for every seat');
    for (const r of S.regions) { assert.equal(r.shapes[0].type, 'circle'); assert.equal(r.visibility, 0); assert.ok(r.shapes[0].x > 0 && r.shapes[0].x < S.width && r.shapes[0].y > 0 && r.shapes[0].y < S.height); }
    assert.deepEqual(S.flags[MODULE_ID].spots.map((s) => s.seat), seats);
    // who may read what
    const kinds = Object.fromEntries(A.journal.map((j) => [j.flags[MODULE_ID].kind + (j.flags[MODULE_ID].n || ''), j]));
    assert.equal(kinds.credits.ownership.default, LEVELS.OBSERVER);
    assert.equal(kinds.players.ownership.default, LEVELS.OBSERVER);
    for (const k of ['gm-overview', 'gm-evening1', 'gm-evening2', 'gm-evening3', 'gm-evening4']) assert.equal(kinds[k]?.ownership.default, LEVELS.NONE, `${k}: GM only`);
    // nothing GM-only in what players may open
    const pub = JSON.stringify([kinds.credits, kinds.players, S.name, S.regions.map((r) => r.name)]);
    for (const s of gmSecrets(gm)) assert.ok(!pub.includes(s), `GM text in a public journal: ${s.slice(0, 60)}`);
    // and the GM's journals have it
    assert.ok(JSON.stringify(kinds['gm-overview']).includes(gm.undercurrent[lang].slice(0, 40).replace(/"/g, '\\"')));
    // the cast: system-neutral, in the flags
    const cast = A.flags[MODULE_ID].cast;
    assert.deepEqual(cast.map((c) => c.who).sort(), ['ama', 'brannoc', 'oduya', 'pell', 'sefa', 'wenna']);
    for (const c of cast) see(c, `cast ${c.who}`);
    assert.deepEqual(A.actors, [], 'no actor of a fixed system type in the pack');
  });
}

test('the credits: the module’s, and the SRD 5.2.1 attribution word for word from its CREDITS.md', () => {
  const credits = readFileSync(join(ROOT, 'vendor/openizakaya/modules/milestone/CREDITS.md'), 'utf8').replace(/\s*\n\s*/g, ' ');
  const attribution = gm.rules['srd-5.2.1'].attribution;
  assert.ok(credits.includes(attribution), 'the GM layer’s attribution is the CREDITS.md text');
  for (const lang of ['en', 'it']) {
    const A = adventureSource(lang);
    const c = A.journal.find((j) => j.flags[MODULE_ID].kind === 'credits').pages[0].text.content;
    assert.ok(c.includes(attribution.replace(/&/g, '&amp;')), `${lang}: SRD attribution verbatim`);
    assert.match(c, lang === 'en' ? /The Crooked Milestone, by Marco Montanari/ : /di Marco Montanari/);
    assert.match(c, /CC BY 4\.0/);
    assert.match(c, /GPL-3\.0-or-later/);
  }
});

test('stable ids, and the cast as actors of any system', () => {
  assert.equal(stableId('a'), stableId('a'));
  assert.notEqual(stableId('a'), stableId('b'));
  assert.match(stableId('crooked-milestone:en:scene-venue'), ID);
  assert.equal(npcType(['base', 'character', 'npc']), 'npc');
  assert.equal(npcType(['base', 'pc', 'creature']), 'creature');
  assert.equal(npcType(['base', 'hero']), 'hero');
  const c = adventureSource('en').flags[MODULE_ID].cast.find((x) => x.who === 'oduya');
  const d = castActorData(c, { type: 'npc', tavern: 'crooked-milestone', systemId: 'dnd5e' });
  assert.equal(d.flags[MODULE_ID].who, 'oduya');
  assert.equal(d.ownership.default, LEVELS.NONE);
  assert.equal(d.prototypeToken.displayName, 40, 'players do not see a regular’s name on the token');
  assert.match(d.system.details.biography.value, /caravan guard/);
  assert.equal(castActorData(c, { type: 'character', tavern: 'x', systemId: 'pf2e' }).system, undefined, 'no system data guessed for other systems');
});

test('the pack compiles with Foundry’s CLI and holds both adventures', async (t) => {
  let cli;
  try { cli = await import('@foundryvtt/foundryvtt-cli'); } catch { t.skip('npm ci first (the CLI is a dev dependency)'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'oiz-pack-'));
  try {
    await cli.compilePack(join(ROOT, 'packs/_source/taverns'), join(dir, 'taverns'));
    const out = join(dir, 'out');
    await cli.extractPack(join(dir, 'taverns'), out);
    const { readdirSync } = await import('node:fs');
    const files = readdirSync(out).filter((f) => f.endsWith('.json'));
    assert.equal(files.length, 2);
    const names = files.map((f) => JSON.parse(readFileSync(join(out, f), 'utf8')).name).sort();
    assert.deepEqual(names, ['Il Miliario Storto', 'The Crooked Milestone']);
    const back = JSON.parse(readFileSync(join(out, files.find((f) => f.includes('Crooked') || f.includes('crooked')) || files[0]), 'utf8'));
    assert.equal(back.scenes[0].regions.length, 20, 'the scene’s regions survive the round trip');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
