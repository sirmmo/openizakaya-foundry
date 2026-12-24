// GM-only content never reaches a player's client: four evenings played through the GM's window
// with the SRD hints on, the players' requests and a roll asked; then everything a player's client
// may read (the chat it is shown, the documents it observes with their flags, every world
// setting, its own window) is checked against every GM-only string of the module's GM layer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, playEvening, gmSecrets, LEVELS, MODULE_ID } from './helpers.mjs';
import { notebooksOf, playerContext } from '../scripts/player.mjs';

test('four evenings: no GM-only text, no seed, no truth and no DC in anything a player can read', async () => {
  const S = await setup({ seed: 'wendle-1', system: 'srd-5.2.1' });
  const { w, host, p1, p2, p3, ada } = S;
  for (let n = 0; n < 4; n++) {
    await playEvening(host);
    // a player's request between evenings, and a hook decided with a GM note
    if (n === 0) await host.request({ user: p1.id, pc: host.pcOfActor(ada.id), cmd: { c: 'settle' } });
  }
  await host.dispatch({ c: 'decide', hook: 'guide', choice: 'taken', note: 'They leave at dawn with Oduya; the riders wait at the ford.' });
  assert.equal(host.T.evenings.length, 4);
  const gmText = host.journal.pages.contents.map((p) => p.text.content).join('\n');
  assert.match(gmText, /Optional check \(SRD 5\.2\.1\): DC \d+ /, 'the GM got the rules hints');
  assert.match(gmText, /: (true|half|false) — /, 'and the truths');
  assert.ok(host.state.checks.length > 0, 'checks kept for the GM’s window');
  // a roll asked of a player: the skill only
  const c = host.state.checks.findIndex((x) => x.roll);
  await host.askRoll(c, host.state.checks[c].pcs[0]);

  const secrets = gmSecrets(host.data.gm);
  assert.ok(secrets.length > 80, `${secrets.length} GM-only strings checked`);
  for (const user of [p1, p2, p3]) {
    const R = w.readableBy(user);
    const ctx = playerContext(notebooksOf(w.game.journal, { gmJournal: w.game.settings.get(MODULE_ID, 'current'), canRead: (j) => j.testUserPermission(user, 'OBSERVER') }));
    const all = `${R.text}\n${JSON.stringify(ctx)}`;
    for (const s of secrets) assert.ok(!all.includes(s), `GM-only text reached ${user.name}: ${s.slice(0, 70)}…`);
    assert.ok(!all.includes('wendle-1'), `the seed reached ${user.name}`);
    assert.ok(!/Optional check|DC \d+/.test(all), `a rules hint reached ${user.name}`);
    assert.ok(!/\b(true|half|false) — /.test(all), `a truth tag reached ${user.name}`);
    assert.ok(!all.includes('They leave at dawn with Oduya'), 'a GM note on a hook');
    assert.ok(!R.docs.includes(host.journal), 'the GM journal is not observable');
  }
  // what players do get: the table's words, their own whispers, their own notebook
  const r1 = w.readableBy(p1);
  assert.ok(r1.chat.some((m) => /In comes/.test(m.content)));
  assert.ok(r1.chat.some((m) => m.flags[MODULE_ID]?.kind === 'private'), 'Ada’s player got whispers');
  assert.ok(!w.readableBy(p3).chat.some((m) => m.flags[MODULE_ID]?.kind === 'private'), 'a player outside the party gets no one’s whispers');
  const books1 = notebooksOf(w.game.journal, { gmJournal: host.journal.id, canRead: (j) => j.testUserPermission(p1, 'OBSERVER') });
  assert.deepEqual(books1.map((b) => b.pc), [host.pcOfActor(ada.id)], 'one notebook: their own');
  assert.ok(books1[0].you.notes.length > 0, 'with notes in it');
  assert.equal(notebooksOf(w.game.journal, { gmJournal: host.journal.id, canRead: (j) => j.testUserPermission(p3, 'OBSERVER') }).length, 0);
  // the roll card: whispered to Ada's or Ben's player, the skill named, no DC, nothing revealed
  const roll = w.game.messages.find((m) => m.flags[MODULE_ID]?.kind === 'roll');
  assert.ok(roll && roll.whisper.length === 1 && !roll.whisper.includes(S.gm.id));
  assert.match(roll.content, /data-oiz-roll="(skill|ability)"/);
  assert.ok(!/DC|\d{2} /.test(roll.content.replace(/data-[a-z-]+="[^"]*"/g, '')));
  // every whisper the module sent is for exactly one character's players (or the GMs), never a player outside
  for (const m of w.game.messages.filter((x) => x.whisper?.length)) assert.ok(!m.whisper.includes(p3.id));
  // world settings hold only the GM journal's id
  assert.deepEqual([...w.settings.keys()], [`${MODULE_ID}.current`]);
  assert.equal(w.game.settings.get(MODULE_ID, 'current'), host.journal.id);
  assert.equal(host.journal.ownership.default, LEVELS.NONE);
});

test('a player’s client never loads the runner or the GM layer', async () => {
  // main.mjs imports host.mjs (and so loader.mjs and the runner) only on GM clients
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(!/^import .*(host|loader|runner)/m.test(main), 'no static import of the GM side');
  assert.match(main, /if \(game\.user\.isGM\) \{\s*hostMod = await import\('\.\/host\.mjs'\)/);
  for (const f of ['player.mjs', 'apps.mjs', 'checks.mjs', 'cast.mjs', 'bridge.mjs', 'routing.mjs', 'seats.mjs', 'requests.mjs', 'words.mjs', 'const.mjs']) {
    const src = readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8');
    const imports = src.split('\n').filter((l) => /^\s*import\b|import\(/.test(l)).join('\n');
    assert.ok(!/(host|loader)\.mjs|vendor\/openizakaya/.test(imports), `${f} does not reach the GM side`);
  }
});
