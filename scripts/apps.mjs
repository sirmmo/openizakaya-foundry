// The two windows (ApplicationV2): the GM's Tavern window and a player's small window. The classes
// are made on first use, inside Foundry (scripts/main.mjs), so the pure modules stay testable in Node.
import { MODULE_ID, CHANNEL, TAVERNS } from './const.mjs';
import { playerContext } from './player.mjs';

let classes = null;
const T = (p) => `modules/${MODULE_ID}/templates/${p}`;
export const TEMPLATES = [T('gm.hbs'), T('player.hbs')];

/** The window classes (made once). `api`: the module's runtime (main.mjs). */
export function appClasses(api) {
  if (classes) return classes;
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
  const Base = HandlebarsApplicationMixin(ApplicationV2);
  const val = (root, sel) => root.querySelector(sel)?.value ?? '';

  class TavernWindow extends Base {
    static DEFAULT_OPTIONS = {
      id: 'openizakaya-gm', classes: ['oiz-app'], tag: 'div',
      window: { title: 'OIZ.GM.Title', icon: 'fa-solid fa-mug-hot', resizable: true },
      position: { width: 600, height: 760 },
      actions: {
        openTavern: TavernWindow.#openTavern,
        cmd: TavernWindow.#cmd,
        closeEvening: TavernWindow.#closeEvening,
        closeTavern: TavernWindow.#closeTavern,
        accept: TavernWindow.#accept,
        refuse: TavernWindow.#refuse,
        askRoll: TavernWindow.#askRoll,
        importAdventure: TavernWindow.#importAdventure,
        addCast: TavernWindow.#addCast,
        credits: TavernWindow.#credits,
      },
    };
    static PARTS = { main: { template: T('gm.hbs'), scrollable: ['.oiz-scroll'] } };

    async _prepareContext() { return api.gmContext(); }

    static async #openTavern() {
      const el = this.element;
      const actors = [...el.querySelectorAll('input[name="actor"]:checked')].map((x) => x.value);
      const system = el.querySelector('input[name="system"]')?.checked ? 'srd-5.2.1' : null;
      await api.openTavern({ tavern: val(el, 'select[name="tavern"]'), lang: val(el, 'select[name="lang"]'), seed: val(el, 'input[name="seed"]').trim(), actors, system });
    }
    static async #cmd(event, target) {
      const cmd = JSON.parse(target.dataset.cmd);
      if (cmd.c === 'decide' && target.dataset.note === 'ask') {
        cmd.note = (await foundry.applications.api.DialogV2.prompt({ window: { title: game.i18n.localize('OIZ.GM.DecideNote') }, content: '<input type="text" name="note" autofocus>', ok: { callback: (_e, b) => b.form.elements.note.value } }).catch(() => '')) || undefined;
      }
      await api.act(cmd);
    }
    static async #closeEvening() {
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: game.i18n.localize('OIZ.GM.CloseEvening') }, content: `<p>${game.i18n.localize('OIZ.GM.CloseEveningSure')}</p>` });
      if (ok) await api.act({ c: 'close' });
    }
    static async #closeTavern() {
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: game.i18n.localize('OIZ.GM.CloseTavern') }, content: `<p>${game.i18n.localize('OIZ.GM.CloseTavernSure')}</p>` });
      if (ok) await api.closeTavern();
    }
    static async #accept(event, target) { await api.decide(target.dataset.id, true); }
    static async #refuse(event, target) { await api.decide(target.dataset.id, false); }
    static async #askRoll(event, target) { await api.askRoll(Number(target.dataset.i), target.dataset.pc); }
    static async #importAdventure(event, target) { await api.importAdventure(target.dataset.lang || null); }
    static async #addCast() { await api.addCast(); }
    static async #credits() { await api.postCredits(); }
  }

  class NotebookWindow extends Base {
    static DEFAULT_OPTIONS = {
      id: 'openizakaya-player', classes: ['oiz-app'], tag: 'div',
      window: { title: 'OIZ.Player.Title', icon: 'fa-solid fa-book-open', resizable: true },
      position: { width: 420, height: 640 },
      actions: {
        send: NotebookWindow.#send,
        pick: NotebookWindow.#pick,
        tell: NotebookWindow.#tell,
        order: NotebookWindow.#order,
        sit: NotebookWindow.#sit,
      },
    };
    static PARTS = { main: { template: T('player.hbs'), scrollable: ['.oiz-scroll'] } };
    pc = null;

    async _prepareContext() { return playerContext(api.notebooks(), this.pc, (k, d) => game.i18n.format(k, d)); }

    /** A request with its command in data-cmd (listen, ask, join, pay, stand). */
    static async #send(event, target) { await api.request(target.dataset.pc, JSON.parse(target.dataset.cmd)); }
    static async #pick(event, target) { this.pc = target.value || target.dataset.pc; this.render(); }
    static async #tell(event, target) {
      const box = target.closest('[data-pc]');
      await api.request(box.dataset.pc, { c: 'tell', to: val(box, 'select[name="to"]'), note: val(box, 'select[name="note"]') });
    }
    static async #order(event, target) {
      const box = target.closest('[data-pc]');
      const [item, option] = val(box, 'select[name="item"]').split('|');
      await api.request(box.dataset.pc, { c: 'serve', item, ...(option ? { option } : {}) });
    }
    static async #sit(event, target) {
      const box = target.closest('[data-pc]');
      const area = val(box, 'select[name="area"]');
      await api.request(box.dataset.pc, area ? { c: 'seat', area } : { c: 'seat', seat: null });
    }
  }

  classes = { TavernWindow, NotebookWindow };
  return classes;
}

export { CHANNEL, TAVERNS };
