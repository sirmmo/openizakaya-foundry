// Where the runner's words go in Foundry (integrations/openizakaya.md §7.2). A result is already
// split three ways, so nothing here filters text; it only addresses it:
//
//   table          → one chat card, for everyone
//   private[pc]    → one chat card whispered to the Foundry users who own that character's actor
//                    (to the GMs when no player owns it), and the lines appended to that
//                    character's notebook journal ("Heard tonight")
//   gm             → the GM journal of the tavern, never chat
//
// Pure: no Foundry here (the host does the writing), so the routing is unit-tested on its own.
import { parseCheck } from './checks.mjs';

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const paras = (lines) => lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');

/** A chat card's HTML (kind: table | private | roll | notice). */
export function cardHtml({ kind, title, sub = '', lines = [], body = '' }) {
  return `<div class="oiz-card oiz-card-${kind}"><header class="oiz-card-title"><i class="fa-solid fa-mug-hot" inert></i> <span>${escapeHtml(title)}</span>${sub ? ` <small>${escapeHtml(sub)}</small>` : ''}</header>${paras(lines)}${body}</div>`;
}

/**
 * The plan for one result.
 * ctx: { tavern: name, party: [{ pc, name, owners: [userId] }], gms: [userId], L(key, data) }
 * → { ok, why, chat: [{ kind, pc?, content, whisper, speaker, flags }], gm: [line], heard: { pc: [line] }, checks: [check], audience: [pc] }
 */
export function routeResult(r, ctx) {
  const L = ctx.L || ((k) => k);
  const out = { ok: !!r.ok, why: r.why || null, chat: [], gm: [...(r.gm || [])], heard: {}, checks: [], audience: [] };
  const speaker = { alias: ctx.tavern };
  if (r.table?.length) {
    out.chat.push({ kind: 'table', content: cardHtml({ kind: 'table', title: ctx.tavern, lines: r.table }), whisper: null, speaker, flags: { kind: 'table' } });
  }
  for (const [pc, lines] of Object.entries(r.private || {})) {
    if (!lines.length) continue;
    const p = ctx.party.find((x) => x.pc === pc);
    const owners = (p?.owners || []).filter(Boolean);
    // Never an empty whisper list: Foundry would make it a public message.
    const whisper = owners.length ? owners : [...ctx.gms];
    out.chat.push({ kind: 'private', pc, content: cardHtml({ kind: 'private', title: ctx.tavern, sub: L('OIZ.Card.ForOnly', { name: p?.name || pc }), lines }), whisper, speaker, flags: { kind: 'private', pc } });
    out.heard[pc] = [...lines];
  }
  // Who heard this result: the characters with lines of their own, else (table lines) everyone.
  const priv = Object.keys(r.private || {}).filter((pc) => r.private[pc].length);
  out.audience = priv.length ? priv : r.table?.length ? ctx.party.map((p) => p.pc) : [];
  for (const line of out.gm) {
    const c = parseCheck(line);
    if (c) out.checks.push({ ...c, pcs: out.audience });
  }
  return out;
}

/** Whether a chat message's data carries any of `secrets` (strings): for tests and a last guard. */
export function carries(text, secrets) {
  const s = String(text ?? '');
  return secrets.filter((x) => x && x.length >= 12 && s.includes(x));
}
