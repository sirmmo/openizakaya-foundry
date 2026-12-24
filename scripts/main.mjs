// OpenIzakaya: Tavern Evenings — a tavern evening with an underlying story, in Foundry VTT.
// The active GM's client runs OpenIzakaya's GM runner (scripts/host.mjs, imported on GM clients
// only); players see the table's words in the chat, their own in whispers and in their notebook
// journal, and ask for what their characters do from a small window or by moving their token
// onto a seat. See the README.
import { MODULE_ID, CHANNEL, TAVERNS } from './const.mjs';
import { appClasses, TEMPLATES } from './apps.mjs';
import { notebooksOf } from './player.mjs';
import { rollCheck } from './checks.mjs';
import { ensureCast } from './cast.mjs';
import { gmWindowContext } from './window-context.mjs';

let host = null; // the GM side (TavernHost), on GM clients only
let hostMod = null;
let gmWin = null;
let playerWin = null;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const runner = () => (hostMod ? hostMod.TavernHost.isRunner() : false);
const activeGM = () => game.users.activeGM ?? [...game.users].find((u) => u.isGM && u.active) ?? null;

/** The module's runtime, also game.modules.get('openizakaya').api. */
const api = {
  get host() { return host; },

  // ------------------------------------------------ windows
  openWindow() {
    const { TavernWindow, NotebookWindow } = appClasses(api);
    if (game.user.isGM) { gmWin ??= new TavernWindow(); return gmWin.render({ force: true }); }
    playerWin ??= new NotebookWindow();
    return playerWin.render({ force: true });
  },
  rerender() {
    if (gmWin?.rendered) gmWin.render();
    if (playerWin?.rendered) playerWin.render();
  },

  // ------------------------------------------------ the GM's
  gmContext() { return gmWindowContext({ host, isRunner: runner(), activeGM: activeGM() }); },
  async openTavern(opts) {
    if (!runner()) return ui.notifications.warn(L('OIZ.GM.RunsOn', { name: activeGM()?.name || '—' }));
    try { await host.openTavern(opts); } catch (e) { console.error(MODULE_ID, e); ui.notifications.error(e.message); }
    return api.rerender();
  },
  /** A runner command from a GM's window: run here (the active GM), or sent to the active GM. */
  async act(cmd) {
    if (runner()) return host.dispatch(cmd);
    game.socket.emit(CHANNEL, { t: 'gm-cmd', user: game.user.id, cmd });
    return null;
  },
  async decide(id, yes) {
    if (runner()) return host.decide(id, yes);
    game.socket.emit(CHANNEL, { t: 'gm-decide', user: game.user.id, id, yes });
    return null;
  },
  async askRoll(i, pc) {
    if (runner()) return host.askRoll(i, pc);
    game.socket.emit(CHANNEL, { t: 'gm-roll', user: game.user.id, i, pc });
    return null;
  },
  async closeTavern() { if (runner()) await host.closeTavern(); api.rerender(); },
  async postCredits() {
    if (!runner() || !host.open) return null;
    const { cardHtml } = await import('./routing.mjs');
    return host.say(cardHtml({ kind: 'notice', title: host.title, lines: host.creditLines() }), null, { kind: 'credits' });
  },
  /** Opens the compendium's adventure (in this language) in Foundry's importer; the cast follows on import. */
  async importAdventure(lang = null) {
    const pack = game.packs.get(`${MODULE_ID}.taverns`);
    if (!pack) return ui.notifications.warn(L('OIZ.GM.NoPack'));
    const want = lang || (game.i18n.lang === 'it' ? 'it' : 'en');
    const docs = await pack.getDocuments();
    const adv = docs.find((d) => d.flags?.[MODULE_ID]?.lang === want) || docs[0];
    return adv?.sheet.render(true);
  },
  async addCast() {
    const pack = game.packs.get(`${MODULE_ID}.taverns`);
    if (!pack) return [];
    const want = host?.open ? host.T.log.lang : (game.i18n.lang === 'it' ? 'it' : 'en');
    const adv = (await pack.getDocuments()).find((d) => d.flags?.[MODULE_ID]?.lang === want);
    const made = await ensureCast(adv);
    ui.notifications.info(L('OIZ.GM.CastMade', { n: made.length }));
    return made;
  },
  /** Adds a tavern module shipped by another package (see the README). */
  registerTavern(t) { TAVERNS.push({ id: t.id, base: t.base, title: t.title || { en: t.id }, credits: t.credits || null }); },
  /** The venue's ofm-scene/1 description (for ofm-map-canvas, or another importer). */
  venue() { return host?.venue() || null; },

  // ------------------------------------------------ the player's
  notebooks() {
    const gmJournal = game.settings.get(MODULE_ID, 'current');
    return notebooksOf(game.journal.contents ?? [...game.journal], { gmJournal, moduleId: MODULE_ID, canRead: (j) => j.testUserPermission(game.user, 'OBSERVER') });
  },
  /** (A player) asks the GM for something their character does. */
  async request(pc, cmd) {
    if (!activeGM()) return ui.notifications.warn(L('OIZ.Notify.NoGM'));
    game.socket.emit(CHANNEL, { t: 'request', user: game.user.id, pc, cmd });
    return ui.notifications.info(L('OIZ.Notify.Sent'));
  },
};

Hooks.once('init', () => {
  game.settings.register(MODULE_ID, 'current', { scope: 'world', config: false, type: String, default: '' });
  const load = foundry.applications?.handlebars?.loadTemplates ?? globalThis.loadTemplates;
  load(TEMPLATES);
});

Hooks.once('ready', async () => {
  game.modules.get(MODULE_ID).api = api;
  if (game.user.isGM) {
    hostMod = await import('./host.mjs');
    host = new hostMod.TavernHost();
    try { await host.resume(); } catch (e) { console.error(`${MODULE_ID} | resuming the tavern`, e); }
    game.socket.on(CHANNEL, (m) => hostMod.onSocket(host, m).catch((e) => console.warn(`${MODULE_ID} | a request`, e)));
    Hooks.on('updateToken', (doc, change, options, userId) => {
      if (runner()) host.onTokenMoved(doc, change, options, userId).catch((e) => console.warn(`${MODULE_ID} | a token`, e));
    });
    Hooks.on('createToken', (doc) => host.pos.set(doc.id, { x: doc.x, y: doc.y }));
  }
  // The GM journal changed on another GM's client: follow it here.
  Hooks.on('updateJournalEntry', (j) => {
    const f = j.flags?.[MODULE_ID];
    if (f?.kind === 'gm' && game.user.isGM && !runner() && j.id === game.settings.get(MODULE_ID, 'current')) host?.resume().then(() => api.rerender());
    if (f?.kind === 'notebook') api.rerender();
  });
  Hooks.on('updateSetting', (s) => { if (s.key === `${MODULE_ID}.current`) { if (game.user.isGM && !runner()) host?.resume(); api.rerender(); } });
});

Hooks.on(`${MODULE_ID}.changed`, () => api.rerender());

// The mug in the token controls (v13: controls are an object, tools a record).
Hooks.on('getSceneControlButtons', (controls) => {
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools[MODULE_ID] = { name: MODULE_ID, title: game.user.isGM ? 'OIZ.GM.Title' : 'OIZ.Player.Title', icon: 'fa-solid fa-mug-hot', order: Object.keys(tokens.tools).length, button: true, visible: true, onChange: () => api.openWindow() };
});

// /tavern in the chat opens the window.
Hooks.on('chatMessage', (log, text) => {
  if (!/^\/tavern\b/i.test(String(text || '').trim())) return true;
  api.openWindow();
  return false;
});

// The cast of an imported tavern, as actors of this world's system.
Hooks.on('importAdventure', (adventure) => {
  if (game.user.isGM && adventure?.flags?.[MODULE_ID]?.cast) ensureCast(adventure).catch((e) => console.warn(`${MODULE_ID} | the cast`, e));
});

// The Roll button of a check the GM asked for (dnd5e): only the character's owner can roll it.
Hooks.on('renderChatMessageHTML', (message, html) => {
  for (const b of html.querySelectorAll('[data-oiz-roll]')) {
    const actor = game.actors.get(b.dataset.actor);
    if (!actor?.isOwner) { b.disabled = true; continue; }
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      rollCheck(actor, { kind: b.dataset.oizRoll, key: b.dataset.key }, game.system.version).catch((e) => ui.notifications.error(e.message));
    });
  }
});

export { api };
