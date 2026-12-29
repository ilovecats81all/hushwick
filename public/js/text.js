// Everything the game says about what you can do and what happened.
import { ROLES, cardName } from './roles.js';

export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// label: the choice between two plans. ask: the question. verb: the button, followed by a name.
export const MODES = {
  kill: { label: 'Kill', ask: 'Who do you kill?', verb: 'Kill' },
  heal: { label: 'Treat', ask: 'Who do you treat tonight?', hint: 'If someone tries to kill them, they live.', verb: 'Treat' },
  block: { label: 'Lock in', ask: 'Who do you keep at home?', hint: 'Their ability fails tonight.', verb: 'Lock in' },
  watch: { label: 'Watch', ask: 'Whose house do you watch?', hint: 'You’ll see who visits.', verb: 'Watch' },
  search: { label: 'Search', ask: 'Who do you investigate?', hint: 'You’ll get two possible roles. One is real.', verb: 'Investigate' },
  trap: { label: 'Set a trap', ask: 'Where do you set the trap?', hint: 'It catches one visitor.', verb: 'Set a trap for visitors of' },
  point: { label: 'Inform', ask: 'Whose role do you want?', hint: 'You can do this once. In the morning everyone sees you point at them.', verb: 'Point at' },
  provoke: { label: 'Provoke', ask: 'Who does the village turn on?', hint: 'They start the next vote with two votes.', verb: 'Provoke' },
  track: { label: 'Track', ask: 'Whose footprints do you follow?', hint: 'If they go out, you’ll know where.', verb: 'Track' },
  clean: { label: 'Clean up', ask: 'Whose role do you hide?', hint: 'From now on, nobody can find it out.', verb: 'Clean up after' },
  blame: { label: 'Frame', ask: 'Who do you frame?', hint: 'From now on, they look like an impostor.', verb: 'Frame' },
  shield: { label: 'Shield', ask: 'Do you use a shield tonight?', hint: 'It protects you until morning.', verb: 'Use a shield' },
  stab: { label: 'Kill', ask: 'Who do you kill?', hint: 'You strike first and leave no trace.', verb: 'Kill' },
  plant: { label: 'Plant dynamite', ask: 'Where do you plant dynamite?', verb: 'Plant dynamite at' },
  detonate: { label: 'Set it off', ask: 'Set off all the dynamite?', verb: 'Set off the dynamite' },
  steal: { label: 'Rob', ask: 'Whose life do you take?', hint: 'You get their role and join their side.', verb: 'Kill and replace' },
  strike: { label: 'Strike', ask: 'Who does the lightning hit?', hint: 'Name their role. If you’re wrong, it hits you.', verb: 'Strike' },
  candle: { label: 'Leave a candle', ask: 'At whose door do you leave the candle?', hint: 'If you’re voted out, they go with you.', verb: 'Leave a candle for' },
  hunch: { label: 'Suspect', ask: 'Who do you suspect?', hint: 'You have nothing to do tonight. This changes nothing, but it keeps your role secret.', verb: 'Suspect' },
};

const named = (c) => (c ? cardName(c) : null);

export function noteText(n, nameOf) {
  const who = nameOf(n.target);
  switch (n.kind) {
    case 'heal': return n.saved ? `You treated ${who} after an attack and saved their life.` : `You treated ${who}. They hadn’t been attacked.`;
    case 'visited': return 'A doctor came to see you.';
    case 'saved': return 'Someone attacked you, and a doctor saved you.';
    case 'block': return `You locked ${who} in for the night.`;
    case 'blocked': return 'The police kept you at home. Your plan failed.';
    case 'watch': return n.seen.length ? `You watched ${who}’s house. Visitors: ${list(n.seen.map(nameOf))}.` : `You watched ${who}’s house. Nobody came.`;
    case 'search': return n.cards ? `${cap(who)} is one of these: ${n.cards.map(named).join(' or ')}.` : `${cap(who)}’s traces were cleaned away. You found nothing.`;
    case 'trap': return n.caught ? `Your trap for visitors of ${who} caught someone.` : `Your trap for visitors of ${who} stayed empty.`;
    case 'trapped': return `You walked into a trap at ${who}’s house. Your plan failed.`;
    case 'point': return n.card ? `${cap(who)}: ${named(n.card)}.` : `${cap(who)}’s traces were cleaned away. You found nothing.`;
    case 'provoke': return `You provoked the village. ${cap(who)} starts the vote with two votes.`;
    case 'track': return n.went ? `${cap(who)}’s footprints lead to ${nameOf(n.went)}.` : `${cap(who)} didn’t leave any footprints.`;
    case 'clean': return `You cleaned up after ${who}.`;
    case 'blame': return `You framed ${who}.`;
    case 'shield': return n.hit ? 'Someone attacked you, but your shield held.' : 'You used a shield. Nobody attacked you.';
    case 'plant': return `You planted dynamite at ${who}’s house.`;
    case 'detonate': return `You set off the dynamite at ${list(n.targets.map(nameOf))}.`;
    case 'steal': return `You attacked ${who}, but couldn’t take their place.`;
    case 'stole': return `You killed ${who} and took their place. You are now: ${named(n.card)}.`;
    case 'strike': return n.ok ? `Lightning struck ${who}. They were the ${ROLES[n.guess].name}.` : `${cap(who)} wasn’t the ${ROLES[n.guess].name}. The lightning struck you.`;
    case 'candle': return `You left a candle at ${who}’s door.`;
    case 'stab': return n.ok ? `You killed ${who}.` : `You attacked ${who}, but they survived.`;
    case 'kill': return n.ok ? `${cap(nameOf(n.by))} killed ${who}.` : `${cap(nameOf(n.by))} attacked ${who}, but they survived.`;
    case 'killed': return 'You were killed.';
    default: return '';
  }
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const WIN = {
  innocent: ['The village wins', 'Every threat is gone.'],
  impostor: ['The impostors win', 'They make up at least half of the living.'],
  killer: ['The Serial Killer wins', 'There is nobody left to stop them.'],
  bomber: ['The Bomber wins', 'There is nobody left to stop them.'],
  sorcerer: ['The Sorcerer wins', 'There is nobody left to stop them.'],
  thief: ['The Thief wins', 'There is nobody left to rob.'],
  nobody: ['Nobody wins', 'No side was left standing, or nobody died for six rounds.'],
};
