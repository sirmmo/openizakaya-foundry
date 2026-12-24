# Changelog

## 0.1.0 (unreleased)

The first version.

- **The GM's Tavern window.** Open a tavern with a module, a language, a seed, rules hints, and the
  player characters who come. From there you have:
  - the next beat with its *Do it*;
  - time controls, the stories, and the choices in a scene;
  - players' requests, with Accept and Refuse;
  - the bills, the GM-only truths, and the optional checks;
  - closing the evening, and the credits.
- **Routing.** TABLE lines go to the chat. A character's own lines are whispered to the actor's owners
  and kept in their *Notebook at <tavern>* journal. GM-only lines go to a GM-only journal.
- **Seats as Regions** on the venue scene. A token on a seat sits there. The GM's moves apply at once,
  and a player's move is a request.
- **The player's window**: Listen, Ask, Put together, Tell, Order, Pay, Sit elsewhere. Each is a request
  to the active GM.
- **State.** The log is kept in the GM journal's flags and replayed after a reload. The runner runs only
  on the active GM's client.
- **dnd5e.** A button asks a player to roll an optional check. They see the skill, not the DC.
- **The Crooked Milestone** as a Foundry Adventure, in English and Italian. It has the venue scene, the
  GM's journals, the players' board, the credits, and its cast (made as actors of the world's system).
- **The Tabula bridge** is written but off: it waits for a tavern hook in tabula-foundry (see the
  README).
- OpenIzakaya vendored at da4c6fc.
