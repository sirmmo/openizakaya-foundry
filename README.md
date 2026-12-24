# OpenIzakaya: Tavern Evenings

A Foundry VTT module for running a tavern evening that has a story underneath it. It runs
[OpenIzakaya](https://github.com/sirmmo/openizakaya)'s GM runner inside Foundry. Regulars come in and
the keeper seats them. Talk can be overheard from some seats and not from others. Each player character
keeps a notebook of what they heard, and two notes that fit together become a question to ask. The
**next beat** tells the GM what to do now, and why.

No other module is needed. It works with any system. For 5e-compatible games there are optional hints
through the SRD 5.2.1.

It comes with **The Crooked Milestone** (CC BY 4.0): an inn built around an old milestone at a
crossroads, with five regulars and four evenings, in English and Italian.

## Running an evening

1. **Import the adventure.** Open the compendium *OpenIzakaya: Taverns* and import *The Crooked
   Milestone* (or *Il Miliario Storto*). You can also use the Tavern window's *Import* button. You get:
   - the venue scene;
   - the GM's journals: an overview, and one journal per evening;
   - a journal for the players with the board and the places to sit;
   - the credits.

   The regulars and the keeper become actors of your world's own system.
2. **Open the Tavern window.** Use the mug in the token controls, or type `/tavern` in the chat. Pick
   the tavern, the language, a seed and the player characters who come. Tick *Rules hints (SRD 5.2.1)*
   if you want them. Then open the tavern and its first evening.
3. **Put the venue scene up.** Players move their tokens onto the numbered seats. Where a character sits
   decides whom they can overhear.
4. **Follow the next beat.** Each beat has a *Do it* button. Advance time, play the regulars' stories,
   make the choices in a scene, and accept or refuse what the players ask for. When the night is done,
   close the evening.

### Where the words go

| The runner's | In Foundry |
|---|---|
| TABLE lines | a chat card for everyone |
| a character's own lines | a whisper to the users who own that actor (to the GMs if no player owns it), kept on the "Heard" page of that character's **Notebook at <tavern>** journal |
| a character's notebook, what they can overhear, their questions, their bill | the "Notebook" page of that journal, which only the owners of that actor can see (and the player's window) |
| GM ONLY lines, the next beat, the truths, the optional checks | the Tavern window, and the tavern's **GM journal** (one page per evening). Players have no permission on that journal. These lines never go to the chat. |

### The player's window

The same mug button (or `/tavern`) opens the player's window. It shows:

- their notebook, and what they can overhear now;
- the questions they can ask, and the notes that fit together;
- their bill.

The buttons are **Listen**, **Ask**, **Put them together**, **Tell**, **Order**, **Pay** and **Sit
elsewhere**. Each one sends a request to the GM, and nothing happens until the GM accepts it. A request
is always for the player's own character.

### Seats

Each seat of the venue is a **Region** named after it ("Seat 3 · the hearth bench"). It is a circle
the size of the seat's spot, flagged `flags.openizakaya.seat`, and you see it only on the Regions layer.
The background shows the seat numbers.

When a token's centre lands inside a seat's circle, it takes that seat. When it leaves every circle, the
character stands.

- **The GM's moves apply at once.** A regular's or walk-in's token (flagged `flags.openizakaya.who`)
  moved by the GM moves that person.
- **A player's move is a request.** If the GM accepts, the character sits there. If the GM refuses, the
  token goes back. A move the runner would not allow (a taken seat, say) also puts the token back.
- **Seats given from the windows move the token too.**

Regions rather than Notes: Regions are Foundry v13's own shapes for "an area of the scene". The GM
can drag them to fit another map, and players don't see them as pins. Notes are journal pins that
players see, and they have no area.

### State

The evening's log (`{seed, party, commands}`, OpenIzakaya's own save) is kept in the flags of the
tavern's GM journal, with the requests still waiting. Players have no permission on that journal. The
only world setting is that journal's id.

After a reload the log is replayed, and the same commands give the same tavern. The runner runs only
on the **active GM's** client. Another GM's window sends what they do there.

### Optional checks (dnd5e)

With the hints on, a line or a note that has a check gives the GM a prompt such as *DC 12 Wisdom
(Insight) — what it reveals*. In the dnd5e system, the GM's window also has a button that asks a player
to roll the real check. The player gets a card with a *Roll* button. It names the skill, but not the DC
and not what the check reveals. In other systems the check is only text. The story never waits on a
roll.

## Privacy

GM-only content never reaches a player's client through this module:

- **Loading.** Only GM clients load the runner and the module's GM layer (`data/gm.json`). A player's
  client loads only the pure helpers and the window.
- **Writing.**
  - Whispers go to the owners of the actor, and never go out with an empty list.
  - The GM journal has ownership NONE for players.
  - The notebook journals are OBSERVER for their own players only.
  - Players' notebook flags hold only the runner's player-facing views. A join's conclusion is left out
    until the player has put the two notes together.
  - The compendium is closed to players.
- **Tested.** The test suite plays four evenings with the hints on. It then checks everything a player's
  client may read against every GM-only string of the GM layer: the chat it is shown, the documents it
  observes and their flags, every world setting, and its own window. It also checks for the seed, the
  truth tags and the DCs.

Foundry's own limits still apply:

- A determined player with the browser's developer tools may get at world data that Foundry's server
  sends to every client.
- The Crooked Milestone's `gm.json` is public anyway: it is in this package, and it is on GitHub
  under CC BY 4.0.

## The Tabula bridge (off for now)

[Tabula for Foundry VTT](https://github.com/openfantasymap/tabula-foundry) can be active with the world
linked to a party. When it is, this module could also write the evening to the party's Tabula log as a
tavern holding (`openizakaya/1`, table-protocol `integrations/openizakaya.md`). Players on AOTM's phone
sheets would then share the same evening.

tabula-foundry already has the party log, the master's device keys and the sealing, and the
protocol's `TavernDriver` does the rest. So this module adds no copy of any of it. It needs one small
hook in tabula-foundry, which does not exist yet (0.3.0):

```js
game.modules.get('tabula-foundry').api.taverns = {
  available(),                 // linked to a party, the writer online on this client
  seats(),                     // [{ seat, actorId, name }]: the party's seats and their actors
  attach({ name, module, seed, party, lang, system, credits }),  // → holding id (TavernDriver.attach)
  order(holdingId, cmd),       // → { ok, why? } (TavernDriver.run: the order, its outputs, reports)
};
```

While the hook is missing, the bridge is off, and the Tavern window says so. When the hook is there,
the party's runner ids are the Tabula seats, so both logs are one tavern (`scripts/bridge.mjs`).

## For other packages

`game.modules.get('openizakaya').api` gives you:

- `openWindow()`;
- `registerTavern({ id, base, title, credits })`, for a tavern module shipped elsewhere: `base` is the
  URL of its folder, with `module.json`, `data/` and `CREDITS.md`;
- `venue()`, the venue as an `ofm-scene/1` description for ofm-map-canvas;
- `host`, on GM clients: the runner, `T`.

## Development

```sh
npm ci                                  # Foundry's CLI (to build the pack) and Handlebars (template tests)
sh tools/vendor-openizakaya.sh [/path/to/openizakaya]   # refresh vendor/openizakaya (engine, runner, modules)
node tools/build-adventure.mjs          # packs/_source/taverns/*.json and assets/*/venue-*.svg
node tools/pack.mjs                     # compile packs/taverns (LevelDB), as the release does
node --test test/*.test.mjs             # Node 22
```

The tests run on a fake Foundry (`test/fake-foundry.mjs`), as ofm-map-canvas's tests do. They cover:

- the routing of the runner's words;
- that no GM-only content reaches a player (a player's client simulated);
- seat spots turning into commands;
- players' requests, accepted and refused;
- replay after a reload;
- the Adventure's data (ids, references, ownership, the credits word for word);
- the pack compiled and read back;
- the templates;
- the manifest and the languages.

A tag `v*` releases `module.zip` and `module.json` on GitHub (and on foundryvtt.com when its token is
set). See `.github/workflows/release.yml`.

## Licences and credits

- **This module**, and OpenIzakaya's engine and runner vendored in `vendor/openizakaya/`:
  GPL-3.0-or-later (`LICENSE`).
- **The Crooked Milestone**, by Marco Montanari: CC BY 4.0
  (`vendor/openizakaya/modules/milestone/LICENSE`, `CREDITS.md`). The venue scene and its background
  are drawn from the module's own stand-in floor plan, so they are part of it. No bought art.
- **Rules hints.** The optional hints use SRD 5.2.1 material:

  This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the
  Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative
  Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
