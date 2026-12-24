// The optional Tabula bridge: when Tabula for Foundry VTT (tabula-foundry) is active and the world is
// linked to a party, the evening is also written to the party's log as a tavern holding
// (`openizakaya/1`, table-protocol integrations/openizakaya.md): the attach to the master only,
// every command a holding.order, TABLE lines as chat.message, each character's lines sealed to
// their seat, GM-only text never.
//
// tabula-foundry already owns the party log, the master's device keys and the sealing, and the
// protocol's reference TavernDriver (reference/tavern.js) does the rest; this module does not
// copy any of it. It needs one small hook in tabula-foundry, which does not exist yet (0.3.0):
//
//   game.modules.get('tabula-foundry').api.taverns = {
//     available(): boolean                  // linked to a party, the writer online on this client
//     seats(): [{ seat, actorId, name }]    // the party's seats and the actors linked to them
//     attach({ name, module, seed, party, lang, system, credits }): Promise<holdingId>
//                                           // TavernDriver.attach: to the master; the credits handout
//     order(holdingId, cmd): Promise<{ ok, why? }>
//                                           // TavernDriver.run: the order and its outputs; the
//                                           // report and the session after a close
//   }
//
// Until tabula-foundry has it, the bridge is off and says so in the GM's window.

export const TABULA_ID = 'tabula-foundry';

/** The bridge's state: { on, api, why } (why: 'inactive' | 'noHook' | 'unlinked' | null). */
export function bridgeState(modules = globalThis.game?.modules) {
  const m = modules?.get?.(TABULA_ID);
  if (!m?.active) return { on: false, api: null, why: 'inactive' };
  const api = m.api?.taverns;
  if (!api || typeof api.attach !== 'function' || typeof api.order !== 'function') return { on: false, api: null, why: 'noHook' };
  let ok = false;
  try { ok = !!api.available?.(); } catch { ok = false; }
  if (!ok) return { on: false, api, why: 'unlinked' };
  return { on: true, api, why: null };
}

/** The party for a bridged tavern: the actors' Tabula seats as the runner's ids (null when an actor has no seat). */
export function bridgedParty(api, actors) {
  const seats = api.seats?.() || [];
  const out = [];
  for (const a of actors) {
    const s = seats.find((x) => x.actorId === a.id);
    if (!s) return null;
    out.push({ id: s.seat, name: a.name, actorId: a.id });
  }
  return out;
}
