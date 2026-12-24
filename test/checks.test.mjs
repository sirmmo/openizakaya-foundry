// The optional rules hints: parsed from the runner's GM lines, a dnd5e roll for each, a Roll card for
// the player (the skill, no DC, nothing revealed), text only in other systems; and the Tabula bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCheck, dnd5eRollOf, rollCheck, canAskRolls } from '../scripts/checks.mjs';
import { bridgeState, bridgedParty } from '../scripts/bridge.mjs';
import { ROOT } from './fake-foundry.mjs';
import { setup, MODULE_ID } from './helpers.mjs';

const gm = JSON.parse(readFileSync(join(ROOT, 'vendor/openizakaya/modules/milestone/data/gm.json'), 'utf8'));

test('every check of the module parses as the runner writes it, and dnd5e knows each skill', () => {
  const sys = gm.rules['srd-5.2.1'];
  assert.ok(sys.checks.length >= 6);
  for (const h of sys.checks) {
    const line = `Optional check (${sys.name}): DC ${h.dc} ${h.check} — ${h.reveals.en}`;
    const c = parseCheck(line);
    assert.ok(c, line);
    assert.equal(c.dc, h.dc);
    assert.equal(c.label, h.check);
    assert.equal(c.reveals, h.reveals.en);
    assert.ok(dnd5eRollOf(c), `dnd5e rolls ${h.check}`);
  }
  assert.deepEqual(dnd5eRollOf(parseCheck('Optional check (SRD 5.2.1): DC 12 Wisdom (Insight) — x')), { kind: 'skill', key: 'ins' });
  assert.deepEqual(dnd5eRollOf(parseCheck('Optional check (SRD 5.2.1): DC 10 Strength — x')), { kind: 'ability', key: 'str' });
  assert.equal(parseCheck('Oduya Fenn (regular): brings oduya-1.'), null);
  assert.equal(canAskRolls('dnd5e', 'srd-5.2.1'), true);
  assert.equal(canAskRolls('pf2e', 'srd-5.2.1'), false, 'other systems: text only');
  assert.equal(canAskRolls('dnd5e', null), false, 'hints off: no checks at all');
});

test('rolling the real check: dnd5e 4+ takes a config, older versions the key', async () => {
  const calls = [];
  const actor = { rollSkill: async (...a) => calls.push(['skill', ...a]), rollAbilityCheck: async (...a) => calls.push(['ability', ...a]), rollAbilityTest: async (...a) => calls.push(['test', ...a]) };
  await rollCheck(actor, { kind: 'skill', key: 'ins' }, '5.1.2');
  await rollCheck(actor, { kind: 'skill', key: 'ins' }, '3.3.1');
  await rollCheck(actor, { kind: 'ability', key: 'wis' }, '4.0.0');
  await rollCheck(actor, { kind: 'ability', key: 'wis' }, '3.0.0');
  assert.deepEqual(calls, [['skill', { skill: 'ins' }], ['skill', 'ins'], ['ability', { ability: 'wis' }], ['test', 'wis']]);
});

test('in play: the check reaches the GM’s window; the GM asks a player to roll; the card has no DC', async () => {
  const { w, host, ada, p1, pcOf } = await setup({ system: 'srd-5.2.1' });
  const pa = pcOf(ada);
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: pa, area: 'hearth' });
  await host.dispatch({ c: 'seat', pc: pcOf(w.game.actors.find((a) => a.name === 'Ben')), area: 'table' });
  for (let i = 0; i < 200 && !host.state.checks.length && host.T.E; i++) {
    const s = host.T.nextBeat();
    const cmd = s.do === 'choose' ? { c: 'choose', option: 1 } : { c: s.do, ...s.args };
    const r = await host.dispatch(cmd, { quiet: true });
    if (!r.ok) await host.dispatch({ c: 'advance', minutes: 5 });
  }
  assert.ok(host.state.checks.length, 'a check came up');
  const ctx = host.context();
  assert.ok(ctx.checks[0].canRoll, 'dnd5e and hints on: a button');
  const i = host.state.checks.length - 1;
  const c = host.state.checks[i];
  const pc = c.pcs.includes(pa) ? pa : c.pcs[0];
  const m = await host.askRoll(i, pc);
  assert.ok(m.whisper.length === 1);
  assert.ok(!m.content.includes(String(c.dc)) || !/DC/.test(m.content));
  assert.ok(!m.content.includes(c.reveals.slice(0, 30)), 'what it reveals stays with the GM');
  assert.match(m.content, new RegExp(c.label.replace(/[()]/g, '\\$&')));
  if (pc === pa) assert.deepEqual(m.whisper, [p1.id]);
});

test('other systems: the check is text in the GM’s window, no button', async () => {
  const { host } = await setup({ systemId: 'pf2e', system: 'srd-5.2.1' });
  host.state.checks.push({ ...parseCheck('Optional check (SRD 5.2.1): DC 12 Wisdom (Insight) — x'), roll: { kind: 'skill', key: 'ins' }, pcs: [host.T.party[0].id] });
  assert.equal(host.context().checks[0].canRoll, false);
});

test('the Tabula bridge: off without tabula-foundry, off without its tavern hook, on with it', async () => {
  const mods = new Map();
  assert.equal(bridgeState(mods).why, 'inactive');
  mods.set('tabula-foundry', { active: true, api: { app: {}, dialogs: {} } });
  assert.equal(bridgeState(mods).why, 'noHook', 'tabula-foundry 0.3.0 has no tavern hook: the bridge stays off');
  const calls = [];
  const taverns = { available: () => true, seats: () => [{ seat: 's1', actorId: 'A1', name: 'Ada' }, { seat: 's2', actorId: 'B1', name: 'Ben' }], attach: async (x) => { calls.push(['attach', x]); return 'tavern-1'; }, order: async (h, cmd) => { calls.push(['order', h, cmd]); return { ok: true }; } };
  mods.set('tabula-foundry', { active: true, api: { taverns } });
  assert.equal(bridgeState(mods).on, true);
  assert.deepEqual(bridgedParty(taverns, [{ id: 'A1', name: 'Ada' }, { id: 'B1', name: 'Ben' }]), [{ id: 's1', name: 'Ada', actorId: 'A1' }, { id: 's2', name: 'Ben', actorId: 'B1' }]);
  assert.equal(bridgedParty(taverns, [{ id: 'C1', name: 'Cai' }]), null, 'an actor with no seat: not bridged');
  // in the world: the party's ids are the seats, the attach and every command go to the hook
  const S = await setup({ open: false });
  taverns.seats = () => [{ seat: 's1', actorId: S.ada.id }, { seat: 's2', actorId: S.ben.id }];
  S.w.game.modules.set('tabula-foundry', { active: true, api: { taverns } });
  await S.host.openTavern({ tavern: 'crooked-milestone', lang: 'en', seed: 'b-1', actors: [S.ada.id, S.ben.id], system: null });
  assert.deepEqual(S.host.T.party.map((p) => p.id), ['s1', 's2']);
  assert.equal(S.host.pcOfActor(S.ada.id), 's1');
  await S.host.dispatch({ c: 'open' });
  await S.host.dispatch({ c: 'seat', pc: 's1', seat: 99 }); // refused: not sent
  await new Promise((r) => setTimeout(r, 0));
  const attach = calls.find((c) => c[0] === 'attach')[1];
  assert.equal(attach.seed, 'b-1');
  assert.deepEqual(attach.party.map((p) => p.id), ['s1', 's2']);
  assert.deepEqual(calls.filter((c) => c[0] === 'order').map((c) => c[2]), [{ c: 'open' }], 'only commands the runner did');
  assert.equal(S.host.state.bridge.holding, 'tavern-1');
  assert.ok(MODULE_ID);
});
