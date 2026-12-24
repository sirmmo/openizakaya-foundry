// The tavern on the GM's client. The active GM's client runs OpenIzakaya's GM runner, applies every
// command (its own, the other GMs', the players' accepted requests, tokens moved onto seats), keeps
// the evening's log, and writes the runner's words where they belong (scripts/routing.mjs):
//
//   TABLE      → a chat card                 FOR <pc> → a whisper to that actor's owners and
//   GM ONLY    → the tavern's GM journal                 their "Notebook at <tavern>" journal
//
// State: the log { seed, party, commands } (T.save()), the held requests and the actors of the
// party live in the flags of the tavern's GM journal, whose ownership is NONE for every player.
// After a reload the log is replayed (replayTavern): the same commands give the same tavern.
// Only GM clients import this file (scripts/main.mjs), so a player's client never loads the
// runner or the module's GM layer.
import { createTavern, replayTavern } from '../vendor/openizakaya/hosts/gm/runner.js';
import { venueScene } from '../vendor/openizakaya/hosts/gm/scene.js';
import { loadTavern, tavernById } from './loader.mjs';
import { MODULE_ID, CHANNEL, STATE_FORMAT, OWNERSHIP } from './const.mjs';
import { routeResult, cardHtml, escapeHtml } from './routing.mjs';
import { youOf, notebookHtml, heardHtml, gmContext } from './views.mjs';
import { playerCommand, describeRequest, requestId } from './requests.mjs';
import { spotsOfScene, seatAt, tokenCentre, tokenAtSeat, commandForMove } from './seats.mjs';
import { dnd5eRollOf, canAskRolls } from './checks.mjs';
import { bridgeState, bridgedParty } from './bridge.mjs';
import { wordsFor, fmt } from './words.mjs';

const RECENT = 40;
const CHECKS = 12;
const clone = (o) => JSON.parse(JSON.stringify(o));
const own = (level) => (globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.[level] ?? OWNERSHIP[level]);

export class TavernHost {
  constructor({ load = loadTavern, words = wordsFor } = {}) {
    this.load = load;
    this.wordsOf = words;
    this.data = null; // { tavern, content, gm, plan, credits }
    this.T = null; // the runner
    this.journal = null; // the GM journal
    this.state = null; // its flags
    this.words = {}; // the tavern language's own words, for what players read
    this.pos = new Map(); // token id → { x, y }: where each token was, to put it back
    this.busy = Promise.resolve();
  }

  // ---------------------------------------------------------------- who runs it

  /** Whether this client runs the tavern: the active GM's. */
  static isRunner() {
    const u = game.user;
    if (!u?.isGM) return false;
    const active = game.users.activeGM ?? [...game.users].filter((x) => x.isGM && x.active).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    return !!active && active.id === u.id;
  }

  get open() { return !!this.T; }
  get title() { return this.T ? this.tx(this.data.content.M.title) : ''; }
  tx(o) { return o && typeof o === 'object' ? o[this.T?.log.lang] || o.en || Object.values(o)[0] || '' : o || ''; }
  /** Words in the tavern's language (players' cards, notebooks, requests). */
  L = (k, d = {}) => fmt(this.words[k] ?? game.i18n.localize(k), d);
  /** Words in this GM's own Foundry language (the GM's window, notifications). */
  G = (k, d = {}) => (game.i18n.has?.(k) ? game.i18n.format(k, d) : fmt(this.words[k] ?? k, d));

  // ---------------------------------------------------------------- the party in Foundry

  actorOf(pc) { const id = this.state?.actors?.[pc]; return id ? game.actors.get(id) : null; }
  pcOfActor(actorId) { return Object.entries(this.state?.actors || {}).find(([, a]) => a === actorId)?.[0] || null; }
  /** The Foundry users (players, not GMs) who own a character's actor. */
  ownersOf(pc) {
    const a = this.actorOf(pc);
    if (!a) return [];
    return [...game.users].filter((u) => !u.isGM && a.testUserPermission(u, 'OWNER')).map((u) => u.id);
  }
  gmIds() { return [...game.users].filter((u) => u.isGM).map((u) => u.id); }
  party() { return (this.T?.party || []).map((p) => ({ pc: p.id, name: p.name, owners: this.ownersOf(p.id), actorId: this.state.actors[p.id] })); }

  // ---------------------------------------------------------------- opening, resuming

  /** (The GM) opens a tavern: a module, a language, a seed, the actors who come, rules hints on or off. */
  async openTavern({ tavern = 'crooked-milestone', lang = 'en', seed = null, actors = [], system = null }) {
    const t = tavernById(tavern);
    if (!t) throw new Error(`no tavern ${tavern}`);
    if (!actors.length) throw new Error(this.G('OIZ.Error.NoParty'));
    const data = await this.load(t);
    const langs = data.content.M.languages;
    const L0 = langs.includes(lang) ? lang : langs[0];
    const docs = actors.map((id) => game.actors.get(id)).filter(Boolean);
    const bridge = bridgeState();
    let party = docs.map((a) => ({ id: a.id, name: a.name, actorId: a.id }));
    if (bridge.on) party = bridgedParty(bridge.api, docs) || party;
    const sys = system && data.gm.rules?.[system] ? system : null;
    const theSeed = String(seed || `${t.id}-${Math.random().toString(36).slice(2, 8)}`).slice(0, 64);
    const T = createTavern(data.content, data.gm, { seed: theSeed, party: party.map(({ id, name }) => ({ id, name })), lang: L0, system: sys });
    this.data = data;
    this.T = T;
    this.words = await this.wordsOf(L0);
    const title = this.title;
    const state = {
      format: STATE_FORMAT, tavern: t.id, log: T.save(), actors: Object.fromEntries(party.map((p) => [p.id, p.actorId])),
      notebooks: {}, pages: {}, heard: {}, requests: [], checks: [], recent: [], bridge: null,
    };
    this.journal = await JournalEntry.implementation.create({
      name: this.G('OIZ.GMJournal', { name: title }),
      ownership: { default: own('NONE') },
      flags: { [MODULE_ID]: { kind: 'gm', state } },
    });
    this.state = state;
    await game.settings.set(MODULE_ID, 'current', this.journal.id);
    for (const p of T.party) await this.ensureNotebook(p.id);
    // The credits, public (the module's CC BY 4.0 credit; the SRD's attribution when its hints are on)
    await this.say(cardHtml({ kind: 'notice', title, lines: this.creditLines() }), null, { kind: 'credits' });
    if (bridge.on) {
      try {
        const holding = await bridge.api.attach({ name: title, module: data.content.M, seed: theSeed, party: T.party, lang: L0, system: sys, credits: this.creditLines().join('\n') });
        this.state.bridge = { holding };
      } catch (e) { console.warn(`${MODULE_ID} | the Tabula bridge`, e); }
    }
    await this.save();
    this.changed();
    return this.journal;
  }

  /** The credits lines: the module's, then the rules' attribution word for word when hints are on. */
  creditLines() {
    const t = this.data?.tavern;
    const out = [this.tx(t?.credits) || this.title];
    const sys = this.T?.log.system && this.data.gm.rules?.[this.T.log.system];
    if (sys?.attribution) out.push(sys.attribution);
    out.push(this.L('OIZ.Credits.Engine'));
    return out;
  }

  /** Rebuilds the tavern of the world's current GM journal from its log (after a reload). */
  async resume() {
    const id = game.settings.get(MODULE_ID, 'current');
    const j = id ? game.journal.get(id) : null;
    const st = j?.flags?.[MODULE_ID]?.state;
    if (!st || st.format !== STATE_FORMAT) { this.reset(); return false; }
    const t = tavernById(st.tavern);
    if (!t) { this.reset(); return false; }
    if (!this.data || this.data.tavern.id !== t.id) this.data = await this.load(t);
    this.journal = j;
    this.state = clone(st);
    this.T = replayTavern(this.data.content, this.data.gm, this.state.log);
    this.words = await this.wordsOf(this.T.log.lang);
    this.snapshotTokens();
    this.changed();
    return true;
  }

  reset() { this.T = null; this.journal = null; this.state = null; this.changed(); }

  /** (The GM) closes the tavern: the GM journal stays as the record, nothing runs any more. */
  async closeTavern() {
    await game.settings.set(MODULE_ID, 'current', '');
    this.reset();
  }

  async save() {
    this.state.log = this.T.save();
    await this.journal.update({ [`flags.${MODULE_ID}.state`]: clone(this.state) });
  }

  changed() { globalThis.Hooks?.callAll?.(`${MODULE_ID}.changed`, this); }

  // ---------------------------------------------------------------- commands

  /** Runs one command (serialised: one at a time) and routes its words. → the runner's result. */
  dispatch(cmd, opts = {}) {
    const run = this.busy.then(() => this.run(cmd, opts));
    this.busy = run.catch(() => {});
    return run;
  }

  async run(cmd, { quiet = false, placeToken = true } = {}) {
    if (!this.T) throw new Error(this.G('OIZ.Error.NoTavern'));
    const r = this.T.dispatch(cmd);
    await this.deliver(r, cmd);
    if (r.ok && placeToken && cmd.c === 'seat' && r.data?.seat !== undefined) await this.placeToken(cmd.pc, r.data.seat);
    if (!r.ok && !quiet) ui.notifications?.warn(this.G('OIZ.Notify.NotDone', { why: r.gm?.[0] || this.G(`OIZ.Why.${r.why}`) }));
    if (r.ok) {
      const b = bridgeState();
      if (b.on && this.state.bridge?.holding) b.api.order(this.state.bridge.holding, cmd).catch((e) => console.warn(`${MODULE_ID} | the Tabula bridge`, e));
    }
    this.changed();
    return r;
  }

  /** What a command would do, on a copy of the tavern (nothing changes). */
  trial(cmd) {
    const copy = replayTavern(this.data.content, this.data.gm, this.T.save());
    return copy.dispatch(cmd);
  }

  /** Writes a result where it belongs, and saves the log. */
  async deliver(r, cmd) {
    const plan = routeResult(r, { tavern: this.title, party: this.party(), gms: this.gmIds(), L: this.L });
    if (plan.ok) {
      for (const m of plan.chat) await this.say(m.content, m.whisper, m.flags);
      const n = this.T.E?.n ?? r.data?.ledger?.n ?? this.T.evenings.at(-1)?.n ?? 0;
      if (plan.gm.length) await this.gmJournal(n, plan.gm, cmd);
      for (const [pc, lines] of Object.entries(plan.heard)) await this.appendHeard(pc, lines, n);
      for (const c of plan.checks) this.state.checks.push({ ...c, roll: dnd5eRollOf(c), at: this.T.E ? this.T.room().clock : '' });
      this.state.checks = this.state.checks.slice(-CHECKS);
      if (plan.gm.length) this.state.recent = [...this.state.recent, ...plan.gm].slice(-RECENT);
    }
    await this.save();
    await this.refreshNotebooks();
    return plan;
  }

  /** A chat message (whisper: user ids, or null for everyone). */
  async say(content, whisper, flags = {}) {
    const data = { content, speaker: { alias: this.title }, flags: { [MODULE_ID]: flags } };
    if (whisper) {
      if (!whisper.length) return null; // never let an empty list make a whisper public
      data.whisper = whisper;
    }
    return ChatMessage.implementation.create(data);
  }

  /** Appends GM lines to this evening's page of the GM journal. */
  async gmJournal(n, lines, cmd) {
    const key = String(n || 0);
    let page = this.state.pages[key] ? this.journal.pages.get(this.state.pages[key]) : null;
    const html = `<p class="oiz-cmd"><code>${escapeHtml(JSON.stringify(cmd))}</code></p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}`;
    if (!page) {
      const name = n ? this.G('OIZ.GM.EveningPage', { n }) : this.G('OIZ.GM.Between');
      [page] = await this.journal.createEmbeddedDocuments('JournalEntryPage', [{ name, type: 'text', text: { content: html, format: 1 } }]);
      this.state.pages[key] = page.id;
    } else {
      await page.update({ 'text.content': `${page.text?.content || ''}${html}` });
    }
  }

  // ---------------------------------------------------------------- notebooks (the players')

  /** The "Notebook at <tavern>" journal of a character: observed by the actor's owners only. */
  async ensureNotebook(pc) {
    const id = this.state.notebooks[pc];
    const j = id ? game.journal.get(id) : null;
    const ownership = { default: own('NONE'), ...Object.fromEntries(this.ownersOf(pc).map((u) => [u, own('OBSERVER')])) };
    if (j) {
      const same = JSON.stringify(j.ownership || {}) === JSON.stringify(ownership);
      if (!same) await j.update({ ownership }, { diff: false, recursive: false });
      return j;
    }
    const name = this.L('OIZ.Notebook.Title', { tavern: this.title, name: this.T.party.find((p) => p.id === pc)?.name || pc });
    const made = await JournalEntry.implementation.create({
      name, ownership,
      pages: [
        { name: this.L('OIZ.Notebook.Page'), type: 'text', text: { content: '', format: 1 }, sort: 100 },
        { name: this.L('OIZ.Notebook.Heard'), type: 'text', text: { content: '', format: 1 }, sort: 200 },
      ],
      flags: { [MODULE_ID]: { kind: 'notebook', pc, gmJournal: this.journal.id } },
    });
    this.state.notebooks[pc] = made.id;
    return made;
  }

  /** Rewrites every notebook from the runner (only those that changed). */
  async refreshNotebooks() {
    if (!this.T) return;
    const board = this.T.board();
    for (const p of this.T.party) {
      const j = await this.ensureNotebook(p.id);
      const you = youOf(this.T, p.id);
      const pending = this.state.requests.filter((x) => x.pc === p.id).map((x) => ({ id: x.id, text: x.text }));
      const flags = { kind: 'notebook', pc: p.id, gmJournal: this.journal.id, you, board, pending, lang: this.T.log.lang };
      const old = j.flags?.[MODULE_ID] || {};
      if (JSON.stringify(old) === JSON.stringify(flags)) continue;
      await j.update({ [`flags.${MODULE_ID}`]: flags });
      const page = j.pages.contents.find((x) => x.sort === 100) || j.pages.contents[0];
      if (page) await page.update({ 'text.content': notebookHtml(you, board, this.L) });
    }
  }

  async appendHeard(pc, lines, n) {
    const j = await this.ensureNotebook(pc);
    const page = j.pages.contents.find((x) => x.sort === 200) || j.pages.contents[1];
    if (!page) return;
    this.state.heard ??= {};
    const last = this.state.heard[pc];
    this.state.heard[pc] = n;
    await page.update({ 'text.content': `${page.text?.content || ''}${heardHtml(lines, last === n ? null : n, this.L)}` });
  }

  // ---------------------------------------------------------------- players' requests

  /** Tells one player something (a whisper to them only). */
  async tellUser(userId, line) {
    return this.say(cardHtml({ kind: 'notice', title: this.title, lines: [line] }), [userId], { kind: 'notice' });
  }

  /**
   * (The runner) a player's request from their window or their token: held for the GM when it is
   * for a character the player owns and the runner would do it; else the player is told why.
   */
  async request({ user, pc, cmd, revert = null }) {
    if (!this.T) return null;
    const u = game.users.get(user);
    if (!u || u.isGM) return null;
    if (!this.ownersOf(pc).includes(user)) { await this.tellUser(user, this.L('OIZ.Why.notYours')); return null; }
    const c = playerCommand(cmd, pc);
    if (!c) { await this.tellUser(user, this.L('OIZ.Why.notAllowed')); return null; }
    const t = this.trial(c);
    if (!t.ok) {
      await this.tellUser(user, this.L('OIZ.Notify.Refused', { why: this.L(`OIZ.Why.${t.why}`) }));
      if (revert) await this.revertToken(revert);
      return null;
    }
    const text = describeRequest(c, { you: youOf(this.T, pc), board: this.T.board(), party: this.party(), L: this.L });
    const req = { id: requestId(), user, userName: u.name, pc, cmd: c, text, at: new Date().toISOString(), ...(revert ? { revert } : {}) };
    this.state.requests = [...this.state.requests.filter((x) => !(x.pc === pc && x.cmd.c === c.c && c.c === 'seat')), req].slice(-50);
    await this.save();
    await this.refreshNotebooks();
    ui.notifications?.info(this.G('OIZ.Notify.Request', { who: u.name, text }));
    this.changed();
    return req;
  }

  /** (The GM) accepts or refuses a held request. */
  async decide(id, yes) {
    const req = this.state.requests.find((x) => x.id === id);
    if (!req) return null;
    this.state.requests = this.state.requests.filter((x) => x.id !== id);
    let r = null;
    if (yes) {
      r = await this.dispatch(req.cmd, { quiet: true, placeToken: !req.revert });
      if (!r.ok) {
        await this.tellUser(req.user, this.L('OIZ.Notify.Refused', { why: this.L(`OIZ.Why.${r.why}`) }));
        if (req.revert) await this.revertToken(req.revert);
      }
    } else {
      await this.save();
      await this.refreshNotebooks();
      await this.tellUser(req.user, this.L('OIZ.Notify.Declined', { text: req.text }));
      if (req.revert) await this.revertToken(req.revert);
      this.changed();
    }
    return r;
  }

  // ---------------------------------------------------------------- tokens on seats

  /** Remembers where every token on a scene with seats is, to put one back after a refused move. */
  snapshotTokens() {
    for (const s of game.scenes ?? []) {
      if (!spotsOfScene(s).length) continue;
      for (const t of s.tokens?.contents ?? s.tokens ?? []) this.pos.set(t.id, { x: t.x, y: t.y });
    }
  }

  /** (The runner) a token moved: onto a seat's spot, or off it. */
  async onTokenMoved(doc, change, options = {}, userId) {
    if (!this.T || !('x' in change || 'y' in change)) return null;
    const prev = this.pos.get(doc.id) || null;
    this.pos.set(doc.id, { x: doc.x, y: doc.y });
    if (options?.[MODULE_ID]) return null; // our own placing or putting back
    const scene = doc.parent;
    const spots = spotsOfScene(scene);
    if (!spots.length || !this.T.E) return null;
    const gridPx = scene.grid?.size ?? 100;
    const to = seatAt(spots, tokenCentre(doc, gridPx));
    const pc = this.pcOfActor(doc.actorId);
    const who = pc ? null : (doc.actor?.flags?.[MODULE_ID]?.who ?? doc.flags?.[MODULE_ID]?.who ?? null);
    let from = null;
    if (pc) from = this.T.E.pcs[pc]?.seat ?? null;
    else if (who) from = this.T.gmView().inRoom?.find((x) => x.who === who)?.seat ?? null;
    const byGM = !!game.users.get(userId)?.isGM;
    const cmd = commandForMove({ pc, who, from, to, byGM });
    if (!cmd) return null;
    const revert = prev ? { token: doc.id, scene: scene.id, x: prev.x, y: prev.y } : null;
    if (byGM) {
      const r = await this.dispatch(cmd, { placeToken: false });
      if (!r.ok && revert) await this.revertToken(revert);
      return r;
    }
    return this.request({ user: userId, pc, cmd, revert });
  }

  async revertToken({ token, scene, x, y }) {
    const t = game.scenes.get(scene)?.tokens.get(token);
    if (!t) return;
    this.pos.set(token, { x, y });
    await t.update({ x, y }, { animate: false, [MODULE_ID]: { revert: true } });
  }

  /** Puts a character's token on their seat's spot (a seat given from the window, not by a token). */
  async placeToken(pc, seat) {
    const actorId = this.state.actors[pc];
    for (const s of game.scenes ?? []) {
      const spots = spotsOfScene(s);
      if (!spots.length) continue;
      const gridPx = s.grid?.size ?? 100;
      for (const t of s.tokens?.contents ?? []) {
        if (t.actorId !== actorId) continue;
        if (seat === null) continue; // standing: the token stays where it is
        const at = tokenAtSeat(spots, seat, t, gridPx);
        if (!at || (at.x === t.x && at.y === t.y)) continue;
        this.pos.set(t.id, at);
        await t.update(at, { [MODULE_ID]: { placed: true } });
      }
    }
  }

  // ---------------------------------------------------------------- the GM's window

  /** (The GM) asks a player to roll an optional check (dnd5e): a card with a Roll button, no DC, no reveal. */
  async askRoll(i, pc) {
    const c = this.state.checks[i];
    const a = this.actorOf(pc);
    if (!c?.roll || !a) return null;
    const name = this.T.party.find((p) => p.id === pc)?.name || a.name;
    const owners = this.ownersOf(pc);
    const body = `<p><button type="button" class="oiz-roll" data-oiz-roll="${escapeHtml(c.roll.kind)}" data-key="${escapeHtml(c.roll.key)}" data-actor="${escapeHtml(a.id)}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(this.L('OIZ.Roll.Button', { check: c.label }))}</button></p>`;
    return this.say(cardHtml({ kind: 'roll', title: this.title, lines: [this.L('OIZ.Roll.Asked', { name, check: c.label })], body }), owners.length ? owners : this.gmIds(), { kind: 'roll', pc });
  }

  /** What the GM's window shows. */
  context() {
    if (!this.T) return null;
    return gmContext(this.T, {
      requests: this.state.requests, checks: this.state.checks, recent: this.state.recent.slice().reverse(),
      canRoll: canAskRolls(game.system?.id, this.T.log.system), party: this.party(), L: this.G,
    });
  }

  /** The venue's ofm-scene/1 description (for ofm-map-canvas, or another importer). */
  venue() {
    if (!this.data?.plan) return null;
    return venueScene({ content: this.data.content, gm: this.data.gm, plan: this.data.plan, lang: this.T?.log.lang });
  }
}

/** The socket messages the runner takes: a player's request, another GM's command. */
export async function onSocket(host, m) {
  if (!m || typeof m !== 'object' || !TavernHost.isRunner()) return null;
  if (m.t === 'request') return host.request({ user: m.user, pc: m.pc, cmd: m.cmd });
  if (m.t === 'gm-cmd' && game.users.get(m.user)?.isGM) return host.dispatch(m.cmd);
  if (m.t === 'gm-decide' && game.users.get(m.user)?.isGM) return host.decide(m.id, !!m.yes);
  if (m.t === 'gm-roll' && game.users.get(m.user)?.isGM) return host.askRoll(m.i, m.pc);
  return null;
}

export { CHANNEL };
