// Seats: the venue's seat Regions, a token's centre on a spot, and what a move becomes. The GM's
// moves apply at once; a player's become a request the GM accepts (or refuses: the token goes back).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spotsOfScene, seatAt, tokenCentre, tokenAtSeat, commandForMove, seatRegions } from '../scripts/seats.mjs';
import { setup, MODULE_ID } from './helpers.mjs';

test('spots, pure: regions → circles in pixels, a point → a seat', () => {
  const regions = seatRegions([{ seat: 1, x: 2.5, y: 6.4, r: 0.5 }, { seat: 2, x: 2.5, y: 5.2, r: 0.5 }], { gridPx: 100 });
  assert.equal(regions[0].shapes[0].type, 'circle');
  assert.equal(regions[0].visibility, 0, 'drawn on the Regions layer only');
  const spots = spotsOfScene({ regions });
  assert.deepEqual(spots, [{ seat: 1, x: 250, y: 640, r: 50 }, { seat: 2, x: 250, y: 520, r: 50 }]);
  assert.equal(seatAt(spots, { x: 260, y: 630 }), 1);
  assert.equal(seatAt(spots, { x: 250, y: 595 }), 1, 'between two: the one within reach');
  assert.equal(seatAt(spots, { x: 250, y: 580 }), null, 'halfway between two spots: neither');
  assert.equal(seatAt(spots, { x: 400, y: 400 }), null);
  assert.deepEqual(tokenCentre({ x: 200, y: 590, width: 1, height: 1 }, 100), { x: 250, y: 640 });
  assert.deepEqual(tokenAtSeat(spots, 2, { width: 1, height: 1 }, 100), { x: 200, y: 470 });
  assert.deepEqual(commandForMove({ pc: 'a', from: null, to: 3 }), { c: 'seat', pc: 'a', seat: 3 });
  assert.deepEqual(commandForMove({ pc: 'a', from: 3, to: null }), { c: 'seat', pc: 'a', seat: null });
  assert.equal(commandForMove({ pc: 'a', from: 3, to: 3 }), null);
  assert.deepEqual(commandForMove({ who: 'oduya', from: 4, to: 1, byGM: true }), { c: 'move', who: 'oduya', seat: 1 });
  assert.equal(commandForMove({ who: 'oduya', from: 4, to: 1, byGM: false }), null, 'a player cannot move a regular');
  assert.equal(commandForMove({ from: null, to: 1, byGM: true }), null, 'a token that is nobody in the tavern');
});

test('the venue has a Region for every seat, named and flagged', async () => {
  const { scene } = await setup({ open: false });
  const spots = spotsOfScene(scene);
  assert.deepEqual(spots.map((s) => s.seat).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok(scene.regions.every((r) => /^Seat \d+ · /.test(r.name)));
});

test('the GM moves a token onto a seat: the character sits at once; off the seats: stands', async () => {
  const { host, gm, ada, moveAs, spot, pcOf, w } = await setup();
  await host.dispatch({ c: 'open' });
  const s3 = spot(3);
  await moveAs(gm, ada, s3.x + 10, s3.y - 10);
  await host.busy;
  assert.equal(host.T.E.pcs[pcOf(ada)].seat, 3);
  assert.ok(w.game.messages.some((m) => /Ada sits: the hearth bench \(3\)/.test(m.content)));
  await moveAs(gm, ada, 50, 1150);
  await host.busy;
  assert.equal(host.T.E.pcs[pcOf(ada)].seat, null);
  assert.ok(w.game.messages.some((m) => /Ada stands/.test(m.content)));
});

test('a player moves their token onto a seat: a request; Accept seats them, Refuse puts the token back', async () => {
  const { host, p1, p2, ada, ben, moveAs, spot, pcOf, token, w } = await setup();
  await host.dispatch({ c: 'open' });
  const before = { x: token(ada).x, y: token(ada).y };
  const s5 = spot(5);
  await moveAs(p1, ada, s5.x, s5.y);
  assert.equal(host.T.E.pcs[pcOf(ada)].seat, null, 'not yet');
  assert.equal(host.state.requests.length, 1);
  const req = host.state.requests[0];
  assert.deepEqual(req.cmd, { c: 'seat', pc: pcOf(ada), seat: 5 });
  assert.match(req.text, /Ada sits at the long table, 5/);
  // the player sees it waiting in their own notebook
  const nb = w.game.journal.get(host.state.notebooks[pcOf(ada)]);
  assert.equal(nb.flags[MODULE_ID].pending[0].text, req.text);
  await host.decide(req.id, true);
  assert.equal(host.T.E.pcs[pcOf(ada)].seat, 5);
  // Ben's player asks for seat 6, the GM refuses: the token goes back
  const bBefore = { x: token(ben).x, y: token(ben).y };
  const s6 = spot(6);
  await moveAs(p2, ben, s6.x, s6.y);
  const r2 = host.state.requests[0];
  await host.decide(r2.id, false);
  assert.deepEqual({ x: token(ben).x, y: token(ben).y }, bBefore, 'the token is back');
  assert.equal(host.T.E.pcs[pcOf(ben)].seat, null);
  assert.ok(w.game.messages.some((m) => m.whisper?.[0] === p2.id && /The GM said no to: Ben sits at the long table, 6/.test(m.content)));
  assert.ok(before);
});

test('a move the runner refuses puts the token back (a taken seat, a player moving another’s token)', async () => {
  const { host, gm, p2, ada, ben, oduya, moveAs, spot, pcOf, token } = await setup();
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: pcOf(ada), seat: 3 });
  const s3 = spot(3);
  const bBefore = { x: token(ben).x, y: token(ben).y };
  await moveAs(gm, ben, s3.x, s3.y);
  await host.busy;
  assert.deepEqual({ x: token(ben).x, y: token(ben).y }, bBefore, 'seat 3 is Ada’s: Ben’s token goes back');
  // a player moving a token whose actor they do not own: nothing is asked
  await moveAs(p2, ada, spot(7).x, spot(7).y);
  assert.equal(host.state.requests.length, 0);
  // the GM moves a regular's token when she is in the room
  for (let i = 0; i < 8 && !host.T.gmView().inRoom.some((x) => x.who === 'oduya'); i++) await host.dispatch({ c: 'advance', to: 'next' });
  const free = [13, 14, 15, 16, 19, 20].find((s) => !host.T.room().seats.find((x) => x.seat === s).who && !host.T.room().seats.find((x) => x.seat === s).pc);
  await moveAs(gm, oduya, spot(free).x, spot(free).y);
  await host.busy;
  assert.equal(host.T.gmView().inRoom.find((x) => x.who === 'oduya').seat, free, 'move {who: oduya}');
});

test('a seat given from the window puts the character’s token on its spot', async () => {
  const { host, ada, pcOf, token, spot } = await setup();
  await host.dispatch({ c: 'open' });
  await host.dispatch({ c: 'seat', pc: pcOf(ada), area: 'gallery' });
  const seat = host.T.E.pcs[pcOf(ada)].seat;
  const s = spot(seat);
  assert.deepEqual({ x: token(ada).x + 50, y: token(ada).y + 50 }, { x: s.x, y: s.y });
  assert.equal(host.state.requests.length, 0, 'placing the token is not a new move');
});
