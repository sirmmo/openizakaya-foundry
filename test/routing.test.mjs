// Where the runner's words go: table → a chat card for everyone, private → a whisper to that
// actor's owners and their notebook, GM → the GM journal, never chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeResult, cardHtml, escapeHtml } from '../scripts/routing.mjs';
import { setup, LEVELS, MODULE_ID } from './helpers.mjs';

const party = [{ pc: 'a', name: 'Ada', owners: ['u1'] }, { pc: 'b', name: 'Ben', owners: [] }];

test('routing a result, pure', () => {
  const r = { ok: true, table: ['18:04 — In comes a tall woman.'], private: { a: ['Into Ada’s notebook: a road.'], b: ['You hear the counter.'] }, gm: ['Oduya Fenn (regular): brings oduya-1.', 'Optional check (SRD 5.2.1): DC 12 Wisdom (Insight) — She is afraid of that road.'], data: {} };
  const p = routeResult(r, { tavern: 'The Crooked Milestone', party, gms: ['g1'] });
  assert.equal(p.chat.length, 3);
  const [table, ada, ben] = p.chat;
  assert.equal(table.whisper, null, 'table lines: everyone');
  assert.match(table.content, /In comes a tall woman/);
  assert.deepEqual(ada.whisper, ['u1'], 'a character’s lines: whispered to the actor’s owners');
  assert.deepEqual(ben.whisper, ['g1'], 'no player owns Ben: the GM gets it, never a public message');
  for (const m of p.chat) assert.ok(!/brings oduya-1|Optional check|DC 12/.test(m.content), 'no GM line in any chat card');
  assert.deepEqual(p.gm, r.gm, 'GM lines go to the GM journal');
  assert.deepEqual(p.heard, { a: r.private.a, b: r.private.b });
  assert.equal(p.checks.length, 1);
  assert.deepEqual(p.checks[0].pcs, ['a', 'b'], 'the check is for who heard that result');
  assert.equal(p.checks[0].dc, 12);
});

test('a refused command writes nothing anywhere', () => {
  const p = routeResult({ ok: false, why: 'seatTaken', table: [], private: {}, gm: ['Seat 3 is taken (Oduya); free: 1, 2.'], data: {} }, { tavern: 'X', party, gms: ['g1'] });
  assert.equal(p.ok, false);
  assert.equal(p.chat.length, 0);
});

test('cards escape what they show', () => {
  assert.equal(escapeHtml('<b>"x" & \'y\'</b>'), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
  assert.ok(!cardHtml({ kind: 'table', title: '<i>', lines: ['<script>'] }).includes('<script>'));
});

test('in the world: table to chat, private to whispers and the notebook, GM to the GM journal', async () => {
  const { w, host, p1, p2, ada, ben, gm } = await setup();
  const pa = host.pcOfActor(ada.id), pb = host.pcOfActor(ben.id);
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: pa, area: 'hearth' });
  await host.dispatch({ c: 'seat', pc: pb, area: 'gallery' });
  for (let i = 0; i < 6; i++) await host.dispatch({ c: 'advance', to: 'next' });
  const msgs = w.game.messages;
  const pub = msgs.filter((m) => !m.whisper?.length);
  const priv = msgs.filter((m) => m.whisper?.length);
  assert.ok(pub.some((m) => /In comes/.test(m.content)), 'arrivals in the chat for everyone');
  assert.ok(priv.length > 0, 'some private lines');
  for (const m of priv) {
    const pc = m.flags[MODULE_ID].pc;
    const owner = pc === pa ? p1.id : p2.id;
    if (m.flags[MODULE_ID].kind === 'private') assert.deepEqual(m.whisper, [owner], 'whispered to that character’s player only');
  }
  // the GM journal: GM lines, one page per evening, nobody but the GM may read it
  const J = host.journal;
  assert.equal(J.ownership.default, LEVELS.NONE);
  assert.deepEqual(Object.keys(J.ownership), ['default']);
  const page = J.pages.contents[0];
  assert.match(page.name, /Evening 1/);
  assert.match(page.text.content, /Tonight \(GM\)/);
  assert.ok(!msgs.some((m) => m.content.includes('Tonight (GM)')), 'never in the chat');
  // each notebook: observed by its player, nobody else
  for (const [pc, user, other] of [[pa, p1, p2], [pb, p2, p1]]) {
    const nb = w.game.journal.get(host.state.notebooks[pc]);
    assert.ok(nb.testUserPermission(user, 'OBSERVER'));
    assert.ok(!nb.testUserPermission(other, 'LIMITED'));
    assert.equal(nb.flags[MODULE_ID].you.pc, pc);
  }
  assert.ok(gm);
});
