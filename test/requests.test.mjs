// Players' requests from their window, over the socket to the active GM's client: held for Accept
// or Refuse when the runner would do them, told why when not; always for the player's own character.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playerCommand, describeRequest } from '../scripts/requests.mjs';
import { onSocket } from '../scripts/host.mjs';
import { setup, MODULE_ID } from './helpers.mjs';

test('a player’s command, pure: their own character, a player’s arguments only', () => {
  assert.deepEqual(playerCommand({ c: 'serve', pc: 'other', item: 'ale', option: 'cask', to: 'oduya', free: true }, 'me'), { c: 'serve', pc: 'me', item: 'ale', option: 'cask' });
  assert.deepEqual(playerCommand({ c: 'seat', area: 'hearth' }, 'me'), { c: 'seat', pc: 'me', area: 'hearth' });
  assert.deepEqual(playerCommand({ c: 'seat', seat: null }, 'me'), { c: 'seat', pc: 'me', seat: null });
  assert.equal(playerCommand({ c: 'seat', seat: '3; drop' }, 'me'), null);
  for (const c of ['story', 'choose', 'advance', 'open', 'close', 'decide', 'move', 'leave']) assert.equal(playerCommand({ c }, 'me'), null, `${c} is the GM’s`);
  assert.equal(playerCommand({ c: 'tell', to: 'me', note: 'x' }, 'me'), null, 'telling oneself');
  assert.equal(playerCommand({ c: 'listen', conv: { evil: 1 } }, 'me'), null);
  assert.equal(describeRequest({ c: 'settle', pc: 'a' }, { party: [{ pc: 'a', name: 'Ada' }], L: (k, d) => `${k}:${d.pc}` }), 'OIZ.Req.Settle:Ada');
});

test('over the socket: held, accepted, refused; told why when the runner would not', async () => {
  const { w, host, p1, p2, p3, ada, ben, pcOf } = await setup();
  const pa = pcOf(ada), pb = pcOf(ben);
  await host.dispatch({ c: 'open' });
  const send = (user, pc, cmd) => onSocket(host, { t: 'request', user: user.id, pc, cmd });
  // an order, held
  const r1 = await send(p1, pa, { c: 'serve', item: 'ale', option: 'cask' });
  assert.ok(r1 && host.state.requests.length === 1);
  assert.match(r1.text, /Ada orders Ale \(from the cask\)/);
  // a request for someone else's character, or by a player outside the party: told no, nothing held
  assert.equal(await send(p2, pa, { c: 'settle' }), null);
  assert.equal(await send(p3, pb, { c: 'settle' }), null);
  assert.equal(host.state.requests.length, 1);
  assert.ok(w.game.messages.some((m) => m.whisper?.[0] === p2.id && /not your character/.test(m.content)));
  // something only the GM may do
  assert.equal(await send(p2, pb, { c: 'story', story: '1:intro' }), null);
  assert.ok(w.game.messages.some((m) => m.whisper?.[0] === p2.id && /players can’t ask for that/.test(m.content)));
  // something the runner would refuse: a dish not on the board
  assert.equal(await send(p2, pb, { c: 'serve', item: 'dragon-steak' }), null);
  assert.ok(w.game.messages.some((m) => m.whisper?.[0] === p2.id && /not on the board/.test(m.content)));
  // Accept: the order is served and on Ada's bill
  await host.decide(r1.id, true);
  assert.equal(host.T.bill(pa).lines.length, 1);
  assert.equal(host.state.requests.length, 0);
  assert.ok(w.game.messages.some((m) => !m.whisper?.length && /Ale from the cask for Ada/.test(m.content)));
  // Refuse: the player is told, nothing changes
  const r2 = await send(p1, pa, { c: 'settle' });
  await host.decide(r2.id, false);
  assert.equal(host.T.bill(pa).total, 4);
  assert.ok(w.game.messages.some((m) => m.whisper?.[0] === p1.id && /The GM said no to: Ada pays the bill/.test(m.content)));
  // GM-only socket messages are taken from GMs only
  const before = host.T.log.commands.length;
  await onSocket(host, { t: 'gm-cmd', user: p1.id, cmd: { c: 'advance', to: 'end' } });
  assert.equal(host.T.log.commands.length, before, 'a player cannot send a GM command');
  assert.equal(w.game.messages.filter((m) => m.flags[MODULE_ID]?.kind === 'private' && m.whisper.includes(p3.id)).length, 0);
});

test('a co-GM’s command goes to the active GM’s client and runs there', async () => {
  const { w, host } = await setup();
  const co = w.addUser({ name: 'Co-GM', isGM: true });
  const before = host.T.log.commands.length;
  await onSocket(host, { t: 'gm-cmd', user: co.id, cmd: { c: 'open' } });
  assert.equal(host.T.log.commands.length, before + 1);
  assert.ok(host.T.E);
});
