// The role list. Shared by the server and the browser.
//
// A card is a role on a side, written as "side:role". Seven roles exist on two sides:
// an innocent Police and an impostor Police do the same thing for different teams.

export const SIDES = {
  innocent: { name: 'Innocent', plural: 'Innocents' },
  impostor: { name: 'Impostor', plural: 'Impostors' },
  neutral: { name: 'Neutral', plural: 'Neutrals' },
};

export const ROLES = {
  doctor: { name: 'Doctor', sides: ['innocent'],
    blurb: 'Visit one player each night. If someone tries to kill them, they live. You can’t treat yourself, or the same player two nights in a row.' },
  insane: { name: 'Insane', sides: ['innocent'],
    blurb: 'You’re shown a different innocent role and never told the truth. Your ability does nothing and your information is false. You find out when the game ends.' },
  police: { name: 'Police', sides: ['innocent', 'impostor'],
    blurb: 'Keep one player at home for the night, so their ability fails. Not the same player two nights in a row.' },
  lookout: { name: 'Lookout', sides: ['innocent', 'impostor'],
    blurb: 'Watch one player’s house and see who visits it. You can’t see a Serial Killer or a Sorcerer.' },
  investigator: { name: 'Investigator', sides: ['innocent', 'impostor'],
    blurb: 'Search one player and get two possible roles. One of them is real.' },
  trapper: { name: 'Trapper', sides: ['innocent', 'impostor'],
    blurb: 'Set a trap at one house. It catches one visitor, whose ability fails.' },
  snitch: { name: 'Snitch', sides: ['innocent', 'impostor'], uses: 1,
    blurb: 'Once per game, learn a player’s role. In the morning everyone sees you point at them, but only you know what you found.' },
  provoker: { name: 'Provoker', sides: ['innocent', 'impostor'], uses: 2,
    blurb: 'Twice per game, turn the village on a player. They start the next vote with two votes against them.' },
  tracker: { name: 'Tracker', sides: ['innocent', 'impostor'],
    blurb: 'Spill paint outside one player’s door. If they go out, their footprints show you where.' },
  cleaner: { name: 'Cleaner', sides: ['impostor'],
    blurb: 'Clean up after one player. From then on, nobody can find out their role, even after they die.' },
  blamer: { name: 'Blamer', sides: ['impostor'], uses: 2,
    blurb: 'Twice per game, frame a player. From then on, they look like an impostor to anyone who checks, even after they die.' },
  survivor: { name: 'Survivor', sides: ['neutral'], uses: 3,
    blurb: 'Stay alive until the end and you win, whoever else does. Three times per game, a shield protects you for the night.' },
  killer: { name: 'Serial Killer', sides: ['neutral'], hostile: true,
    blurb: 'Kill one player each night and be the last one standing. You strike first, leave no trace, and can’t be stopped by the Police or a trap.' },
  bomber: { name: 'Bomber', sides: ['neutral'], hostile: true,
    blurb: 'Plant dynamite at one house each night. On a night you choose, set all of it off at once. Win when nobody is left.' },
  thief: { name: 'Thief', sides: ['neutral'], hostile: true,
    blurb: 'Kill a player and take their role and their side. From then on you win with them.' },
  sorcerer: { name: 'Sorcerer', sides: ['neutral'], hostile: true,
    blurb: 'Pick a player and name their role. If you’re right, lightning kills them. If you’re wrong, it kills you. Nothing but a Haunter can hurt you at night.' },
  haunter: { name: 'Haunter', sides: ['neutral'],
    blurb: 'Leave a candle at one player’s door. If the village votes you out, you take that player with you the next night, and you win.' },
};

export const card = (side, role) => `${side}:${role}`;
export const readCard = (c) => { const [side, role] = String(c).split(':'); return { side, role }; };
export const ALL_CARDS = Object.keys(SIDES).flatMap((s) => Object.keys(ROLES).filter((r) => ROLES[r].sides.includes(s)).map((r) => card(s, r)));
export const cardsOf = (side) => ALL_CARDS.filter((c) => readCard(c).side === side);
export const cardName = (c) => {
  const { side, role } = readCard(c);
  return side === 'impostor' && ROLES[role].sides.length > 1 ? `Impostor ${ROLES[role].name}` : ROLES[role].name;
};

// What an Insane player can believe they are.
export const BELIEFS = cardsOf('innocent').map((c) => readCard(c).role).filter((r) => r !== 'insane');

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
export const FACES = 12;

// The most impostors a lobby of this size can have: always fewer than half.
export const maxImpostors = (n) => Math.max(1, Math.min(4, Math.ceil(n / 2) - 1));
export const suggestedImpostors = (n) => (n >= 10 ? 3 : n >= 7 ? 2 : 1);
export const maxNeutrals = (n, impostors) => Math.max(0, Math.min(6, n - impostors - 2));
export const suggestedNeutrals = (n) => (n >= 9 ? 2 : n >= 5 ? 1 : 0);

/** What stops a hand-picked deck from being dealt to n players, in words. null when it's fine. */
export function deckProblem(n, settings) {
  if (n < MIN_PLAYERS) return `${MIN_PLAYERS - n} more ${MIN_PLAYERS - n === 1 ? 'player' : 'players'} needed`;
  if (settings.deck !== 'custom') return null;
  const diff = n - settings.cards.length;
  if (diff > 0) return `Pick ${diff} more ${diff === 1 ? 'role' : 'roles'}`;
  if (diff < 0) return `Take out ${-diff} ${diff === -1 ? 'role' : 'roles'}`;
  const cards = settings.cards.map(readCard);
  const impostors = cards.filter((c) => c.side === 'impostor').length;
  if (impostors * 2 >= n) return 'Too many impostors';
  if (!impostors && !cards.some((c) => c.side === 'neutral' && ROLES[c.role].hostile)) return 'Add an impostor or a killer';
  return null;
}
