// The rules of Hushwick. No network, no timers: everything here is testable on its own.
import {
  ROLES, ALL_CARDS, BELIEFS, card, readCard, cardsOf, maxImpostors, maxNeutrals,
} from '../public/js/roles.js';

export const shuffle = (list, rng = Math.random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

const INSANE = card('innocent', 'insane');
const QUIET_NEUTRALS = ['survivor', 'haunter', 'thief'].map((r) => card('neutral', r));
const DRAW_AFTER = 6; // rounds in a row without a death

// ---- Dealing ----

const poolFor = (side, n, settings) => {
  const all = cardsOf(side);
  const on = all.filter((c) => !settings.off.includes(c));
  // In a small village, a second killer ends the game before anyone has talked.
  if (side === 'neutral') return n <= 6 ? on.filter((c) => QUIET_NEUTRALS.includes(c)) : on;
  return on.length ? on : all;
};

const counts = (n, settings) => {
  const impostors = Math.min(settings.impostors, maxImpostors(n));
  const neutrals = Math.min(settings.neutrals, maxNeutrals(n, impostors), poolFor('neutral', n, settings).length);
  return { impostors, neutrals };
};

export function dealCards(n, settings, rng = Math.random) {
  if (settings.deck === 'custom') return shuffle(settings.cards, rng);
  const { impostors, neutrals } = counts(n, settings);
  // Every card is used once before any is used twice. There is never a second Insane.
  const draw = (side, howMany) => {
    const base = poolFor(side, n, settings).filter((c) => c !== INSANE);
    const pool = base.length ? base : cardsOf(side).filter((c) => c !== INSANE);
    const got = [];
    while (got.length < howMany) got.push(...shuffle(pool, rng));
    return got.slice(0, howMany);
  };
  const insane = settings.off.includes(INSANE) ? [] : [INSANE];
  return shuffle([
    ...draw('impostor', impostors), ...draw('neutral', neutrals),
    ...insane, ...draw('innocent', n - impostors - neutrals - insane.length),
  ], rng);
}

/** Every card that could be in this game. Players may see this list. */
export function possibleCards(n, settings) {
  if (settings.deck === 'custom') return ALL_CARDS.filter((c) => settings.cards.includes(c));
  const able = ['innocent', 'impostor', ...(counts(n, settings).neutrals ? ['neutral'] : [])].flatMap((s) => poolFor(s, n, settings));
  return ALL_CARDS.filter((c) => able.includes(c));
}

const believe = (g) => pick(BELIEFS.filter((r) => g.possible.includes(card('innocent', r))), g.rng) ?? pick(BELIEFS, g.rng);

export function createGame(ids, settings, rng = Math.random) {
  const cards = dealCards(ids.length, settings, rng);
  const g = {
    settings, rng,
    possible: possibleCards(ids.length, settings),
    players: new Map(),
    phase: 'reveal', night: 0,
    actions: new Map(), votes: new Map(), voteKind: 'out', ready: new Set(),
    provoked: new Map(), mayor: null, haunting: null, calm: 0,
    news: null, verdict: null, winner: null, winners: [],
  };
  ids.forEach((id, i) => {
    const { side, role } = readCard(cards[i]);
    const believes = role === 'insane' ? believe(g) : role;
    g.players.set(id, {
      id, side, role, believes, uses: ROLES[believes].uses ?? null, alive: true, left: false, last: null,
      cleaned: false, blamed: null, bombs: [], candle: null, haunted: false, shown: null, log: [],
    });
  });
  return g;
}

export const living = (g) => [...g.players.values()].filter((p) => p.alive);
export const isImpostor = (p) => p.side === 'impostor';

// ---- Night choices ----

const ABILITY = {
  doctor: 'heal', police: 'block', lookout: 'watch', investigator: 'search', trapper: 'trap', snitch: 'point',
  provoker: 'provoke', tracker: 'track', cleaner: 'clean', blamer: 'blame', survivor: 'shield', killer: 'stab',
  bomber: 'plant', thief: 'steal', sorcerer: 'strike', haunter: 'candle',
};
const NO_TARGET = new Set(['shield', 'detonate']);
const ATTACKS = new Set(['kill', 'stab', 'steal', 'strike', 'detonate']);

/** What this player can do tonight: a list of { mode, targets }. targets is null when none is needed. */
export function optionsFor(g, id) {
  const p = g.players.get(id);
  if (!p?.alive || g.phase !== 'night') return [];
  const others = living(g).filter((t) => t.id !== id);
  const list = [];
  const quiet = g.settings.quietFirst && g.night === 1;
  const add = (mode, ok = () => true) => {
    if (quiet && ATTACKS.has(mode)) return;
    const targets = NO_TARGET.has(mode) ? null : others.filter(ok).map((t) => t.id);
    if (!targets || targets.length) list.push({ mode, targets });
  };
  const mode = ABILITY[p.believes];
  if (isImpostor(p)) add('kill', (t) => !isImpostor(t));
  if (p.uses !== 0) {
    if (mode === 'heal' || mode === 'block') add(mode, (t) => t.id !== p.last);
    else if (mode === 'plant') add(mode, (t) => !p.bombs.includes(t.id));
    else add(mode);
  }
  if (p.believes === 'bomber' && p.bombs.some((b) => g.players.get(b).alive)) add('detonate');
  // Nothing to do tonight? A harmless question, so everyone in the room is tapping.
  if (!list.length) list.push({ mode: 'hunch', targets: others.map((t) => t.id) });
  return list;
}

/** Choose for tonight. mode "stay" does nothing. Returns whether it was accepted. */
export function act(g, id, { mode, target = null, guess = null } = {}) {
  const options = optionsFor(g, id);
  if (!options.length) return false;
  if (mode === 'stay') { g.actions.set(id, { mode, target: null, guess: null }); return true; }
  const option = options.find((o) => o.mode === mode);
  if (!option || (option.targets && !option.targets.includes(target))) return false;
  if (mode === 'strike' && !(typeof guess === 'string' && Object.hasOwn(ROLES, guess))) return false;
  g.actions.set(id, { mode, target: option.targets ? target : null, guess: mode === 'strike' ? guess : null });
  return true;
}

export function startNight(g) {
  g.phase = 'night';
  g.night += 1;
  g.actions = new Map();
  g.provoked = new Map();
  g.news = null;
  g.verdict = null;
}

// ---- What a role looks like to others ----

/** The card others find when they check a player. null means it was cleaned away. */
function looksLike(p) {
  if (p.cleaned) return null;
  return p.blamed ?? card(p.side, p.believes);
}

/** Two cards, one innocent and one not. One of them is the given card. */
function twoCards(g, look) {
  const good = readCard(look).side === 'innocent';
  const fits = (c) => (readCard(c).side === 'innocent') !== good && c !== INSANE && readCard(c).role !== readCard(look).role;
  return shuffle([look, pick(g.possible.filter(fits), g.rng) ?? pick(ALL_CARDS.filter(fits), g.rng)], g.rng);
}

function kill(g, id, hidden = false) {
  const p = g.players.get(id);
  p.alive = false;
  p.shown = hidden ? null : looksLike(p);
}

// ---- Resolving a night ----

export function resolveNight(g) {
  const { rng } = g;
  const alive = shuffle(living(g), rng); // roles in the same step act in random order
  const get = (id) => g.players.get(id);
  const chosen = new Map(alive.map((p) => [p.id, g.actions.get(p.id) ?? { mode: 'stay', target: null }]));
  const doing = (mode) => alive.filter((p) => chosen.get(p.id).mode === mode);
  const aim = (p) => chosen.get(p.id).target;
  const note = (id, kind, extra = {}) => get(id).log.push({ night: g.night, kind, ...extra });
  const sane = (p) => p.role !== 'insane';

  const stopped = new Map(); // id -> 'blocked', 'trapped' or 'dead'. Their ability fails.
  const works = (p) => !stopped.has(p.id);
  const attacks = [];        // { by, to, kind }
  const doomed = new Set();  // killed in a way that nothing can stop

  // 1. The Haunter's revenge, then the Sorcerer's lightning.
  if (g.haunting) {
    const { by, to } = g.haunting;
    if (get(to).alive) { doomed.add(to); get(by).haunted = true; }
    g.haunting = null;
  }
  const strikers = doing('strike').filter((p) => !doomed.has(p.id));
  for (const p of strikers) {
    const { target, guess } = chosen.get(p.id);
    const ok = get(target).role === guess;
    note(p.id, 'strike', { target, guess, ok });
    doomed.add(ok ? target : p.id);
  }
  for (const id of doomed) stopped.set(id, 'dead');

  // 2. The Serial Killer strikes before anyone leaves home.
  for (const p of doing('stab')) if (!doomed.has(p.id)) attacks.push({ by: p.id, to: aim(p), kind: 'stab' });
  for (const { to } of attacks) if (!['sorcerer', 'killer'].includes(get(to).role)) stopped.set(to, 'dead');

  // 3. The Police lock doors. Then everyone who still can goes out, and the traps catch one visitor each.
  for (const p of doing('block')) {
    const to = aim(p);
    if (!works(p)) continue;
    note(p.id, 'block', { target: to }); // they can't tell whether it did anything
    if (!sane(p) || stopped.has(to) || ['stab', 'strike', 'detonate'].includes(chosen.get(to).mode)) continue;
    stopped.set(to, 'blocked');
    note(to, 'blocked');
  }
  const HOME = ['stay', 'hunch', 'stab', 'strike']; // the last two leave no trace
  const visits = alive.filter((p) => aim(p) && works(p) && !HOME.includes(chosen.get(p.id).mode)).map((p) => ({ id: p.id, to: aim(p) }));
  for (const p of doing('trap')) {
    if (!works(p) || !sane(p)) continue;
    const prey = pick(visits.filter((v) => v.to === aim(p) && !stopped.has(v.id)
      && !['trap', 'block'].includes(chosen.get(v.id).mode)), rng);
    if (prey) { stopped.set(prey.id, 'trapped'); note(prey.id, 'trapped', { target: prey.to }); }
    note(p.id, 'trap', { target: aim(p), caught: Boolean(prey) });
  }
  for (const p of doing('trap')) if (works(p) && !sane(p)) note(p.id, 'trap', { target: aim(p), caught: rng() < 0.4 });

  // 4. Dynamite.
  for (const p of doing('plant')) if (works(p)) { p.bombs.push(aim(p)); note(p.id, 'plant', { target: aim(p) }); }
  for (const p of doing('detonate')) {
    if (!works(p)) continue;
    const targets = p.bombs.filter((b) => get(b).alive);
    for (const to of targets) attacks.push({ by: p.id, to, kind: 'bomb' });
    note(p.id, 'detonate', { targets });
    p.bombs = [];
  }

  // 5. Impostors: each one either kills or uses their ability.
  for (const p of doing('kill')) if (works(p)) attacks.push({ by: p.id, to: aim(p), kind: 'kill' });
  for (const p of doing('blame')) {
    if (!works(p)) continue;
    const twin = card('impostor', get(aim(p)).believes);
    get(aim(p)).blamed = ALL_CARDS.includes(twin) ? twin : pick(cardsOf('impostor'), rng);
    note(p.id, 'blame', { target: aim(p) });
  }
  for (const p of doing('clean')) if (works(p)) { get(aim(p)).cleaned = true; note(p.id, 'clean', { target: aim(p) }); }

  // 6. The Thief.
  for (const p of doing('steal')) if (works(p)) attacks.push({ by: p.id, to: aim(p), kind: 'steal' });

  // 7. Doctors. 8. Shields and provocations.
  const shielded = new Set(doing('shield').filter(works).map((p) => p.id));
  for (const id of shielded) note(id, 'shield', { hit: attacks.some((a) => a.to === id) });
  const struck = new Set(attacks.filter(({ to, kind }) => {
    if (get(to).role === 'sorcerer' || shielded.has(to)) return false;
    return !(kind === 'steal' && get(to).role === 'survivor'); // a Survivor can't be robbed
  }).map((a) => a.to));
  const healed = new Set(doing('heal').filter((p) => works(p) && sane(p)).map(aim));
  const saved = new Set([...struck].filter((id) => healed.has(id) && !doomed.has(id)));
  const dead = new Set([...doomed, ...[...struck].filter((id) => !saved.has(id))]);
  for (const p of doing('heal')) {
    if (!works(p)) continue;
    note(p.id, 'heal', { target: aim(p), saved: sane(p) && saved.has(aim(p)) });
    if (!dead.has(aim(p))) note(aim(p), saved.has(aim(p)) ? 'saved' : 'visited');
  }
  for (const p of doing('provoke')) {
    if (!works(p) || dead.has(aim(p))) continue;
    if (sane(p)) g.provoked.set(aim(p), (g.provoked.get(aim(p)) ?? 0) + 2);
    note(p.id, 'provoke', { target: aim(p) });
  }

  // 9. Investigators and Snitches. 10. Lookouts and Trackers. The Insane get something plausible and false.
  const falseCard = (t) => pick(g.possible.filter((c) => c !== looksLike(t) && c !== INSANE), rng)
    ?? pick(ALL_CARDS.filter((c) => c !== looksLike(t)), rng);
  const falsePair = (t) => {
    let two;
    for (let i = 0; i < 40; i++) { two = twoCards(g, falseCard(t)); if (!two.includes(looksLike(t))) break; }
    return two;
  };
  const besides = (...not) => alive.filter((o) => !not.includes(o.id)).map((o) => o.id);
  const pointing = [];
  for (const p of doing('search').filter(works)) {
    const t = get(aim(p));
    const look = looksLike(t);
    note(p.id, 'search', { target: t.id, cards: sane(p) ? look && twoCards(g, look) : falsePair(t) });
  }
  for (const p of doing('point').filter(works)) {
    const t = get(aim(p));
    note(p.id, 'point', { target: t.id, card: sane(p) ? looksLike(t) : falseCard(t) });
    if (!dead.has(p.id)) pointing.push({ by: p.id, to: t.id });
  }
  for (const p of doing('watch').filter(works)) {
    const truth = visits.filter((v) => v.to === aim(p) && v.id !== p.id).map((v) => v.id);
    let seen = truth;
    if (!sane(p)) {
      const pool = shuffle(besides(p.id, aim(p)), rng);
      seen = pool.slice(0, Math.floor(rng() * 3));
      if (seen.length === truth.length && seen.every((s) => truth.includes(s))) seen = seen.length ? [] : pool.slice(0, 1);
    }
    note(p.id, 'watch', { target: aim(p), seen: shuffle(seen, rng) });
  }
  for (const p of doing('track').filter(works)) {
    const truth = visits.find((v) => v.id === aim(p))?.to ?? null;
    note(p.id, 'track', { target: aim(p), went: sane(p) ? truth : pick([null, ...besides(aim(p))].filter((x) => x !== truth), rng) ?? null });
  }
  for (const p of doing('candle').filter(works)) { p.candle = aim(p); note(p.id, 'candle', { target: aim(p) }); }

  // Limited abilities are spent, except a provocation whose target died.
  for (const p of alive) {
    const { mode, target } = chosen.get(p.id);
    p.last = target;
    if (p.uses > 0 && mode === ABILITY[p.believes] && works(p) && !(mode === 'provoke' && dead.has(target))) p.uses -= 1;
  }

  // Deaths. A Serial Killer's victims can't be identified.
  const firstHit = (id) => attacks.find((a) => a.to === id);
  const deaths = shuffle([...dead], rng);
  for (const id of deaths) {
    kill(g, id, !doomed.has(id) && firstHit(id).kind === 'stab');
    note(id, 'killed');
  }
  for (const { by, to, kind } of attacks) {
    const ok = dead.has(to) && !doomed.has(to);
    if (kind === 'stab') note(by, 'stab', { target: to, ok });
    if (kind === 'kill') for (const m of alive.filter(isImpostor)) note(m.id, 'kill', { by, target: to, ok });
    if (kind === 'steal') {
      if (ok && firstHit(to).by === by && get(by).alive) takeOver(g, get(by), get(to), note);
      else note(by, 'steal', { target: to });
    }
  }

  g.calm = deaths.length ? 0 : g.calm + 1;
  g.phase = 'news';
  g.news = { night: g.night, dead: deaths, pointing };
  settle(g, true);
}

/** The Thief becomes their victim: role, side, and whatever the victim had left. */
function takeOver(g, thief, victim, note) {
  const insane = victim.role === 'insane';
  thief.role = victim.role;
  thief.side = victim.side;
  thief.believes = insane ? believe(g) : victim.role;
  thief.uses = insane ? ROLES[thief.believes].uses ?? null : victim.uses;
  thief.bombs = victim.bombs.filter((b) => b !== thief.id);
  thief.candle = victim.candle === thief.id ? null : victim.candle;
  thief.last = null;
  note(thief.id, 'stole', { target: victim.id, card: card(thief.side, thief.believes) });
  if (victim.role === 'investigator') {
    thief.log.push(...victim.log.filter((n) => n.kind === 'search'));
    thief.log.sort((x, y) => x.night - y.night);
  }
}

// ---- Votes ----

/** kind "mayor" elects a mayor, whose vote then weighs one and a half. kind "out" sends someone away. */
export function startVote(g, kind = 'out') {
  g.phase = 'vote';
  g.voteKind = kind;
  g.votes = new Map();
}

/** target is a player id, or null for nobody. A vote can't be taken back. */
export function castVote(g, id, target) {
  if (g.phase !== 'vote' || !g.players.get(id)?.alive || g.votes.has(id)) return false;
  if (target !== null && !g.players.get(target)?.alive) return false;
  if (g.voteKind === 'out' && target === id) return false;
  g.votes.set(id, target);
  return true;
}

const weight = (g, id) => (g.mayor === id ? 1.5 : 1);

/** How many votes send somebody away: more than half of the living, whether or not they voted. */
export function votesNeeded(g) {
  const total = living(g).reduce((sum, p) => sum + weight(g, p.id), 0);
  const step = g.players.get(g.mayor)?.alive ? 0.5 : 1;
  return (Math.floor(total / 2 / step) + 1) * step;
}

export function resolveVote(g) {
  const cast = [...g.votes].filter(([id]) => g.players.get(id).alive);
  const votes = Object.fromEntries(cast);
  const tally = new Map(g.voteKind === 'out' ? [...g.provoked].filter(([id]) => g.players.get(id).alive) : []);
  for (const [id, t] of cast) if (t !== null && g.players.get(t).alive) tally.set(t, (tally.get(t) ?? 0) + weight(g, id));
  const best = Math.max(0, ...tally.values());
  const top = [...tally].filter(([, n]) => n === best).map(([id]) => id);
  const only = top.length === 1 ? top[0] : null;
  g.phase = 'verdict';

  if (g.voteKind === 'mayor') {
    g.mayor = only;
    g.verdict = { kind: 'mayor', mayor: only, votes };
    return;
  }
  const need = votesNeeded(g);
  const out = best >= need ? only : null;
  g.verdict = { kind: 'out', out, need, votes, provoked: Object.fromEntries(g.provoked) };
  if (out) {
    const p = g.players.get(out);
    kill(g, out);
    g.calm = 0;
    if (p.role === 'haunter' && g.players.get(p.candle)?.alive) g.haunting = { by: out, to: p.candle };
  }
  settle(g);
}

/** Somebody left for good. */
export function removePlayer(g, id) {
  const p = g.players.get(id);
  if (!p || p.left) return;
  p.left = true;
  if (p.alive) kill(g, id);
  g.actions.delete(id);
  g.votes.delete(id);
  settle(g);
}

// ---- Winning ----

/** Who a living player fights for. Survivors and Haunters fight for nobody. */
const campOf = (p) => (p.side === 'neutral' ? (ROLES[p.role].hostile ? p.role : null) : p.side);

function settle(g, afterNight = false) {
  if (g.winner) return;
  const alive = living(g);
  const size = (c) => alive.filter((p) => campOf(p) === c).length;
  const camps = [...new Set(alive.map(campOf).filter(Boolean))];
  const threats = camps.filter((c) => c !== 'innocent');
  const survivors = alive.filter((p) => p.role === 'survivor').length;
  // With two players left, a provoked threat can still be voted out, so the village gets its chance.
  const lastChance = afterNight && alive.length === 2 && alive.some((p) => threats.includes(campOf(p)) && g.provoked.has(p.id));

  let winner = null;
  if (!threats.length) winner = camps.length ? 'innocent' : 'nobody';
  else if (threats.length === 1 && !lastChance) {
    const [c] = threats;
    const against = alive.length - size(c);
    if (c === 'impostor' ? size(c) >= against : against - survivors <= (c === 'thief' ? 0 : 1)) winner = c;
  }
  if (!winner && g.calm >= DRAW_AFTER) winner = 'nobody';
  if (!winner) return;
  g.winner = winner;
  g.winners = [...g.players.values()].filter((p) => {
    if (p.left) return false;
    if (p.haunted) return true;
    if (p.role === 'survivor') return p.alive;
    if (winner === 'innocent' || winner === 'impostor') return p.side === winner;
    return p.alive && p.role === winner;
  }).map((p) => p.id);
}

/**
 * Who hears whom, for voice and for text chat. Anyone who is not a living player
 * (dead, or waiting for the next game) hears the living but is only heard by others like them.
 */
export function canHear(g, listener, speaker) {
  if (!g || g.phase === 'end') return true;
  const lives = (id) => Boolean(g.players.get(id)?.alive);
  if (!lives(speaker)) return !lives(listener);
  return g.phase !== 'night' && g.phase !== 'reveal';
}
