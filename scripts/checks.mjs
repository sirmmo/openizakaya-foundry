// The runner's optional rules hints (data/gm.json rules.<system>.checks), as it writes them in its
// GM lines: "Optional check (SRD 5.2.1): DC 12 Wisdom (Insight) — She is not misremembering…".
// They are GM-only. With the dnd5e system active, the GM gets a button that asks a player to roll
// the real skill check (the DC and what it reveals stay with the GM); in other systems the check
// is text in the GM's window and journal. Pure, except rollSkill (Foundry and dnd5e).

const CHECK_RE = /^Optional check \(([^)]*)\): DC (\d+) ([A-Za-z]+)(?: \(([^)]+)\))? — (.*)$/s;

/** A GM line as a check ({system, dc, ability, skill, label, reveals}), or null. */
export function parseCheck(line) {
  const m = CHECK_RE.exec(String(line ?? ''));
  if (!m) return null;
  const [, system, dc, ability, skill, reveals] = m;
  return { system, dc: Number(dc), ability, skill: skill || null, label: skill ? `${ability} (${skill})` : ability, reveals };
}

/** The fifth-edition skills (SRD 5.2.1 names) as the dnd5e system's keys. */
export const DND5E_SKILLS = {
  acrobatics: 'acr', 'animal handling': 'ani', arcana: 'arc', athletics: 'ath', deception: 'dec', history: 'his',
  insight: 'ins', intimidation: 'itm', investigation: 'inv', medicine: 'med', nature: 'nat', perception: 'prc',
  performance: 'prf', persuasion: 'per', religion: 'rel', 'sleight of hand': 'slt', stealth: 'ste', survival: 'sur',
};
export const DND5E_ABILITIES = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };

/** What dnd5e rolls for a check: { kind: 'skill' | 'ability', key } (null when it does not know it). */
export function dnd5eRollOf(check) {
  if (!check) return null;
  if (check.skill) {
    const key = DND5E_SKILLS[check.skill.toLowerCase()];
    return key ? { kind: 'skill', key } : null;
  }
  const key = DND5E_ABILITIES[String(check.ability).toLowerCase()];
  return key ? { kind: 'ability', key } : null;
}

/** Whether roll buttons can be offered: the dnd5e system, and the tavern running with rules hints. */
export function canAskRolls(systemId, tavernSystem) {
  return systemId === 'dnd5e' && !!tavernSystem;
}

/**
 * (A player's client) rolls the check on their character with dnd5e: dnd5e 4+ takes a config
 * object ({ skill } / { ability }), older versions the key first.
 */
export async function rollCheck(actor, roll, systemVersion = '4.0.0') {
  if (!actor || !roll) return null;
  const major = Number(String(systemVersion).split('.')[0]) || 0;
  if (roll.kind === 'skill') return major >= 4 ? actor.rollSkill({ skill: roll.key }) : actor.rollSkill(roll.key);
  if (major >= 4 && typeof actor.rollAbilityCheck === 'function') return actor.rollAbilityCheck({ ability: roll.key });
  return actor.rollAbilityTest?.(roll.key);
}
