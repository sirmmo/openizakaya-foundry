// A tavern module as a Foundry Adventure document (the compendium "OpenIzakaya: Taverns"), one per
// language. Pure: tools/build-adventure.mjs calls it with the vendored module and writes the
// compendium's source (packs/_source/), which @foundryvtt/foundryvtt-cli compiles to LevelDB.
//
// What is in it:
//   * the venue scene, from the module's floor plan (data/scene.json → ofm-scene/1, the export
//     OpenIzakaya and ofm-map-canvas share): a drawn background (venueSvg, an SVG made here: no
//     bought art), walls, doors, windows, lights, and every seat as a Region (scripts/seats.mjs);
//   * journals: the credits and the board for everyone; the GM's overview and one GM journal
//     per evening, with ownership NONE for players;
//   * the cast (the regulars and the keeper), system-neutral, in the Adventure's flags: the
//     module makes them actors of the world's own system when the adventure is imported
//     (scripts/cast.mjs), since an Actor's type is the system's and no type fits every system.
import { MODULE_ID, OWNERSHIP } from './const.mjs';
import { seatRegions, spotToPixels } from './seats.mjs';
import { escapeHtml } from './routing.mjs';

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** A stable 16-character document id for a key (the same key, the same id, in every build). */
export function stableId(key) {
  let h1 = 0xdeadbeef ^ key.length, h2 = 0x41c6ce57 ^ key.length;
  const out = [];
  for (let round = 0; out.length < 16; round++) {
    for (let i = 0; i < key.length; i++) {
      const c = key.charCodeAt(i) + round * 131;
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    let n = (h2 >>> 0) * 4294967296 + (h1 >>> 0);
    for (let k = 0; k < 8 && out.length < 16; k++) { out.push(B62[n % 62]); n = Math.floor(n / 62); }
  }
  return out.join('');
}

/** Wall kinds as Foundry walls (ofm-map-canvas's scene-data.mjs, Foundry v11+ values). */
const S = { NONE: 0, LIMITED: 10, NORMAL: 20 }, M = { NONE: 0, NORMAL: 20 }, D = { NONE: 0, DOOR: 1 };
export const WALL_KINDS = {
  wall: { move: M.NORMAL, sight: S.NORMAL, light: S.NORMAL, sound: S.NORMAL, door: D.NONE },
  door: { move: M.NORMAL, sight: S.NORMAL, light: S.NORMAL, sound: S.NORMAL, door: D.DOOR },
  window: { move: M.NORMAL, sight: S.NONE, light: S.NONE, sound: S.LIMITED, door: D.NONE },
  fence: { move: M.NORMAL, sight: S.LIMITED, light: S.LIMITED, sound: S.NONE, door: D.NONE },
};
const FT_PER_M = 3.281;
const r1 = (v) => Math.round(v * 10) / 10;

const tx = (o, lang) => (o && typeof o === 'object' ? o[lang] || o.en || Object.values(o)[0] || '' : o || '');
const html = (parts) => parts.filter(Boolean).join('');
const p = (s) => `<p>${escapeHtml(s)}</p>`;
const h = (n, s) => `<h${n}>${escapeHtml(s)}</h${n}>`;
const ul = (items) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
const page = (idOf, key, name, content, sort) => ({ _id: idOf(key), name, type: 'text', text: { content, format: 1 }, sort, title: { show: true, level: 1 }, flags: {} });

/** The words the adventure itself uses (not the module's), EN and IT. */
export const ADV_WORDS = {
  en: {
    folderPublic: '{title}', folderGM: '{title} — for the GM', credits: '{title} — credits', players: '{title} — for the players',
    overview: '{title} — the GM’s overview', evening: 'Evening {n} — {name} (GM)', board: 'The board', places: 'Where to sit',
    howTo: 'How to run it', undercurrent: 'The undercurrent', regulars: 'The regulars', rumours: 'Rumours', hooks: 'Hooks', levers: 'Levers',
    placement: 'Putting it in your world', rules: 'Optional rules hints', tonight: 'Tonight', who: 'Who may bring a story', hooksTonight: 'Hooks that may come up',
    secret: 'Secret', wants: 'Wants', looks: 'Looks, to strangers', truth: { true: 'true', half: 'half true', false: 'false' },
    how: [
      'Open the Tavern window (the mug in the token controls, or /tavern in the chat). Pick this tavern, the language, a seed and the player characters who come, then open the first evening.',
      'Put the venue scene up, and let the players move their tokens onto the seats: where a character sits decides whom they can overhear. Your moves apply at once; a player’s is a request you accept.',
      'Follow the next beat (it says what to do and why), advance time, play the regulars’ stories when they suit the table, and accept or refuse the players’ requests.',
      'What the table hears goes to the chat. What one character overhears is whispered to their player and kept in their notebook journal. What only you should know goes to the tavern’s GM journal, never to the chat.',
    ],
    about: 'Works with any system; optional hints for 5e-compatible games via the SRD 5.2.1.',
    engine: 'The tavern runs on OpenIzakaya’s GM runner (github.com/sirmmo/openizakaya), GPL-3.0-or-later.',
    art: 'No bought art: the floor plan is drawn from the module’s own stand-in plan.',
    caption: 'A tavern evening with a story under it, for any system.',
    seat: 'Seat {n}', seats: 'seats {list}', outside: 'outside', none: '—',
  },
  it: {
    folderPublic: '{title}', folderGM: '{title} — per il master', credits: '{title} — crediti', players: '{title} — per i giocatori',
    overview: '{title} — il quadro per il master', evening: 'Serata {n} — {name} (master)', board: 'La lavagna', places: 'Dove sedersi',
    howTo: 'Come condurla', undercurrent: 'La corrente sotterranea', regulars: 'I clienti fissi', rumours: 'Voci', hooks: 'Agganci', levers: 'Leve',
    placement: 'Metterla nel tuo mondo', rules: 'Suggerimenti di regole facoltativi', tonight: 'Stasera', who: 'Chi può portare una storia', hooksTonight: 'Agganci che possono venire fuori',
    secret: 'Segreto', wants: 'Vuole', looks: 'Come appare agli sconosciuti', truth: { true: 'vera', half: 'mezza verità', false: 'falsa' },
    how: [
      'Apri la finestra della Taverna (il boccale nei controlli dei token, o /tavern in chat). Scegli questa taverna, la lingua, un seme e i personaggi che vengono, poi apri la prima serata.',
      'Metti su la scena del locale e lascia che i giocatori spostino i loro token sui posti: dove siede un personaggio decide chi può origliare. Le tue mosse valgono subito; quelle di un giocatore sono richieste che accetti.',
      'Segui il prossimo passo (dice cosa fare e perché), fai passare il tempo, fai raccontare le storie dei clienti fissi quando vanno bene per il tavolo, e accetta o rifiuta le richieste dei giocatori.',
      'Quello che sente il tavolo va in chat. Quello che origlia un personaggio va sussurrato al suo giocatore e resta nel suo taccuino. Quello che devi sapere solo tu va nel diario del master della taverna, mai in chat.',
    ],
    about: 'Funziona con qualunque sistema; suggerimenti facoltativi per giochi compatibili con la 5e tramite l’SRD 5.2.1.',
    engine: 'La taverna gira sul GM runner di OpenIzakaya (github.com/sirmmo/openizakaya), GPL-3.0-or-later.',
    art: 'Nessuna grafica acquistata: la pianta è disegnata dalla pianta segnaposto del modulo.',
    caption: 'Una serata in taverna con una storia sotto, per qualunque sistema.',
    seat: 'Posto {n}', seats: 'posti {list}', outside: 'fuori', none: '—',
  },
};
const fill = (s, d) => String(s).replace(/\{(\w+)\}/g, (_, k) => (d[k] ?? ''));

/** The venue's background picture: an SVG drawn from the ofm-scene/1 description (pixels: grid × gridPx). */
export function venueSvg(desc, { gridPx = 100, lang = 'en' } = {}) {
  const [cols, rows] = desc.size;
  const W = cols * gridPx, H = rows * gridPx, k = gridPx;
  const pt = (x, y) => `${r1(x * k)},${r1(y * k)}`;
  const ground = { cobbles: '#7d7a70', grass: '#5d6e46', dirt: '#7a6449' }[desc.ground] || '#6f6b62';
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`];
  out.push('<defs><pattern id="cob" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="none"/><circle cx="10" cy="10" r="8" fill="#000" opacity="0.06"/><circle cx="30" cy="28" r="9" fill="#fff" opacity="0.05"/></pattern>'
    + '<pattern id="plank" width="100" height="24" patternUnits="userSpaceOnUse"><rect width="100" height="24" fill="none"/><line x1="0" y1="23.5" x2="100" y2="23.5" stroke="#000" stroke-opacity="0.18" stroke-width="1.5"/><line x1="62" y1="0" x2="62" y2="24" stroke="#000" stroke-opacity="0.12" stroke-width="1"/></pattern></defs>');
  out.push(`<rect width="${W}" height="${H}" fill="${ground}"/><rect width="${W}" height="${H}" fill="url(#cob)"/>`);
  for (const f of desc.floors || []) {
    const pts = f.poly.map(([x, y]) => pt(x, y)).join(' ');
    out.push(`<polygon points="${pts}" fill="${escapeHtml(f.color || '#8a6a46')}"/>`);
    if (f.role === 'wood') out.push(`<polygon points="${pts}" fill="url(#plank)"/>`);
    if (f.role === 'cobbles') out.push(`<polygon points="${pts}" fill="url(#cob)"/>`);
  }
  // grid, faint
  for (let x = 1; x < cols; x++) out.push(`<line x1="${x * k}" y1="0" x2="${x * k}" y2="${H}" stroke="#000" stroke-opacity="0.07"/>`);
  for (let y = 1; y < rows; y++) out.push(`<line x1="0" y1="${y * k}" x2="${W}" y2="${y * k}" stroke="#000" stroke-opacity="0.07"/>`);
  const PROP = { hearth: '#4a3f36', table: '#5b3d22', barrel: '#6b4a2a', stairs: '#6e5236', well: '#4f6670', crate: '#7a6a52', pillar: '#9a958a' };
  for (const pr of desc.props || []) {
    const x = (pr.x - pr.w / 2) * k, y = (pr.y - pr.h / 2) * k;
    const fill0 = PROP[pr.kind] || '#5b3d22';
    if (pr.kind === 'barrel' || pr.kind === 'pillar') out.push(`<ellipse cx="${r1(pr.x * k)}" cy="${r1(pr.y * k)}" rx="${r1((pr.w * k) / 2)}" ry="${r1((pr.h * k) / 2)}" fill="${fill0}" stroke="#2a1d12" stroke-width="3"/>`);
    else out.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(pr.w * k)}" height="${r1(pr.h * k)}" rx="6" fill="${fill0}" stroke="#2a1d12" stroke-width="3"/>`);
    if (pr.kind === 'hearth') out.push(`<rect x="${r1(x + 12)}" y="${r1(y + 16)}" width="${r1(pr.w * k - 24)}" height="${r1(pr.h * k - 32)}" rx="4" fill="#d9772b" opacity="0.85"/>`);
    if (pr.kind === 'stairs') for (let i = 1; i < 6; i++) out.push(`<line x1="${r1(x)}" y1="${r1(y + (i * pr.h * k) / 6)}" x2="${r1(x + pr.w * k)}" y2="${r1(y + (i * pr.h * k) / 6)}" stroke="#2a1d12" stroke-width="2"/>`);
  }
  const WALL = { wall: { c: '#22180f', w: 14 }, door: { c: '#a8743c', w: 10 }, window: { c: '#a9c6d6', w: 8 }, fence: { c: '#3b2a1a', w: 6, dash: '14 10' } };
  for (const w of desc.walls || []) {
    const st = WALL[w.kind] || WALL.wall;
    const [x1, y1, x2, y2] = w.c;
    out.push(`<line x1="${r1(x1 * k)}" y1="${r1(y1 * k)}" x2="${r1(x2 * k)}" y2="${r1(y2 * k)}" stroke="${st.c}" stroke-width="${st.w}" stroke-linecap="round"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`);
  }
  // seats: a stool ring with the seat's number, where a token goes
  for (const s of desc.spots || []) {
    const q = spotToPixels(s, { gridPx });
    out.push(`<circle cx="${q.x}" cy="${q.y}" r="${Math.round(q.r * 0.72)}" fill="#e9d9b8" fill-opacity="0.55" stroke="#3a2614" stroke-width="3"/>`);
    out.push(`<text x="${q.x}" y="${q.y + 9}" font-family="Georgia, 'Times New Roman', serif" font-size="26" font-weight="bold" text-anchor="middle" fill="#3a2614">${s.seat}</text>`);
  }
  for (const n of desc.notes || []) {
    out.push(`<text x="${r1(n.x * k)}" y="${r1(n.y * k)}" font-family="Georgia, 'Times New Roman', serif" font-size="24" font-style="italic" text-anchor="middle" fill="#f6ecd6" stroke="#2a1d12" stroke-width="5" paint-order="stroke">${escapeHtml(n.text)}</text>`);
  }
  out.push(`<text x="${W - 16}" y="${H - 16}" font-family="Georgia, serif" font-size="18" text-anchor="end" fill="#f6ecd6" opacity="0.8">${escapeHtml(desc.title)} · CC BY 4.0</text>`);
  out.push('</svg>');
  return out.join('\n');
}

/**
 * The Adventure for one language.
 * in: { tavern, content, gm, desc (venueScene), board (T.board()), creditsLine, lang, assets: path of the background }
 */
export function adventureOf({ tavern, content, gm, desc, board, creditsLine, lang, background, gridPx = 100 }) {
  const W = ADV_WORDS[lang] || ADV_WORDS.en;
  const C = content, M = C.M;
  const title = tx(M.title, lang);
  const key = (k) => `${tavern}:${lang}:${k}`;
  const idOf = (k) => stableId(key(k));
  const N = OWNERSHIP;
  const folders = [
    { _id: idOf('folder-public'), name: fill(W.folderPublic, { title }), type: 'JournalEntry', folder: null, sorting: 'm', sort: 0, color: '#8a4b1f', flags: {} },
    { _id: idOf('folder-gm'), name: fill(W.folderGM, { title }), type: 'JournalEntry', folder: null, sorting: 'm', sort: 100, color: '#6b2c5a', flags: {} },
    { _id: idOf('folder-scenes'), name: fill(W.folderPublic, { title }), type: 'Scene', folder: null, sorting: 'm', sort: 0, color: '#8a4b1f', flags: {} },
  ];
  const [fPub, fGM, fScene] = folders.map((f) => f._id);
  const sys = gm.rules?.['srd-5.2.1'];
  // the module's own summary is in English only (module.json _about)
  const about = lang === 'en' && typeof M._about === 'string' ? M._about : W.caption;

  // ------------------------------------------------ journals for everyone
  const credits = {
    _id: idOf('journal-credits'), name: fill(W.credits, { title }), folder: fPub, sort: 0, ownership: { default: N.OBSERVER }, flags: { [MODULE_ID]: { kind: 'credits', tavern } },
    pages: [page(idOf, 'page-credits', fill(W.credits, { title }), html([
      p(creditsLine), p(W.about), sys?.attribution ? p(sys.attribution) : '', p(W.engine), p(W.art),
    ]), 100)],
  };
  const menuList = ul(board.menu.map((it) => `<strong>${escapeHtml(it.name)}</strong>${it.sub ? ` — ${escapeHtml(it.sub)}` : ''}: ${escapeHtml(it.coins)}${it.options.length ? ` <em>(${escapeHtml(it.options.map((o) => o.name).join(', '))})</em>` : ''}`));
  const placeList = ul(board.areas.map((a) => `<strong>${escapeHtml(a.name)}</strong> (${escapeHtml(fill(W.seats, { list: a.seats.join(', ') }))})${a.about ? `: ${escapeHtml(a.about)}` : ''}`));
  const players = {
    _id: idOf('journal-players'), name: fill(W.players, { title }), folder: fPub, sort: 100, ownership: { default: N.OBSERVER }, flags: { [MODULE_ID]: { kind: 'players', tavern } },
    pages: [page(idOf, 'page-board', W.board, menuList, 100), page(idOf, 'page-places', W.places, placeList, 200)],
  };

  // ------------------------------------------------ the GM's (ownership NONE for players)
  const people = C.people;
  const pname = (who, full = true) => tx((full && people[who]?.full) || people[who]?.name, lang) || who;
  const regulars = Object.keys(C.arcs).map((who) => {
    const R = gm.regulars?.[who] || {};
    return `${h(3, pname(who))}${p(tx(people[who]?.role, lang))}${gm.looks?.[who] ? `<p><em>${escapeHtml(W.looks)}:</em> ${escapeHtml(tx(gm.looks[who], lang))}</p>` : ''}${R.secret ? `<p><strong>${escapeHtml(W.secret)}:</strong> ${escapeHtml(tx(R.secret, lang))}</p>` : ''}${R.wants ? `<p><strong>${escapeHtml(W.wants)}:</strong> ${escapeHtml(tx(R.wants, lang))}</p>` : ''}`;
  }).join('');
  const plain = (s) => String(s).replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g, (_, id, shown) => shown || id);
  const rumours = ul([...C.notes.values()].map((n) => {
    const ru = gm.rumours?.[n.id];
    return `${escapeHtml(plain(tx(n, lang)))} — <strong>${escapeHtml(W.truth[ru?.truth] || ru?.truth || '?')}</strong>${ru?.behind ? `: ${escapeHtml(tx(ru.behind, lang))}` : ''}`;
  }));
  const hookItem = (x) => `<strong>${escapeHtml(tx(x.title, lang))}</strong> (${escapeHtml(pname(x.who, false))}): ${escapeHtml(tx(x.pitch, lang))} <em>${escapeHtml(tx(x.gm, lang))}</em>`;
  const hooks = ul((gm.hooks || []).map(hookItem));
  const levers = ul((gm.levers || []).map((l) => `<strong>${escapeHtml(tx(l.title, lang))}</strong>: ${escapeHtml(tx(l.text, lang))}`));
  const rulesHtml = sys ? html([
    p(tx(sys.about, lang)),
    ul((sys.checks || []).map((c) => `DC ${c.dc} ${escapeHtml(c.check)}: ${escapeHtml(tx(c.reveals, lang))}`)),
    sys.creatures ? p(tx(sys.creatures, lang)) : '', sys.levers ? p(tx(sys.levers, lang)) : '', p(sys.attribution),
  ]) : '';
  const overviewPages = [
    page(idOf, 'page-howto', W.howTo, html([p(about), ...W.how.map(p)]), 100),
    page(idOf, 'page-undercurrent', W.undercurrent, html([p(tx(gm.undercurrent, lang)), gm.offstage ? ul(Object.values(gm.offstage).map((o) => escapeHtml(typeof o === 'object' && !o.en ? `${tx(o.name, lang)}: ${tx(o.about || o.who || '', lang)}` : tx(o, lang)))) : '']), 200),
    page(idOf, 'page-regulars', W.regulars, regulars, 300),
    page(idOf, 'page-rumours', W.rumours, rumours, 400),
    page(idOf, 'page-hooks', W.hooks, hooks, 500),
    page(idOf, 'page-levers', W.levers, levers, 600),
    gm.placement ? page(idOf, 'page-placement', W.placement, p(tx(gm.placement, lang)), 700) : null,
    sys ? page(idOf, 'page-rules', `${W.rules} (${sys.name})`, rulesHtml, 800) : null,
  ].filter(Boolean);
  const overview = { _id: idOf('journal-overview'), name: fill(W.overview, { title }), folder: fGM, sort: 0, ownership: { default: N.NONE }, flags: { [MODULE_ID]: { kind: 'gm-overview', tavern } }, pages: overviewPages };
  const evenings = (gm.evenings || []).map((e) => {
    const n = e.n;
    const tellers = Object.values(C.arcs).filter((a) => a.beats.some((b) => b.weeks[0] <= n && n <= b.weeks[1])).map((a) => {
      const bs = a.beats.filter((b) => b.weeks[0] <= n && n <= b.weeks[1]).map((b) => `${b.id}${b.title ? ` “${escapeHtml(tx(b.title, lang))}”` : ''}`);
      return `<strong>${escapeHtml(pname(a.who))}</strong>: ${bs.join(', ')}`;
    });
    const hk = (gm.hooks || []).filter((x) => { const b = x.beat && C.beats.get(x.beat); return b && b.weeks[0] <= n && n <= b.weeks[1]; });
    return {
      _id: idOf(`journal-evening-${n}`), name: fill(W.evening, { n, name: tx(e.title, lang) }), folder: fGM, sort: 100 * n, ownership: { default: N.NONE }, flags: { [MODULE_ID]: { kind: 'gm-evening', tavern, n } },
      pages: [
        page(idOf, `page-evening-${n}`, W.tonight, p(tx(e.coming, lang)), 100),
        page(idOf, `page-evening-${n}-who`, W.who, ul(tellers), 200),
        ...(hk.length ? [page(idOf, `page-evening-${n}-hooks`, W.hooksTonight, ul(hk.map(hookItem)), 300)] : []),
      ],
    };
  });

  // ------------------------------------------------ the venue scene
  const [cols, rows] = desc.size;
  const walls = (desc.walls || []).map((w, i) => ({ _id: idOf(`wall-${i}`), c: w.c.map((v) => r1(v * gridPx)), ...(WALL_KINDS[w.kind] || WALL_KINDS.wall), dir: 0, ds: 0, flags: { [MODULE_ID]: { kind: w.kind } } }));
  const lights = (desc.lights || []).map((l, i) => ({
    _id: idOf(`light-${i}`), x: r1(l.x * gridPx), y: r1(l.y * gridPx), rotation: 0, walls: true, vision: false, hidden: false,
    config: { bright: r1(l.bright_m * FT_PER_M), dim: r1(l.dim_m * FT_PER_M), color: l.color, alpha: l.kind === 'candle' ? 0.25 : 0.35, animation: { type: l.kind === 'lantern' ? null : 'torch', speed: 2, intensity: 2 } },
    flags: { [MODULE_ID]: { kind: l.kind } },
  }));
  const areaName = (s) => board.areas.find((a) => a.seats.includes(s.seat))?.name;
  const regions = seatRegions(desc.spots, { gridPx, idOf, label: (s) => `${fill(W.seat, { n: s.seat })}${areaName(s) ? ` · ${areaName(s)}` : ''}` });
  const spotsPx = desc.spots.map((s) => spotToPixels(s, { gridPx }));
  const scene = {
    _id: idOf('scene-venue'), name: title, navName: title, folder: fScene, sort: 0, active: false, navigation: true, navOrder: 0,
    background: { src: background }, foreground: null, thumb: null,
    width: cols * gridPx, height: rows * gridPx, padding: 0, backgroundColor: '#1b1410',
    initial: { x: Math.round((cols * gridPx) / 2), y: Math.round((rows * gridPx) / 2), scale: 0.75 },
    grid: { type: 1, size: gridPx, distance: desc.grid.distance, units: desc.grid.units, style: 'solidLines', thickness: 1, color: '#000000', alpha: 0.15 },
    tokenVision: true, fog: { exploration: false },
    environment: { darknessLevel: 0.25, globalLight: { enabled: true } },
    journal: credits._id, journalEntryPage: null,
    walls, lights, regions, tokens: [], notes: [], drawings: [], tiles: [], sounds: [], templates: [],
    ownership: { default: N.NONE },
    flags: { [MODULE_ID]: { venue: M.id, tavern, lang, spots: spotsPx, ref: desc.ref } },
  };

  // ------------------------------------------------ the cast (system-neutral)
  const cast = Object.entries(people).filter(([, x]) => x.kind === 'regular' || x.kind === 'host').map(([who, x]) => ({
    who, kind: x.kind, name: pname(who), short: pname(who, false), role: tx(x.role, lang), looks: tx(gm.looks?.[who], lang) || '',
    _id: idOf(`actor-${who}`),
  }));

  const descHtml = html([p(about), p(creditsLine), p(W.about), sys?.attribution ? p(sys.attribution) : '']);
  return {
    _id: idOf('adventure'), _key: `!adventures!${idOf('adventure')}`,
    name: title, img: background, caption: W.caption, description: descHtml, sort: 0,
    actors: [], combats: [], items: [], tables: [], macros: [], cards: [], playlists: [],
    scenes: [scene], journal: [credits, players, overview, ...evenings], folders,
    flags: { [MODULE_ID]: { tavern, lang, cast, castFolder: fill(W.folderPublic, { title }) } },
  };
}
