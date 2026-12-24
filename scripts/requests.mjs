// Players' requests: what a player's window (or token) asks for their character, held for the GM's
// Accept or Refuse. A request is always for the requester's own character, whatever it says (as
// Tabula's commandOf), and keeps only the arguments a player may give. Pure.
import { PLAYER_ORDERS, PLAYER_ARGS } from './const.mjs';

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));

/**
 * The runner command for a player's request, or null when a player may not ask it.
 * `pc` is the requester's character (checked by the caller: the user owns that party actor).
 */
export function playerCommand(cmd, pc) {
  const op = cmd?.c;
  if (!pc || !PLAYER_ORDERS.includes(op)) return null;
  const out = { c: op, pc, ...pick(cmd, PLAYER_ARGS[op]) };
  if (op === 'tell' && (!out.to || out.to === pc)) return null;
  if (op === 'seat' && out.seat !== undefined && out.seat !== null && !Number.isInteger(out.seat)) return null;
  for (const [k, v] of Object.entries(out)) if (k !== 'seat' && v !== null && typeof v !== 'string' && typeof v !== 'number') return null;
  return out;
}

/** The party characters a Foundry user plays: the party members whose actor they own. */
export function pcsOfUser(party, userId) {
  return party.filter((p) => (p.owners || []).includes(userId)).map((p) => p.pc);
}

/**
 * A request in words a player may read (no GM text: names as the players call people, menu
 * names, area names). `you` and `board` are that character's view (views.youOf, T.board()).
 */
export function describeRequest(cmd, { you = null, board = null, party = [], L = (k) => k } = {}) {
  const name = (pc) => party.find((p) => p.pc === pc)?.name || board?.party?.find((p) => p.id === pc)?.name || pc;
  const areaName = (id) => board?.areas?.find((a) => a.id === id)?.name || id;
  const areaOfSeat = (n) => board?.areas?.find((a) => a.seats.includes(n));
  switch (cmd.c) {
    case 'seat': {
      if (cmd.seat === null || (cmd.seat === undefined && !cmd.area)) return L('OIZ.Req.Stand', { pc: name(cmd.pc) });
      const where = cmd.area ? areaName(cmd.area) : `${areaOfSeat(cmd.seat)?.name ? `${areaOfSeat(cmd.seat).name}, ` : ''}${cmd.seat}`;
      return L('OIZ.Req.Seat', { pc: name(cmd.pc), where });
    }
    case 'listen': {
      const o = you?.overhear?.find((x) => x.conv === cmd.conv);
      return L('OIZ.Req.Listen', { pc: name(cmd.pc), who: o ? o.between.join(' & ') : '…' });
    }
    case 'join': {
      const j = you?.canJoin?.find((x) => x.join === cmd.join);
      const text = (j?.notes || []).map((id) => you.notes.find((n) => n.id === id)?.text).filter(Boolean).join(' + ');
      return L('OIZ.Req.Join', { pc: name(cmd.pc), text: text || '…' });
    }
    case 'ask': {
      const q = you?.asks?.find((x) => x.join === cmd.join);
      return L('OIZ.Req.Ask', { pc: name(cmd.pc), who: q?.who || '…' });
    }
    case 'tell': {
      const n = you?.notes?.find((x) => x.id === cmd.note);
      return L('OIZ.Req.Tell', { pc: name(cmd.pc), to: name(cmd.to), text: n?.text || '…' });
    }
    case 'serve': {
      const it = board?.menu?.find((x) => x.id === cmd.item);
      const opt = it?.options?.find((o) => o.id === cmd.option);
      return L('OIZ.Req.Serve', { pc: name(cmd.pc), item: `${it?.name || cmd.item}${opt ? ` (${opt.name})` : ''}` });
    }
    case 'settle': return L('OIZ.Req.Settle', { pc: name(cmd.pc) });
    default: return cmd.c;
  }
}

/** A short, unique-enough id for a held request. */
export const requestId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
