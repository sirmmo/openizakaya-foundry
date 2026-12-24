// What the GM's Tavern window shows, on any GM's client: the opening form (taverns, languages, a
// seed, the actors players own), or the tavern running (the runner's GM view, scripts/views.mjs).
import { MODULE_ID, TAVERNS } from './const.mjs';
import { bridgeState } from './bridge.mjs';

const tx = (o) => (o && typeof o === 'object' ? o[game.i18n.lang] || o.en : o);
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export function gmWindowContext({ host = null, isRunner = false, activeGM = null } = {}) {
  const lang = game.i18n.lang === 'it' ? 'it' : 'en';
  const b = bridgeState();
  const owners = (a) => game.users.filter((u) => !u.isGM && a.testUserPermission(u, 'OWNER')).map((u) => u.name).join(', ');
  return {
    isRunner, runnerName: activeGM?.name || '—', noGM: !activeGM,
    tavern: host?.open ? { title: host.title, lang: host.T.log.lang, seed: host.T.log.seed, system: host.T.log.system, party: host.party().map((p) => p.name).join(', ') } : null,
    ctx: host?.context() || null,
    taverns: TAVERNS.map((t) => ({ id: t.id, title: tx(t.title) })),
    langs: [{ id: 'en', name: 'English', on: lang === 'en' }, { id: 'it', name: 'Italiano', on: lang === 'it' }],
    seed: `${TAVERNS[0].id}-${foundry.utils.randomID(6).toLowerCase()}`,
    hints: game.system.id === 'dnd5e',
    candidates: game.actors.filter((x) => x.hasPlayerOwner).map((x) => ({ id: x.id, name: x.name, owners: owners(x) })),
    bridge: { on: b.on, label: L(`OIZ.Bridge.${b.on ? 'On' : b.why}`) },
    canImport: !!game.packs?.get(`${MODULE_ID}.taverns`),
    dnd5e: game.system.id === 'dnd5e',
  };
}
