// Everything the game says about what happened.
import { ROLES } from './roles.js';

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export const NIGHT_PROMPTS = {
  hunch: ['Who do you suspect?', 'This does nothing. It keeps your role secret while everyone taps.'],
  doctor: ['Whose house do you guard?', 'If the impostors strike there, that player lives.'],
  police: ['Who do you lock up?', 'Their plan for tonight won’t happen.'],
  investigator: ['Whose house do you search?', 'You’ll learn two roles. One of them is theirs.'],
  lookout: ['Whose house do you watch?', 'You’ll see everyone who visits.'],
  trapper: ['Where do you set the trap?', 'It catches everyone who visits.'],
  impostor: ['Who do you kill?', 'If your team disagrees, the most votes count.'],
  silencer: ['Whose voice do you take?', 'They can’t talk tomorrow.'],
};

export function noteText(n, nameOf) {
  const who = nameOf(n.target);
  switch (n.kind) {
    case 'doctor': return n.saved ? `You guarded ${who}. The impostors came, and you saved them.` : `You guarded ${who}. Nobody attacked.`;
    case 'police': return `You locked ${who} up for the night.`;
    case 'investigator': return `You searched ${who}’s house. They are ${list(n.roles.map((r) => ROLES[r].name)).replace(' and ', ' or ')}.`;
    case 'lookout': return n.seen.length ? `You watched ${who}’s house. Visitors: ${list(n.seen.map(nameOf))}.` : `You watched ${who}’s house. Nobody came.`;
    case 'trapper': return n.caught ? `Your trap at ${who}’s house caught ${n.caught === 1 ? 'one visitor' : `${n.caught} visitors`}.` : `Your trap at ${who}’s house stayed empty.`;
    case 'silencer': return `You took ${who}’s voice.`;
    case 'kill': return n.ok ? `Your team killed ${who}.` : `Your team struck ${who}, but they survived.`;
    case 'jailed': return 'You were locked up all night. Your plan failed.';
    case 'trapped': return `You walked into a trap at ${who}’s house. Your plan failed.`;
    case 'silenced': return 'Someone took your voice. You can’t talk today, but you can vote.';
    case 'survived': return 'The impostors attacked you, but a doctor saved you.';
    case 'killed': return 'The impostors killed you.';
    case 'promoted': return 'No Impostor is left, so from now on you do the killing.';
    default: return '';
  }
}

export const WIN = {
  innocent: ['The innocents win', 'Every impostor is out of the village.'],
  impostor: ['The impostors win', 'They make up half of the living, and nobody can stop them.'],
  fool: ['The Fool wins', 'You voted out the one person who wanted it.'],
};
