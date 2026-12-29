// The rules of Hushwick. No network, no timers: everything here is testable on its own.
import { ROLES, POWER_ROLES, maxImpostors } from '../public/js/roles.js';

export const shuffle = (list, rng = Math.random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** Decide which roles are in the game for n players. */
export function dealRoles(n, settings, rng = Math.random) {
  const on = new Set(settings.roles);
  const impostors = Math.min(settings.impostors, maxImpostors(n));
  const roles = ['impostor'];
  for (let i = 1; i < impostors; i++) {
    roles.push(i === 1 && on.has('silencer') ? 'silencer' : 'impostor');
  }
  // The Insane is the heart of the game, so it gets a seat first. The rest are drawn.
  if (on.has('insane') && roles.length < n) roles.push('insane');
  const pool = shuffle([...POWER_ROLES, 'fool'].filter((r) => on.has(r)), rng);
  while (roles.length < n) roles.push(pool.pop() ?? 'villager');
  return shuffle(roles, rng);
}

/** Every role that could be in a game like this. Players may see this list. */
export function possibleRoles(n, settings) {
  const on = settings.roles;
  const impostors = Math.min(settings.impostors, maxImpostors(n));
  const extras = [...POWER_ROLES, 'insane', 'fool'].filter((r) => on.includes(r));
  const list = [...extras, 'impostor'];
  if (impostors > 1 && on.includes('silencer')) list.push('silencer');
  if (extras.length < n - impostors) list.unshift('villager');
  return list;
}

export function createGame(ids, settings, rng = Math.random) {
  const roles = dealRoles(ids.length, settings, rng);
  const beliefs = POWER_ROLES.filter((r) => settings.roles.includes(r));
  const players = new Map(ids.map((id, i) => [id, {
    id,
    role: roles[i],
    believes: roles[i] === 'insane' ? pick(beliefs.length ? beliefs : POWER_ROLES, rng) : roles[i],
    alive: true,
    left: false,
    lastTarget: null,
    log: [],
  }]));
  return {
    settings, rng, players,
    possible: possibleRoles(ids.length, settings),
    phase: 'reveal', night: 0,
    actions: new Map(), votes: new Map(), ready: new Set(), silenced: new Set(),
    news: null, verdict: null, winner: null, winners: [],
  };
}

export const living = (g) => [...g.players.values()].filter((p) => p.alive);
export const isImpostor = (p) => ROLES[p.role].team === 'impostor';

/** What this player is asked to do tonight. It is based on the role they believe in. */
export function promptFor(g, id) {
  const p = g.players.get(id);
  if (!p?.alive || g.phase !== 'night') return null;
  if (p.believes === 'impostor') return g.settings.quietFirst && g.night === 1 ? 'hunch' : 'impostor';
  if (p.believes === 'villager' || p.believes === 'fool') return 'hunch';
  return p.believes;
}

export function targetsFor(g, id) {
  const prompt = promptFor(g, id);
  if (!prompt) return [];
  const me = g.players.get(id);
  return living(g).filter((t) => {
    if (prompt === 'doctor') return t.id !== me.lastTarget;
    if (t.id === id) return false;
    if (prompt === 'impostor') return !isImpostor(t);
    if (prompt === 'silencer') return !isImpostor(t) && t.id !== me.lastTarget;
    return true;
  }).map((t) => t.id);
}

/** target is a player id, or null to stay home. Returns whether it was accepted. */
export function act(g, id, target) {
  if (!promptFor(g, id)) return false;
  if (target !== null && !targetsFor(g, id).includes(target)) return false;
  g.actions.set(id, target);
  return true;
}

export function startNight(g) {
  g.phase = 'night';
  g.night += 1;
  g.actions = new Map();
  g.silenced = new Set();
  g.news = null;
  g.verdict = null;
}

const topChoices = (values) => {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const best = Math.max(0, ...counts.values());
  return [...counts].filter(([, n]) => n === best).map(([v]) => v);
};

export function resolveNight(g) {
  const { rng } = g;
  const alive = living(g);
  const target = (p) => g.actions.get(p.id) ?? null;
  const prompts = new Map(alive.map((p) => [p.id, promptFor(g, p.id)]));
  const note = (id, kind, extra = {}) => g.players.get(id).log.push({ night: g.night, kind, ...extra });
  const sane = (role) => alive.filter((p) => p.role === role && target(p));

  // Traps are out before the police walk, so a trapped house also protects from being locked up.
  const jailed = new Set();
  const setTraps = new Map(sane('trapper').map((p) => [target(p), p.id]));
  for (const cop of sane('police')) if (!setTraps.has(target(cop))) jailed.add(target(cop));
  const traps = new Map([...setTraps].filter(([, trapper]) => !jailed.has(trapper)));

  // One impostor does the killing, picked from those who voted for the victim.
  const killers = alive.filter((p) => prompts.get(p.id) === 'impostor' && target(p) && !jailed.has(p.id));
  const victimId = killers.length ? pick(topChoices(killers.map(target)), rng) : null;
  const killer = victimId ? pick(killers.filter((p) => target(p) === victimId), rng) : null;

  // Who walks where tonight. The Insane really do walk; they just achieve nothing.
  const visits = alive.filter((p) => {
    const prompt = prompts.get(p.id);
    if (prompt === 'hunch' || !target(p) || jailed.has(p.id)) return false;
    return prompt !== 'impostor' || p === killer;
  }).map((p) => ({ id: p.id, role: p.role, to: target(p) }));
  const caught = new Set(visits.filter((v) => traps.has(v.to) && traps.get(v.to) !== v.id).map((v) => v.id));
  const done = (role) => visits.filter((v) => v.role === role && !caught.has(v.id));

  const guarded = new Set(done('doctor').map((v) => v.to));
  const silenced = new Set(done('silencer').map((v) => v.to));
  const struck = killer && !caught.has(killer.id) ? victimId : null;
  const dead = struck && !guarded.has(struck) ? struck : null;

  for (const p of alive) {
    const to = target(p);
    const prompt = prompts.get(p.id);
    if (p.role !== 'villager') p.lastTarget = to;
    if (jailed.has(p.id)) { note(p.id, 'jailed'); continue; }
    if (caught.has(p.id)) { note(p.id, 'trapped', { target: to }); continue; }
    if (!to || prompt === 'hunch') continue;
    const fake = p.role === 'insane';
    const others = alive.filter((o) => o.id !== p.id && o.id !== to).map((o) => o.id);

    if (prompt === 'doctor') {
      const saved = fake ? !dead && rng() < 0.15 : struck === to;
      note(p.id, 'doctor', { target: to, saved });
    } else if (prompt === 'police') {
      note(p.id, 'police', { target: to });
    } else if (prompt === 'investigator') {
      const truth = g.players.get(to).role;
      const decoys = shuffle(g.possible.filter((r) => r !== truth), rng);
      const found = fake ? decoys.slice(0, 2) : [truth, decoys[0]];
      note(p.id, 'investigator', { target: to, roles: shuffle(found, rng) });
    } else if (prompt === 'lookout') {
      const truth = visits.filter((v) => v.to === to && v.id !== p.id).map((v) => v.id);
      let seen = truth;
      if (fake) {
        // Something plausible that is not what happened.
        seen = shuffle(others, rng).slice(0, Math.floor(rng() * 3));
        const same = seen.length === truth.length && seen.every((s) => truth.includes(s));
        if (same) seen = seen.length ? [] : others.slice(0, 1);
      }
      note(p.id, 'lookout', { target: to, seen: shuffle(seen, rng) });
    } else if (prompt === 'trapper') {
      const count = visits.filter((v) => v.to === to && v.id !== p.id).length;
      note(p.id, 'trapper', { target: to, caught: fake ? (count ? 0 : Math.floor(rng() * 2)) : count });
    } else if (prompt === 'silencer') {
      note(p.id, 'silencer', { target: to });
    }
  }
  if (killer && !caught.has(killer.id)) {
    for (const p of alive.filter(isImpostor)) note(p.id, 'kill', { target: victimId, ok: Boolean(dead) });
  }
  if (struck && !dead) note(struck, 'survived');
  if (dead) { note(dead, 'killed'); g.players.get(dead).alive = false; }
  g.silenced = new Set([...silenced].filter((id) => g.players.get(id).alive));
  for (const id of g.silenced) note(id, 'silenced');

  g.phase = 'news';
  g.news = { night: g.night, dead, silenced: [...g.silenced] };
  settle(g);
}

export function startVote(g) {
  g.phase = 'vote';
  g.votes = new Map();
}

export function castVote(g, id, target) {
  if (g.phase !== 'vote' || !g.players.get(id)?.alive) return false;
  if (target !== null && (target === id || !g.players.get(target)?.alive)) return false;
  g.votes.set(id, target);
  return true;
}

/** Most votes goes. A tie, or most votes for nobody, puts nobody out. */
export function resolveVote(g) {
  const cast = [...g.votes].filter(([id]) => g.players.get(id).alive);
  const top = topChoices(cast.map(([, t]) => t));
  const out = top.length === 1 ? top[0] : null;
  g.verdict = { out, votes: Object.fromEntries(cast) };
  g.phase = 'verdict';
  if (out) {
    const p = g.players.get(out);
    p.alive = false;
    if (p.role === 'fool') { g.winner = 'fool'; g.winners = [out]; return; }
  }
  settle(g);
}

/** Somebody left for good. */
export function removePlayer(g, id) {
  const p = g.players.get(id);
  if (!p || p.left) return;
  p.left = true;
  p.alive = false;
  g.actions.delete(id);
  g.votes.delete(id);
  settle(g);
}

/** Hand over the killing if needed, then see whether a side has won. */
function settle(g) {
  const alive = living(g);
  const bad = alive.filter(isImpostor);
  if (bad.length && !bad.some((p) => p.role === 'impostor')) {
    bad[0].role = bad[0].believes = 'impostor';
    bad[0].log.push({ night: g.night, kind: 'promoted' });
  }
  if (g.winner) return;
  if (!bad.length) g.winner = 'innocent';
  else if (bad.length * 2 >= alive.length) g.winner = 'impostor';
  if (g.winner) {
    g.winners = [...g.players.values()].filter((p) => ROLES[p.role].team === g.winner && !p.left).map((p) => p.id);
  }
}

/**
 * Who hears whom, for voice and for text chat. Anyone who is not a living player
 * (dead, or waiting for the next game) hears the living but is only heard by others like them.
 */
export function canHear(g, listener, speaker) {
  if (!g || g.phase === 'end') return true;
  const lives = (id) => Boolean(g.players.get(id)?.alive);
  if (!lives(speaker)) return !lives(listener);
  if (g.phase === 'night' || g.phase === 'reveal') return false;
  return !g.silenced.has(speaker);
}
