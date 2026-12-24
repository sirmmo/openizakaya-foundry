// The windows' templates render with the contexts the module gives them (Handlebars, as Foundry
// does): the opening form, an evening in play, a player's window; no "undefined", "[object …]",
// "NaN" or untranslated key in what they show. OIZ_SHOTS=<dir> also writes the pages, for screenshots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Handlebars from 'handlebars';
import { ROOT } from './fake-foundry.mjs';
import { setup, playEvening, MODULE_ID } from './helpers.mjs';
import { gmWindowContext } from '../scripts/window-context.mjs';
import { notebooksOf, playerContext } from '../scripts/player.mjs';
import { flatten, fmt } from '../scripts/words.mjs';

function renderer(lang) {
  const words = flatten(JSON.parse(readFileSync(join(ROOT, `languages/${lang}.json`), 'utf8')));
  const H = Handlebars.create();
  H.registerHelper('localize', (k, opts) => fmt(words[k] ?? k, opts?.hash || {}));
  return (name, ctx) => H.compile(readFileSync(join(ROOT, `templates/${name}`), 'utf8'))(ctx);
}

function clean(html, what) {
  const text = html.replace(/<[^>]+>/g, ' ');
  for (const bad of ['undefined', '[object', 'NaN', 'OIZ.']) assert.ok(!text.includes(bad), `${what}: "${bad}" in ${text.slice(Math.max(0, text.indexOf(bad) - 80), text.indexOf(bad) + 40)}`);
  // every data-cmd is JSON
  for (const m of html.matchAll(/data-cmd='([^']*)'/g)) JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&'));
}

const shots = process.env.OIZ_SHOTS;
const page = (body, dark) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${join(ROOT, 'styles/openizakaya.css')}"><style>body{margin:0;font-family:Signika,Arial,sans-serif;background:${dark ? '#111' : '#ccc'}} .w{width:600px;height:auto;margin:10px} .w .oiz{height:auto}</style></head><body class="${dark ? 'theme-dark' : 'theme-light'}"><div class="w oiz-app">${body}</div></body></html>`;
const save = (name, html) => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.html`), page(html, false)); writeFileSync(join(shots, `${name}-dark.html`), page(html, true)); };

for (const lang of ['en', 'it']) {
  test(`the GM's window and a player's (${lang})`, async () => {
    const R = renderer(lang);
    const S = await setup({ lang, open: false });
    const { w, host, gm, p1, ada } = S;
    w.game.packs = new Map([[`${MODULE_ID}.taverns`, {}]]);
    // the opening form
    const form = R('gm.hbs', gmWindowContext({ host, isRunner: true, activeGM: gm }));
    clean(form, 'opening form');
    assert.match(form, /name="actor" value=/);
    save(`gm-open-${lang}`, form);
    // an evening in play: one played, the next one open, some talk going on
    await host.openTavern({ tavern: 'crooked-milestone', lang, seed: 'wendle-1', actors: [ada.id, S.ben.id], system: 'srd-5.2.1' });
    await playEvening(host);
    await host.dispatch({ c: 'open' });
    await host.dispatch({ c: 'seat', pc: host.T.party[0].id, area: 'hearth' });
    await host.dispatch({ c: 'seat', pc: host.T.party[1].id, area: 'gallery' });
    for (let i = 0; i < 4; i++) await host.dispatch({ c: 'advance', to: 'next' });
    await host.request({ user: p1.id, pc: host.pcOfActor(ada.id), cmd: { c: 'serve', item: 'ale', option: 'cask' } });
    const ctx = gmWindowContext({ host, isRunner: true, activeGM: gm });
    const gmHtml = R('gm.hbs', ctx);
    clean(gmHtml, 'evening');
    assert.match(gmHtml, /data-action="accept"/);
    assert.match(gmHtml, /Do it|Fallo/);
    save(`gm-evening-${lang}`, gmHtml);
    // not the active GM: a notice, the same view
    assert.match(R('gm.hbs', gmWindowContext({ host, isRunner: false, activeGM: gm })), /Gamemaster/);
    // the player's window
    const books = notebooksOf(w.game.journal, { gmJournal: host.journal.id, canRead: (j) => j.testUserPermission(p1, 'OBSERVER') });
    const pHtml = R('player.hbs', playerContext(books));
    clean(pHtml, 'player');
    assert.match(pHtml, /data-action="order"/);
    assert.ok(!pHtml.includes(host.T.log.seed));
    save(`player-${lang}`, pHtml);
    clean(R('player.hbs', playerContext([])), 'player, no tavern');
  });
}
