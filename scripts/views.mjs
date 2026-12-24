// What each screen shows, from the runner (pure; the GM's client calls these):
//   youOf(T, pc)      a player's own view: their seat, attention, notebook, what they can overhear,
//                     their questions, their bill (the same "you" Tabula's tavern handouts carry);
//   notebookHtml      that view as the "Notebook at <tavern>" journal page;
//   gmContext(T, …)   the GM's Tavern window (GM-only: the runner's gmView and next beat).
import { escapeHtml } from './routing.mjs';

/** What `pc` sees of themselves (no GM text: the runner's player-facing queries only). */
export function youOf(T, pc) {
  const room = T.room();
  const me = room.open ? room.party.find((x) => x.id === pc) : null;
  const nb = T.notebook(pc);
  const bill = T.bill(pc);
  const area = me?.seat ? (room.seats.find((s) => s.seat === me.seat)?.area || null) : null;
  return {
    pc, name: nb.name, evening: room.open ? room.evening : null, clock: room.open ? room.clock : null,
    seat: me?.seat ?? null, area, attention: nb.attention,
    // the joins that fit, without what they mean (the player makes the connection; the text comes once joined)
    notes: nb.notes, canJoin: nb.canJoin.map((j) => ({ join: j.join, kind: j.kind, notes: j.notes })), joined: nb.joined,
    overhear: room.open ? T.overhear(pc) : [],
    asks: T.asks(pc),
    bill: { lines: bill.lines.map((x) => ({ item: x.item, name: x.name, option: x.option, coins: x.coins, price: x.price })), total: bill.total, coins: bill.coins },
  };
}

const li = (items) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');

/** A character's notebook as journal page HTML (L: localize). */
export function notebookHtml(you, board, L = (k) => k) {
  const areaName = (id) => board?.areas?.find((a) => a.id === id)?.name || id;
  const parts = [];
  if (you.evening) {
    parts.push(`<p><strong>${escapeHtml(L('OIZ.Player.Evening', { n: you.evening }))}</strong>${you.clock ? `, ${escapeHtml(you.clock)}` : ''}. `
      + `${escapeHtml(you.seat ? L('OIZ.Player.SeatAt', { where: `${areaName(you.area)}, ${you.seat}` }) : L('OIZ.Player.Standing'))}`
      + `${you.attention !== null && you.attention !== undefined ? ` ${escapeHtml(L('OIZ.Player.Attention', { n: you.attention }))}` : ''}</p>`);
  }
  parts.push(`<h2>${escapeHtml(L('OIZ.Player.Notes'))}</h2>`);
  parts.push(you.notes.length ? li(you.notes.map((n) => `${n.subject ? `<em>${escapeHtml(n.subject)}</em>: ` : ''}${escapeHtml(n.text)}`)) : `<p>${escapeHtml(L('OIZ.Player.NoNotes'))}</p>`);
  // what fits together, not what it means: the player makes the connection
  if (you.canJoin.length) parts.push(`<h3>${escapeHtml(L('OIZ.Player.FitTogether'))}</h3>${li(you.canJoin.map((j) => escapeHtml((j.notes || []).map((id) => you.notes.find((n) => n.id === id)?.text).filter(Boolean).join(' + '))))}`);
  if (you.joined.length) parts.push(`<h3>${escapeHtml(L('OIZ.Player.Joined'))}</h3>${li(you.joined.map((j) => `${escapeHtml(j.text)}${j.done ? ' ✓' : ''}`))}`);
  if (you.overhear.length) parts.push(`<h3>${escapeHtml(L('OIZ.Player.Overhear'))}</h3>${li(you.overhear.map((o) => `${escapeHtml(o.between.join(' & '))}: ${escapeHtml(o.teaser)}`))}`);
  if (you.asks.length) parts.push(`<h3>${escapeHtml(L('OIZ.Player.Questions'))}</h3>${li(you.asks.map((q) => `${escapeHtml(q.who)}: ${escapeHtml(q.text)}`))}`);
  parts.push(`<h3>${escapeHtml(L('OIZ.Player.Bill'))}</h3>`);
  parts.push(you.bill.lines.length ? li(you.bill.lines.map((x) => `${escapeHtml(x.name)}: ${escapeHtml(x.coins)}`)) : '');
  parts.push(`<p>${escapeHtml(L('OIZ.Player.Total', { sum: you.bill.coins }))}</p>`);
  return parts.join('');
}

/** "Heard tonight": the lines a character got, as HTML paragraphs to append. */
export const heardHtml = (lines, evening, L = (k) => k) => `${evening ? `<h3>${escapeHtml(L('OIZ.Player.Evening', { n: evening }))}</h3>` : ''}${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}`;

/** The command a suggestion stands for (null for a choice: the options are buttons of their own). */
export function suggestionCommand(s) {
  if (!s || s.do === 'choose') return null;
  if (s.do === 'open') return { c: 'open', ...(s.args || {}) };
  return { c: s.do, ...(s.args || {}) };
}


/** The GM window's data (GM-only). */
export function gmContext(T, { requests = [], checks = [], recent = [], canRoll = false, party = [], L = (k) => k } = {}) {
  const v = T.gmView();
  const room = T.room();
  const s = T.nextBeat();
  const scene = T.scene();
  const name = (pc) => party.find((p) => p.pc === pc)?.name || pc;
  const lang = T.log.lang;
  const tx = (o) => (o && typeof o === 'object' ? o[lang] || o.en || '' : o || '');
  const person = (who) => tx(T.content.people[who]?.name) || who;
  // the suggestion's arguments in words: characters and people by name
  const argText = (args) => Object.entries(args || {}).map(([k, v]) => {
    const show = (x) => (k === 'pc' || k === 'with' ? name(x) : k === 'to' || k === 'who' ? person(x) : x);
    return `${k} ${Array.isArray(v) ? v.map(show).join(' + ') : show(v)}`;
  }).join(', ');
  const sugg = (x) => ({ do: x.do, args: argText(x.args), why: x.why, cmd: suggestionCommand(x) ? JSON.stringify(suggestionCommand(x)) : null });
  return {
    open: room.open,
    evening: v.evening || null,
    next: room.open ? null : room.next,
    played: room.open ? [] : room.evenings,
    clock: room.open ? room.clock : null,
    suggestion: { ...sugg(s), alternatives: (s.alternatives || []).map(sugg) },
    choice: scene ? { scene: scene.scene, options: scene.options.map((o, k) => ({ n: k + 1, id: o.id, text: o.text, tag: o.tag })), heardBy: scene.heardBy.map(name).join(', ') } : null,
    stories: (v.stories || []).map((x) => ({ story: x.story, who: x.who ? (v.arcs.find((a) => a.who === x.who)?.name || x.who) : L('OIZ.GM.TheHouse'), beat: x.beat || '' })),
    talk: (v.talk || []).map((x) => ({ conv: x.conv, between: x.between.map(person).join(' & '), until: x.until, audible: x.audible.map(name).join(', '), heardBy: x.heardBy.map(name).join(', ') })),
    inRoom: (v.inRoom || []).map((x) => ({ name: x.name, seat: x.seat ?? '—', area: x.area || '', leaves: x.leaves === 'stays' ? L('OIZ.GM.Stays') : L('OIZ.GM.LeavesAt', { t: x.leaves }) })),
    coming: (v.coming || []).map((x) => ({ name: x.name, at: x.at, beat: x.beat || '' })),
    party: (v.party?.length ? v.party : T.party.map((p) => ({ pc: p.id, name: p.name }))).map((p) => ({ ...p, seat: p.seat ?? '—' })),
    hooks: v.hooks.filter((h) => h.offered).map((h) => ({ id: h.id, title: h.title, pitch: h.pitch, gm: h.gm, decision: h.decision?.choice || '' })),
    rumours: v.rumours.filter((x) => x.knownBy.length).map((x) => ({ note: x.note, text: x.text, truth: x.truth, behind: x.behind, knownBy: x.knownBy.map(name).join(', ') })),
    arcs: v.arcs.map((a) => ({ name: a.name, stage: a.stage, outcome: a.outcome, secret: a.secret, wants: a.wants, next: a.next ? `${a.next.beat} “${a.next.title}”${a.next.ready ? ` · ${L('OIZ.GM.Ready')}` : ''}${a.next.lastChance ? ` · ${L('OIZ.GM.LastChance')}` : ''}` : '—', here: a.here })),
    undercurrent: v.undercurrent,
    levers: v.levers,
    system: v.system || null,
    requests,
    checks: checks.map((c, i) => ({ ...c, i, canRoll: canRoll && !!c.roll, pcs: (c.pcs || []).map((pc) => ({ pc, name: name(pc) })) })),
    recent,
  };
}
