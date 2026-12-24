// A player's small window, from what their client can read: the flags of their own "Notebook at
// <tavern>" journal (scripts/host.mjs writes them: the runner's player-facing view of that
// character, the house's board, the requests waiting). No GM text is ever in them. Pure.

/** The notebooks a user can read on this client: [{ pc, you, board, pending }] (from journal flags). */
export function notebooksOf(entries, { gmJournal, moduleId = 'openizakaya', canRead = () => true } = {}) {
  const out = [];
  for (const j of entries) {
    const f = j.flags?.[moduleId];
    if (f?.kind !== 'notebook' || !f.you || (gmJournal && f.gmJournal !== gmJournal) || !canRead(j)) continue;
    out.push({ pc: f.pc, you: f.you, board: f.board, pending: f.pending || [], journal: j.id });
  }
  return out;
}

/** The window's data for one of them (the chosen pc, else the first). */
export function playerContext(books, pc = null, L = (k) => k) {
  if (!books.length) return { none: true };
  const b = books.find((x) => x.pc === pc) || books[0];
  const y = b.you, board = b.board || { menu: [], areas: [], party: [] };
  const areaName = (id) => board.areas.find((a) => a.id === id)?.name || id;
  const cmd = (o) => JSON.stringify(o);
  return {
    none: false,
    tabs: books.length > 1 ? books.map((x) => ({ pc: x.pc, name: x.you.name, on: x.pc === b.pc })) : [],
    pc: b.pc, name: y.name, title: board.title,
    open: !!y.evening, evening: y.evening, clock: y.clock,
    where: y.seat ? `${areaName(y.area)}, ${y.seat}` : null,
    attention: y.attention, noAttention: y.attention === 0,
    notes: y.notes, hasNotes: y.notes.length > 0,
    overhear: y.overhear.map((o) => ({ ...o, between: o.between.join(' & '), cmd: cmd({ c: 'listen', conv: o.conv }), can: !o.heard && y.attention !== 0 })),
    asks: y.asks.map((q) => ({ ...q, cmd: cmd({ c: 'ask', join: q.join }) })),
    // what fits together, not what it means: the player makes the connection (the join's text shows once joined)
    canJoin: y.canJoin.map((j) => ({ join: j.join, parts: (j.notes || []).map((id) => y.notes.find((n) => n.id === id)?.text).filter(Boolean).join(' + '), cmd: cmd({ c: 'join', join: j.join }) })),
    joined: y.joined,
    bill: y.bill, hasBill: y.bill.lines.length > 0, payCmd: cmd({ c: 'settle' }), standCmd: cmd({ c: 'seat', seat: null }),
    others: board.party.filter((p) => p.id !== b.pc),
    canTell: board.party.length > 1 && y.notes.length > 0,
    menu: board.menu.flatMap((it) => (it.options.length ? it.options.map((o) => ({ value: `${it.id}|${o.id}`, label: `${it.name} (${o.name}) — ${it.coins}` })) : [{ value: it.id, label: `${it.name} — ${it.coins}` }])),
    areas: board.areas.map((a) => ({ id: a.id, name: a.name, here: a.id === y.area })),
    pending: b.pending,
  };
}
