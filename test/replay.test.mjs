// State: the evening's log lives in the GM journal's flags; after a reload the log is replayed and
// gives the same tavern, byte for byte (the same fingerprint as Tabula's tavern holding).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setup, playEvening, MODULE_ID } from './helpers.mjs';
import { TavernHost } from '../scripts/host.mjs';
import { loadTavern } from '../scripts/loader.mjs';
import { diskLoader, diskWords } from './fake-foundry.mjs';

/** Tabula's fingerprint of a tavern (reference/tavern.js): SHA-256 of {game, tabs, hooks, evenings, open}. */
function fingerprint(T) {
  const E = T.E;
  const open = E ? { n: E.n, t: E.t, pcs: E.pcs, guests: E.guests, met: E.met, moments: E.moments, scene: E.scene ? E.scene.id : null } : null;
  const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
  return createHash('sha256').update(canon({ game: T.L.game, tabs: T.tabs, hooks: T.hooks, evenings: T.evenings, open })).digest('hex').slice(0, 16);
}

test('a reload replays the log from the GM journal: the same tavern', async () => {
  const S = await setup();
  const { host, w } = S;
  await playEvening(host);
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: host.T.party[0].id, area: 'counter' });
  for (let i = 0; i < 5; i++) await host.dispatch({ c: 'advance', to: 'next' });
  const fp = fingerprint(host.T);
  const gmv = JSON.stringify(host.T.gmView());
  const nMsgs = w.game.messages.length;
  // the journal's flags as the world keeps them (JSON), and a fresh client
  const st = JSON.parse(JSON.stringify(w.game.journal.get(w.game.settings.get(MODULE_ID, 'current')).flags[MODULE_ID].state));
  assert.equal(st.log.commands.length, host.T.log.commands.length);
  assert.equal(st.log.seed, 'wendle-1');
  const again = new TavernHost({ load: diskLoader(loadTavern), words: diskWords });
  assert.equal(await again.resume(), true);
  assert.equal(fingerprint(again.T), fp, 'the same fingerprint');
  assert.equal(JSON.stringify(again.T.gmView()), gmv, 'the same GM view');
  assert.equal(w.game.messages.length, nMsgs, 'replaying sends nothing again');
  // and it goes on from there
  const r = await again.dispatch({ c: 'advance', minutes: 10 });
  assert.equal(r.ok, true);
});

test('no current tavern, or a damaged record: nothing runs', async () => {
  const { w } = await setup({ open: false });
  const h = new TavernHost({ load: diskLoader(loadTavern), words: diskWords });
  assert.equal(await h.resume(), false);
  await w.game.settings.set(MODULE_ID, 'current', 'nope');
  assert.equal(await h.resume(), false);
  assert.equal(h.open, false);
});

test('Italian: the table’s words, the cards and the notebooks in Italian', async () => {
  const { w, host, ada, pcOf } = await setup({ lang: 'it' });
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: pcOf(ada), area: 'hearth' });
  assert.ok(w.game.messages.some((m) => /Ada si siede: la panca del focolare/.test(m.content)));
  const nb = w.game.journal.get(host.state.notebooks[pcOf(ada)]);
  assert.equal(nb.name, 'Taccuino di Ada — Il Miliario Storto');
  assert.match(nb.pages.contents[0].text.content, /Serata 1.*Posto: la panca del focolare, \d/);
});
