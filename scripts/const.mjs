// OpenIzakaya: Tavern Evenings — the names everything else shares.

export const MODULE_ID = 'openizakaya';
export const CHANNEL = `module.${MODULE_ID}`;
/** The format of what the module keeps in a GM journal's flags (the evening's log and the requests). */
export const STATE_FORMAT = 'openizakaya-foundry/1';

/**
 * The tavern modules the GM can open. `dir` is a folder of vendor/openizakaya/modules/ (or `base`,
 * an absolute URL ending in "/", for a module another Foundry package ships: api.registerTavern).
 */
export const TAVERNS = [
  {
    id: 'crooked-milestone', dir: 'milestone', title: { en: 'The Crooked Milestone', it: 'Il Miliario Storto' },
    credits: {
      en: 'The Crooked Milestone, by Marco Montanari. Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); github.com/sirmmo/openizakaya.',
      it: 'Il Miliario Storto (The Crooked Milestone), di Marco Montanari. Licenza CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); github.com/sirmmo/openizakaya.',
    },
  },
];

/** What a player may ask for, always for their own character (Tabula's PLAYER_ORDERS). */
export const PLAYER_ORDERS = ['seat', 'listen', 'join', 'tell', 'ask', 'serve', 'settle'];
/** The arguments a player's request keeps: a player does not treat others or serve on the house. */
export const PLAYER_ARGS = { seat: ['seat', 'area'], listen: ['conv'], join: ['join'], tell: ['to', 'note'], ask: ['join'], serve: ['item', 'option'], settle: [] };

/** Foundry's ownership levels (CONST.DOCUMENT_OWNERSHIP_LEVELS), for code that runs outside Foundry too. */
export const OWNERSHIP = { INHERIT: -1, NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 };
