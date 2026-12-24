// A world for the tests: a GM, two players with a character each, the venue scene of the bundled
// adventure (its seat Regions), tokens on it, and the GM side of the module.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeFoundry, diskLoader, diskWords, ROOT, LEVELS } from './fake-foundry.mjs';
import { loadTavern } from '../scripts/loader.mjs';
import { TavernHost } from '../scripts/host.mjs';
import { MODULE_ID } from '../scripts/const.mjs';

export const adventureSource = (lang = 'en') => JSON.parse(readFileSync(join(ROOT, `packs/_source/taverns/crooked-milestone-${lang}.json`), 'utf8'));

export async function setup({ lang = 'en', systemId = 'dnd5e', system = 'srd-5.2.1', seed = 'wendle-1', open = true, players = 2 } = {}) {
  const w = installFakeFoundry({ lang, systemId });
  const gm = w.addUser({ name: 'Gamemaster', isGM: true });
  const p1 = w.addUser({ name: 'Paola' });
  const p2 = w.addUser({ name: 'Luca' });
  const p3 = w.addUser({ name: 'Nobody' }); // a player with no character in the party
  const ada = w.addActor({ name: 'Ada', type: 'character', ownership: { default: LEVELS.NONE, [p1.id]: LEVELS.OWNER } });
  const ben = w.addActor({ name: 'Ben', type: 'character', ownership: { default: LEVELS.NONE, [p2.id]: LEVELS.OWNER } });
  const oduya = w.addActor({ name: 'Oduya Fenn', type: 'npc', flags: { [MODULE_ID]: { who: 'oduya', tavern: 'crooked-milestone' } } });
  w.game.settings.register(MODULE_ID, 'current', { scope: 'world', config: false, type: String, default: '' });
  w.as(gm);
  const adv = adventureSource(lang);
  const sc = adv.scenes[0];
  const scene = w.addScene({
    _id: sc._id, name: sc.name, grid: sc.grid, regions: sc.regions, flags: sc.flags,
    tokens: [
      { name: 'Ada', actorId: ada.id, x: 100, y: 1000 },
      { name: 'Ben', actorId: ben.id, x: 300, y: 1000 },
      { name: 'Oduya', actorId: oduya.id, x: 500, y: 1000 },
    ],
  });
  const host = new TavernHost({ load: diskLoader(loadTavern), words: diskWords });
  // As in Foundry: every token move reaches the active GM's client, which runs the tavern.
  w.game.modules.set(MODULE_ID, { id: MODULE_ID, active: true });
  globalThis.Hooks.on('updateToken', async (doc, change, options, userId) => {
    const was = w.game.user;
    w.as(gm);
    try { await host.onTokenMoved(doc, change, options, userId); } finally { w.as(was); }
  });
  const party = players === 1 ? [ada.id] : [ada.id, ben.id];
  if (open) await host.openTavern({ tavern: 'crooked-milestone', lang, seed, actors: party, system });
  host.snapshotTokens();
  const pcOf = (actor) => host.pcOfActor(actor.id);
  const token = (actor) => scene.tokens.find((t) => t.actorId === actor.id);
  /** Moves a token as a user, so that its centre is at (cx, cy). */
  const moveAs = async (user, actor, cx, cy) => { const was = w.game.user; w.as(user); try { await token(actor).update({ x: cx - 50, y: cy - 50 }); } finally { w.as(was); } };
  const spot = (seat) => sc.flags[MODULE_ID].spots.find((s) => s.seat === seat);
  return { w, gm, p1, p2, p3, ada, ben, oduya, scene, host, adv, pcOf, token, moveAs, spot };
}

/** Plays an evening through the GM's window: its next beat, each time ("Do it"), as a GM would. */
export async function playEvening(host, { seats = { hearth: 0, gallery: 1 } } = {}) {
  const T = host.T;
  await host.dispatch({ c: 'open' });
  const pcs = T.party.map((p) => p.id);
  const areas = Object.keys(seats);
  for (let i = 0; i < pcs.length; i++) await host.dispatch({ c: 'seat', pc: pcs[i], area: areas[i % areas.length] });
  for (let i = 0; i < 220 && T.E; i++) {
    const s = T.nextBeat();
    let cmd;
    if (s.do === 'choose') cmd = { c: 'choose', option: 1 };
    else if (s.do === 'advance' && T.E.t >= T.content.clock.close) cmd = { c: 'close' };
    else cmd = { c: s.do, ...s.args };
    const r = await host.dispatch(cmd, { quiet: true });
    if (!r.ok && cmd.c !== 'advance') await host.dispatch({ c: 'advance', minutes: 5 }, { quiet: true });
  }
  if (T.E) await host.dispatch({ c: 'close' });
}

/** The GM-only strings of a GM layer: all but how people look, the areas, the coins, and the rules' name and attribution (public by licence). */
export function gmSecrets(gm) {
  const out = [];
  const walk = (o) => {
    if (typeof o === 'string') { if (o.length > 24) out.push(o); } else if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') Object.values(o).forEach(walk);
  };
  const { looks, areas, coins, rules = {}, _about, format, ...rest } = gm;
  walk(rest);
  for (const r of Object.values(rules)) { const { name, attribution, ...more } = r; walk(more); }
  return out;
}

export { LEVELS, MODULE_ID };
