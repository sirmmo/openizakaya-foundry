// A fake Foundry, enough for the module's GM side (scripts/host.mjs) and the player's window data to
// run in Node: one world (users, actors, journals, scenes with regions and tokens, chat messages,
// world settings) and the globals the code touches (game, CONST, Hooks, ChatMessage, JournalEntry,
// Folder, Actor, ui, foundry). Not Foundry: it checks what we send and who may read it, as
// Foundry's ownership and whisper rules say, not what Foundry draws. As ofm-map-canvas's
// test/fake-foundry.mjs, with a player's view added (readableBy).
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flatten, fmt } from '../scripts/words.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const LEVELS = { INHERIT: -1, NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 };

const clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));

/** Foundry's update semantics, enough of them: dotted keys set a path; objects merge (recursive). */
function applyUpdate(target, data, { recursive = true } = {}) {
  for (const [k, v] of Object.entries(data)) {
    if (k.includes('.')) {
      const parts = k.split('.');
      let o = target;
      for (const p of parts.slice(0, -1)) o = o[p] ??= {};
      o[parts.at(-1)] = clone(v);
    } else if (recursive && v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      applyUpdate(target[k], v);
    } else target[k] = clone(v);
  }
}

class Collection extends Array {
  get(id) { return this.find((d) => d.id === id) ?? undefined; }
  get contents() { return [...this]; }
  has(id) { return this.some((d) => d.id === id); }
}

export function installFakeFoundry({ lang = 'en', systemId = 'dnd5e', systemVersion = '5.1.0' } = {}) {
  const log = [];
  let n = 0;
  const id = (p) => `${p}${String(++n).padStart(16 - p.length, '0')}`.slice(0, 16);
  const hooks = new Map();
  const words = flatten(JSON.parse(readFileSync(join(ROOT, `languages/${lang}.json`), 'utf8')));

  const users = new Collection();
  const actors = new Collection();
  const journal = new Collection();
  const scenes = new Collection();
  const messages = new Collection();
  const folders = new Collection();
  const settings = new Map();
  const sockets = [];

  const permOf = (doc, user) => {
    if (user.isGM) return LEVELS.OWNER;
    const o = doc.ownership || {};
    const v = o[user.id] ?? o.default ?? LEVELS.NONE;
    return v === LEVELS.INHERIT ? (doc.parent ? permOf(doc.parent, user) : LEVELS.NONE) : v;
  };
  const docBase = (kind, data, parent = null) => {
    const d = { id: data._id || id(kind), ...clone(data), parent, documentName: kind };
    delete d._id;
    d.flags ??= {};
    d.getFlag = (scope, key) => d.flags?.[scope]?.[key];
    d.setFlag = async (scope, key, v) => d.update({ [`flags.${scope}.${key}`]: v });
    d.testUserPermission = (user, level) => permOf(d, user) >= (typeof level === 'string' ? LEVELS[level] : level);
    Object.defineProperty(d, 'isOwner', { get: () => d.testUserPermission(globalThis.game.user, 'OWNER') });
    return d;
  };

  const makePage = (data, parent) => {
    const p = docBase('JournalEntryPage', { ownership: { default: LEVELS.INHERIT }, ...data }, parent);
    p.update = async (u) => { log.push(['JournalEntryPage.update', parent.id, p.id, clone(u)]); applyUpdate(p, u); return p; };
    return p;
  };
  const makeJournal = (data) => {
    const j = docBase('JournalEntry', data);
    const pages = new Collection(...(data.pages || []).map((x) => makePage(x, j)));
    j.pages = pages;
    j.update = async (u, opts = {}) => { log.push(['JournalEntry.update', j.id, clone(u)]); applyUpdate(j, u, opts); fire('updateJournalEntry', j, u, opts, globalThis.game.user.id); return j; };
    j.createEmbeddedDocuments = async (type, docs) => { log.push(['JournalEntry.createPages', j.id, clone(docs)]); const made = docs.map((x) => makePage(x, j)); pages.push(...made); return made; };
    return j;
  };
  const makeActor = (data) => {
    const a = docBase('Actor', { ownership: { default: LEVELS.NONE }, ...data });
    Object.defineProperty(a, 'hasPlayerOwner', { get: () => users.some((u) => !u.isGM && a.testUserPermission(u, 'OWNER')) });
    a.rolls = [];
    a.rollSkill = async (cfg) => { a.rolls.push(['skill', clone(cfg)]); return { total: 15 }; };
    a.rollAbilityCheck = async (cfg) => { a.rolls.push(['ability', clone(cfg)]); return { total: 12 }; };
    return a;
  };
  const makeToken = (data, scene) => {
    const t = docBase('Token', { width: 1, height: 1, ...data }, scene);
    Object.defineProperty(t, 'actor', { get: () => actors.get(t.actorId) ?? null });
    t.update = async (u, opts = {}) => {
      log.push(['Token.update', t.id, clone(u), clone(opts)]);
      const change = clone(u);
      applyUpdate(t, u);
      await fireAsync('updateToken', t, change, opts, globalThis.game.user.id);
      return t;
    };
    return t;
  };
  const makeScene = (data) => {
    const s = docBase('Scene', data);
    s.grid = { size: 100, ...(data.grid || {}) };
    s.regions = new Collection(...(data.regions || []).map((r) => docBase('Region', r, s)));
    s.tokens = new Collection(...(data.tokens || []).map((t) => makeToken(t, s)));
    return s;
  };

  function fire(name, ...args) { for (const fn of hooks.get(name) || []) { try { fn(...args); } catch (e) { log.push(['hook-error', name, e.message]); } } }
  async function fireAsync(name, ...args) { for (const fn of hooks.get(name) || []) await fn(...args); }

  globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: LEVELS, REGION_VISIBILITY: { LAYER: 0, GAMEMASTER: 1, ALWAYS: 2 }, TOKEN_DISPLAY_MODES: { OWNER: 40 } };
  globalThis.Hooks = {
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); return fn; },
    once(name, fn) { return this.on(name, fn); },
    off(name, fn) { hooks.set(name, (hooks.get(name) || []).filter((f) => f !== fn)); },
    callAll(name, ...args) { log.push(['hook', name]); fire(name, ...args); return true; },
  };
  globalThis.ChatMessage = { implementation: { async create(d) { const m = docBase('ChatMessage', d); m.author = globalThis.game.user.id; messages.push(m); log.push(['ChatMessage.create', clone(d)]); return m; } } };
  globalThis.JournalEntry = { implementation: { async create(d) { const j = makeJournal(d); journal.push(j); log.push(['JournalEntry.create', clone(d)]); return j; } } };
  globalThis.Folder = { implementation: { async create(d) { const f = docBase('Folder', d); folders.push(f); return f; } } };
  globalThis.Actor = { implementation: { async createDocuments(list, opts) { const made = list.map((d) => makeActor(d)); actors.push(...made); log.push(['Actor.createDocuments', clone(list), clone(opts)]); return made; } } };
  const notes = [];
  globalThis.ui = { notifications: { info: (m) => notes.push(['info', m]), warn: (m) => notes.push(['warn', m]), error: (m) => notes.push(['error', m]) } };
  globalThis.foundry = { utils: { randomID: (k = 16) => id('r').slice(0, k) } };

  const game = {
    user: null,
    users,
    actors,
    journal,
    scenes,
    messages,
    folders,
    documentTypes: { Actor: ['base', 'character', 'npc', 'vehicle'] },
    system: { id: systemId, version: systemVersion },
    modules: new Map(),
    i18n: {
      lang,
      has: (k) => k in words,
      localize: (k) => words[k] ?? k,
      format: (k, d) => fmt(words[k] ?? k, d),
    },
    settings: {
      register(mod, key, cfg) { settings.set(`${mod}.${key}`, clone(cfg.default)); },
      get(mod, key) { const k = `${mod}.${key}`; if (!settings.has(k)) throw new Error(`setting ${k} is not registered`); return clone(settings.get(k)); },
      async set(mod, key, v) { settings.set(`${mod}.${key}`, clone(v)); log.push(['setting', `${mod}.${key}`, clone(v)]); return v; },
    },
    socket: { emit: (ch, m) => sockets.push([ch, clone(m)]), on: () => {} },
  };
  Object.defineProperty(users, 'activeGM', { get: () => users.filter((u) => u.isGM && u.active).sort((a, b) => (a.id < b.id ? -1 : 1))[0] ?? null });
  globalThis.game = game;

  const world = {
    log, notes, sockets, settings, hooks, game,
    addUser({ name, isGM = false, active = true }) { const u = { id: id('User'), name, isGM, active }; users.push(u); return u; },
    addActor(data) { const a = makeActor(data); actors.push(a); return a; },
    addScene(data) { const s = makeScene(data); scenes.push(s); return s; },
    as(user) { game.user = user; return user; },
    /** Everything a user's client may read, as Foundry's rules say: visible chat, the journals and actors they observe (with their flags), every world setting. */
    readableBy(user) {
      const chat = messages.filter((m) => !m.whisper?.length || m.whisper.includes(user.id) || user.isGM);
      const docs = [...journal, ...actors, ...scenes].filter((d) => d.testUserPermission(user, 'LIMITED'));
      const pages = journal.flatMap((j) => j.pages.filter((p) => p.testUserPermission(user, 'LIMITED')));
      const strip = (d) => JSON.stringify(d, (k, v) => (k === 'parent' ? undefined : v));
      return {
        chat, docs, pages,
        text: [...chat.map((m) => m.content), ...docs.map(strip), ...pages.map(strip), JSON.stringify([...settings.entries()])].join('\n'),
      };
    },
  };
  return world;
}

/** The vendored tavern from disk, for TavernHost({ load }) and the build. */
export function diskLoader(loadTavern) {
  return (t) => {
    const base = join(ROOT, 'vendor/openizakaya/modules', t.dir);
    return loadTavern(t, { read: async (p) => JSON.parse(readFileSync(join(base, p), 'utf8')), readText: async (p) => { try { return readFileSync(join(base, p), 'utf8'); } catch { return ''; } } });
  };
}
export const diskWords = async (lang) => flatten(JSON.parse(readFileSync(join(ROOT, `languages/${lang}.json`), 'utf8')));
