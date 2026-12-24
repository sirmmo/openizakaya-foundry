// The cast of an imported tavern (its regulars and its keeper) as actors of the world's own system.
// The Adventure keeps them system-neutral in its flags (scripts/adventure.mjs): an Actor's type
// belongs to the system, and no type fits every system, so they are made here, once, when the
// adventure is imported (Hooks "importAdventure") or when the GM asks (the Tavern window).
// Every actor carries flags.openizakaya.who: the GM moving its token onto a seat moves that person.
import { MODULE_ID, OWNERSHIP } from './const.mjs';

/** The actor type to use in this world: an NPC type if the system has one, else its first type. */
export function npcType(types) {
  const list = (types || []).filter((t) => t !== 'base');
  return list.find((t) => /^npc$/i.test(t)) || list.find((t) => /npc|character|creature/i.test(t)) || list[0] || 'base';
}

/** The data of one cast actor (system-neutral: name, picture, token, flags; a biography where the system has one). */
export function castActorData(c, { type, tavern, folder = null, systemId = '' }) {
  const data = {
    _id: c._id, name: c.name, type, img: 'icons/svg/mystery-man.svg', folder,
    ownership: { default: OWNERSHIP.NONE },
    prototypeToken: { name: c.name, actorLink: true, disposition: 0, displayName: 40, texture: { src: 'icons/svg/mystery-man.svg' } }, // displayName OWNER: players learn a name when the story says it
    flags: { [MODULE_ID]: { who: c.who, tavern, kind: c.kind } },
  };
  if (systemId === 'dnd5e') data.system = { details: { biography: { value: `<p>${c.role}</p>${c.looks ? `<p><em>${c.looks}</em></p>` : ''}` } } };
  return data;
}

/** (A GM) makes the actors of an adventure's cast that the world does not have yet. → the actors made. */
export async function ensureCast(adventure) {
  const f = adventure?.flags?.[MODULE_ID];
  if (!f?.cast?.length || !game.user?.isGM) return [];
  const missing = f.cast.filter((c) => !game.actors.get(c._id) && !game.actors.find((a) => a.flags?.[MODULE_ID]?.who === c.who && a.flags?.[MODULE_ID]?.tavern === f.tavern));
  if (!missing.length) return [];
  const types = game.documentTypes?.Actor ?? Object.keys(globalThis.CONFIG?.Actor?.dataModels ?? {});
  const type = npcType(types);
  let folder = game.folders.find((x) => x.type === 'Actor' && x.name === f.castFolder)?.id ?? null;
  if (!folder) folder = (await Folder.implementation.create({ name: f.castFolder, type: 'Actor', color: '#8a4b1f' }))?.id ?? null;
  const docs = missing.map((c) => castActorData(c, { type, tavern: f.tavern, folder, systemId: game.system?.id }));
  return Actor.implementation.createDocuments(docs, { keepId: true });
}
