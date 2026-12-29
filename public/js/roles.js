// The role list. Shared by the server and the browser.
export const ROLES = {
  villager: {
    name: 'Villager', team: 'innocent',
    blurb: 'You have no special power. Listen, argue and vote.',
  },
  doctor: {
    name: 'Doctor', team: 'innocent',
    blurb: 'Each night, guard one house. If the impostors strike there, that player lives. You can’t guard the same house two nights in a row.',
  },
  police: {
    name: 'Police', team: 'innocent',
    blurb: 'Each night, lock one player up. Whatever they planned doesn’t happen.',
  },
  investigator: {
    name: 'Investigator', team: 'innocent',
    blurb: 'Each night, search one house. You learn two roles, and one of them is theirs.',
  },
  lookout: {
    name: 'Lookout', team: 'innocent',
    blurb: 'Each night, watch one house. You see everyone who visits it.',
  },
  trapper: {
    name: 'Trapper', team: 'innocent',
    blurb: 'Each night, set a trap at one house. Every visitor gets caught and their plan fails.',
  },
  insane: {
    name: 'Insane', team: 'innocent',
    blurb: 'You believe you have another innocent role. Your actions do nothing, what you learn is made up, and nobody tells you.',
  },
  impostor: {
    name: 'Impostor', team: 'impostor',
    blurb: 'Each night, your team picks one player to kill. You win when impostors make up half of the living.',
  },
  silencer: {
    name: 'Silencer', team: 'impostor',
    blurb: 'Each night, take one player’s voice. They can’t talk the next day. If no Impostor is left, you start killing.',
  },
  fool: {
    name: 'Fool', team: 'neutral',
    blurb: 'You win alone if the village votes you out. Look guilty, but not too guilty.',
  },
};

// Innocent roles with a night power. An Insane player believes they have one of these.
export const POWER_ROLES = ['doctor', 'police', 'investigator', 'lookout', 'trapper'];

// Roles that the host can switch on and off.
export const OPTIONAL_ROLES = [...POWER_ROLES, 'insane', 'fool', 'silencer'];

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;

export const VEG = ['turnip', 'pumpkin', 'mushroom', 'onion', 'carrot', 'beet',
  'garlic', 'aubergine', 'pepper', 'corn', 'broccoli', 'potato'];

// The most impostors a lobby of this size can have: always fewer than half.
export const maxImpostors = (n) => Math.max(1, Math.min(3, Math.ceil(n / 2) - 1));
export const suggestedImpostors = (n) => (n >= 10 ? 3 : n >= 7 ? 2 : 1);
