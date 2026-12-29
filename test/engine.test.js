import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { ALL_CARDS, ROLES, readCard, suggestedImpostors, suggestedNeutrals } from '../public/js/roles.js';

const base = { deck: 'auto', cards: [], off: [], impostors: 1, neutrals: 0, quietFirst: false };

/** Build a game with fixed roles: { a: 'doctor', b: 'impostor:police', c: 'insane:police' } */
function game(roles, settings = {}) {
  const ids = Object.keys(roles);
  const g = E.createGame(ids, { ...base, ...settings });
  g.possible = ALL_CARDS;
  for (const [id, r] of Object.entries(roles)) {
    let [side, role] = r.includes(':') && !r.startsWith('insane') ? r.split(':') : [null, r.split(':')[0]];
    side ??= ROLES[role].sides[0];
    const believes = role === 'insane' ? r.split(':')[1] : role;
    Object.assign(g.players.get(id), { side, role, believes, uses: ROLES[believes].uses ?? null });
  }
  return g;
}
/** acts: { a: 'heal b', c: 'stay', d: 'strike a police' } */
function night(g, acts) {
  E.startNight(g);
  for (const [id, s] of Object.entries(acts)) {
    const [mode, target = null, guess = null] = s.split(' ');
    assert.ok(E.act(g, id, { mode, target, guess }), `${id}: ${s} refused; ${JSON.stringify(E.optionsFor(g, id))}`);
  }
  E.resolveNight(g);
}
function vote(g, votes) {
  E.startVote(g);
  for (const [id, t] of Object.entries(votes)) assert.ok(E.castVote(g, id, t));
  E.resolveVote(g);
}
const last = (g, id, kind) => g.players.get(id).log.filter((l) => l.kind === kind).at(-1);
const alive = (g, id) => g.players.get(id).alive;
const shown = (g, id) => g.players.get(id).shown;
// Bystanders that keep a game going while one thing is tested.
const crowd = { x: 'tracker', y: 'tracker', z: 'tracker' };

test('all 17 roles are there, and seven of them on both sides', () => {
  assert.equal(Object.keys(ROLES).length, 17);
  assert.deepEqual(Object.keys(ROLES).filter((r) => ROLES[r].sides.length === 2),
    ['police', 'lookout', 'investigator', 'trapper', 'snitch', 'provoker', 'tracker']);
  assert.equal(ALL_CARDS.length, 24);
});

test('dealing: the right number per side, one insane, no surprises', () => {
  for (let n = 4; n <= 12; n++) for (let k = 0; k < 200; k++) {
    const s = { ...base, impostors: suggestedImpostors(n), neutrals: suggestedNeutrals(n) };
    const cards = E.dealCards(n, s);
    const count = (side) => cards.filter((c) => readCard(c).side === side).length;
    assert.equal(cards.length, n);
    assert.equal(count('impostor'), suggestedImpostors(n));
    assert.equal(count('neutral'), suggestedNeutrals(n));
    assert.equal(cards.filter((c) => c === 'innocent:insane').length, 1);
    const possible = E.possibleCards(n, s);
    assert.ok(cards.every((c) => possible.includes(c)));
    if (n <= 6) assert.ok(!cards.some((c) => /killer|bomber|sorcerer/.test(c)));
  }
});

test('dealing: switched off cards stay out, a custom deck is dealt as it is', () => {
  for (let k = 0; k < 100; k++) {
    const cards = E.dealCards(8, { ...base, impostors: 2, neutrals: 1, off: ['innocent:insane', 'neutral:thief', 'impostor:cleaner'] });
    assert.ok(!cards.some((c) => ['innocent:insane', 'neutral:thief', 'impostor:cleaner'].includes(c)));
  }
  const cards = ['innocent:doctor', 'innocent:doctor', 'impostor:police', 'neutral:sorcerer'];
  assert.deepEqual(E.dealCards(4, { ...base, deck: 'custom', cards }).sort(), [...cards].sort());
});

test('impostors: each one kills or uses their ability, so two can die in one night', () => {
  const g = game({ a: 'lookout', b: 'cleaner', c: 'impostor:police', d: 'doctor', ...crowd, e: 'tracker' });
  E.startNight(g);
  assert.deepEqual(E.optionsFor(g, 'b').map((o) => o.mode), ['kill', 'clean']);
  assert.ok(!E.optionsFor(g, 'b')[0].targets.includes('c'));
  E.act(g, 'b', { mode: 'kill', target: 'a' }); E.act(g, 'c', { mode: 'kill', target: 'd' });
  E.resolveNight(g);
  assert.deepEqual([...g.news.dead].sort(), ['a', 'd']);
  assert.equal(shown(g, 'a'), 'innocent:lookout');
});

test('doctor: saves, is told, not themself, not twice running', () => {
  const g = game({ a: 'lookout', b: 'cleaner', d: 'doctor', ...crowd });
  E.startNight(g);
  assert.equal(E.act(g, 'd', { mode: 'heal', target: 'd' }), false);
  g.night = 0;
  night(g, { b: 'kill a', d: 'heal a' });
  assert.ok(alive(g, 'a'));
  assert.equal(last(g, 'd', 'heal').saved, true);
  assert.ok(last(g, 'a', 'saved'));
  assert.equal(last(g, 'b', 'kill').ok, false);
  E.startNight(g);
  assert.equal(E.act(g, 'd', { mode: 'heal', target: 'a' }), false);
  assert.equal(E.act(g, 'd', { mode: 'heal', target: 'x' }), true);
});

test('insane doctor and insane police change nothing', () => {
  const g = game({ a: 'lookout', b: 'cleaner', d: 'insane:doctor', e: 'insane:police', ...crowd });
  night(g, { b: 'kill a', d: 'heal a', e: 'block b' });
  assert.equal(alive(g, 'a'), false);
  assert.equal(last(g, 'b', 'blocked'), undefined);
});

test('police: stop an ability, but not a Serial Killer, a Sorcerer or an explosion', () => {
  let g = game({ a: 'lookout', b: 'cleaner', c: 'police', ...crowd });
  night(g, { b: 'kill a', c: 'block b' });
  assert.ok(alive(g, 'a'));
  assert.ok(last(g, 'b', 'blocked'));
  E.startNight(g);
  assert.equal(E.act(g, 'c', { mode: 'block', target: 'b' }), false);

  g = game({ a: 'lookout', b: 'killer', c: 'police', d: 'cleaner', ...crowd });
  night(g, { b: 'stab a', c: 'block b' });
  assert.equal(alive(g, 'a'), false);
  g = game({ a: 'lookout', b: 'sorcerer', c: 'police', d: 'cleaner', ...crowd });
  night(g, { b: 'strike a lookout', c: 'block b' });
  assert.equal(alive(g, 'a'), false);
  g = game({ a: 'lookout', b: 'bomber', c: 'police', d: 'cleaner', ...crowd });
  night(g, { b: 'plant a' });
  night(g, { b: 'detonate', c: 'block b' });
  assert.equal(alive(g, 'a'), false);
  g = game({ a: 'lookout', b: 'bomber', c: 'police', d: 'cleaner', ...crowd });
  night(g, { b: 'plant a', c: 'block b' });
  assert.deepEqual(g.players.get('b').bombs, []);
});

test('lookout: sees visitors, not a Serial Killer or a Sorcerer, not people locked at home', () => {
  const g = game({ a: 'lookout', b: 'cleaner', c: 'police', d: 'killer', e: 'sorcerer', f: 'insane:doctor', h: 'impostor:tracker', ...crowd });
  night(g, { a: 'watch x', b: 'clean x', d: 'stab x', e: 'strike x doctor', f: 'heal x', h: 'track x', c: 'block h' });
  assert.deepEqual(last(g, 'a', 'watch').seen.sort(), ['b', 'f']);
});

test('tracker: finds where someone went, or that they stayed home', () => {
  const g = game({ a: 'tracker', b: 'cleaner', c: 'tracker', d: 'killer', e: 'tracker', ...crowd });
  night(g, { a: 'track b', b: 'kill x', c: 'track e', d: 'stab y', e: 'stay' });
  assert.equal(last(g, 'a', 'track').went, 'x');
  assert.equal(last(g, 'c', 'track').went, null);
});

test('investigator: one innocent card and one other, always including the truth', () => {
  for (let i = 0; i < 150; i++) {
    const g = game({ a: 'investigator', b: 'cleaner', c: 'thief', d: 'insane:police', e: 'investigator', f: 'investigator', ...crowd });
    night(g, { a: 'search b', e: 'search c', f: 'search d' });
    for (const [who, truth] of [['a', 'impostor:cleaner'], ['e', 'neutral:thief'], ['f', 'innocent:police']]) {
      const { cards } = last(g, who, 'search');
      assert.ok(cards.includes(truth), `${cards} lacks ${truth}`);
      assert.equal(cards.filter((c) => c.startsWith('innocent')).length, 1);
      assert.ok(!cards.includes('innocent:insane'));
    }
  }
});

test('insane information is always wrong', () => {
  for (let i = 0; i < 300; i++) {
    const g = game({ a: 'insane:investigator', b: 'cleaner', c: 'insane:snitch', d: 'insane:lookout', e: 'insane:tracker', ...crowd });
    night(g, { a: 'search b', c: 'point b', d: 'watch x', e: 'track b', b: i % 2 ? 'kill x' : 'stay' });
    assert.ok(!last(g, 'a', 'search').cards.includes('impostor:cleaner'));
    assert.notEqual(last(g, 'c', 'point').card, 'impostor:cleaner');
    assert.notDeepEqual(last(g, 'd', 'watch').seen, i % 2 ? ['b'] : []);
    assert.notEqual(last(g, 'e', 'track').went, i % 2 ? 'x' : null);
  }
});

test('insane notes look exactly like sane notes', () => {
  const acts = { doctor: 'heal', police: 'block', lookout: 'watch', investigator: 'search', trapper: 'trap', snitch: 'point', provoker: 'provoke', tracker: 'track' };
  for (const [role, mode] of Object.entries(acts)) {
    const shape = [role, `insane:${role}`].map((r) => {
      const g = game({ a: r, b: 'cleaner', ...crowd });
      night(g, { a: `${mode} x` });
      return g.players.get('a').log.map((l) => `${l.kind} ${Object.keys(l)}`).join();
    });
    assert.equal(shape[0], shape[1]);
  }
});

test('trapper: catches one visitor, whose plan fails; never a Serial Killer', () => {
  let g = game({ a: 'trapper', b: 'cleaner', ...crowd });
  night(g, { a: 'trap x', b: 'kill x' });
  assert.ok(alive(g, 'x'));
  assert.ok(last(g, 'b', 'trapped'));
  assert.equal(last(g, 'a', 'trap').caught, true);
  g = game({ a: 'trapper', b: 'cleaner', c: 'doctor', d: 'lookout', ...crowd });
  night(g, { a: 'trap x', b: 'kill x', c: 'heal x', d: 'watch x' });
  assert.equal(['b', 'c', 'd'].filter((id) => last(g, id, 'trapped')).length, 1);
  g = game({ a: 'trapper', b: 'killer', c: 'cleaner', ...crowd });
  night(g, { a: 'trap x', b: 'stab x' });
  assert.equal(alive(g, 'x'), false);
  g = game({ a: 'insane:trapper', b: 'cleaner', ...crowd });
  night(g, { a: 'trap x', b: 'kill x' });
  assert.equal(alive(g, 'x'), false);
});

test('snitch: once per game, everyone sees the pointing', () => {
  const g = game({ a: 'snitch', b: 'cleaner', ...crowd });
  night(g, { a: 'point b' });
  assert.equal(last(g, 'a', 'point').card, 'impostor:cleaner');
  assert.deepEqual(g.news.pointing, [{ by: 'a', to: 'b' }]);
  E.startNight(g);
  assert.deepEqual(E.optionsFor(g, 'a').map((o) => o.mode), ['hunch']);
});

test('provoker: two votes, two uses, not spent on the dead', () => {
  const g = game({ a: 'provoker', b: 'cleaner', c: 'doctor', ...crowd });
  night(g, { a: 'provoke x', b: 'kill x' });
  assert.equal(g.players.get('a').uses, 2);
  night(g, { a: 'provoke b' });
  assert.equal(g.players.get('a').uses, 1);
  vote(g, { a: 'b' }); // 5 alive, 3 needed: one vote and two from the provocation
  assert.equal(g.verdict.out, 'b');
  assert.equal(g.winner, 'innocent');
});

test('cleaner: the role is gone for the investigator, the snitch and the grave', () => {
  const g = game({ a: 'investigator', b: 'cleaner', c: 'impostor:police', d: 'snitch', ...crowd, e: 'doctor' });
  night(g, { b: 'clean x', a: 'search x', d: 'point x' });
  assert.equal(last(g, 'a', 'search').cards, null);
  assert.equal(last(g, 'd', 'point').card, null);
  night(g, { c: 'kill x' });
  assert.equal(shown(g, 'x'), null);
});

test('blamer: the target looks like an impostor from then on', () => {
  const g = game({ a: 'snitch', b: 'blamer', c: 'doctor', ...crowd });
  night(g, { b: 'blame x', a: 'point x' });
  assert.equal(last(g, 'a', 'point').card, 'impostor:tracker');
  night(g, { b: 'blame c' });
  vote(g, { a: 'c', x: 'c', y: 'c', z: 'c' });
  assert.match(shown(g, 'c'), /^impostor:/);
  E.startNight(g);
  assert.deepEqual(E.optionsFor(g, 'b').map((o) => o.mode), ['kill']);
});

test('survivor: three shields, wins alive with whoever wins', () => {
  const g = game({ a: 'survivor', b: 'cleaner', ...crowd });
  for (let i = 0; i < 3; i++) night(g, { a: 'shield', b: 'kill a' });
  assert.ok(alive(g, 'a'));
  assert.equal(last(g, 'a', 'shield').hit, true);
  E.startNight(g);
  assert.deepEqual(E.optionsFor(g, 'a').map((o) => o.mode), ['hunch']);
  vote(g, { x: 'b', y: 'b', z: 'b' });
  assert.equal(g.winner, 'innocent');
  assert.ok(g.winners.includes('a'));
});

test('serial killer: strikes first, leaves no role behind, wins alone', () => {
  const g = game({ a: 'cleaner', b: 'killer', c: 'doctor', ...crowd });
  night(g, { b: 'stab a', a: 'kill b' });
  assert.equal(alive(g, 'a'), false);
  assert.ok(alive(g, 'b'));
  assert.equal(shown(g, 'a'), null);
  assert.equal(g.winner, null);
  night(g, { b: 'stab x', c: 'heal x' });
  assert.ok(alive(g, 'x'));
  for (const t of ['x', 'y']) night(g, { b: `stab ${t}` });
  night(g, { b: 'stab z' });
  assert.equal(g.winner, 'killer');
  assert.deepEqual(g.winners, ['b']);
});

test('bomber: one house a night, then all at once; the doctor can save one', () => {
  const g = game({ a: 'bomber', b: 'cleaner', c: 'doctor', ...crowd, d: 'lookout' });
  E.startNight(g);
  assert.deepEqual(E.optionsFor(g, 'a').map((o) => o.mode), ['plant']);
  g.night = 0;
  night(g, { a: 'plant x' });
  night(g, { a: 'plant y' });
  night(g, { a: 'detonate', c: 'heal x' });
  assert.deepEqual([alive(g, 'x'), alive(g, 'y')], [true, false]);
  assert.deepEqual(g.players.get('a').bombs, []);
});

test('thief: takes the role, the side, the uses and the notes', () => {
  let g = game({ a: 'thief', b: 'cleaner', c: 'doctor', ...crowd });
  night(g, { a: 'steal b' });
  assert.equal(g.players.get('a').side, 'impostor');
  assert.equal(g.players.get('a').role, 'cleaner');
  assert.equal(shown(g, 'b'), 'impostor:cleaner');
  assert.equal(last(g, 'a', 'stole').card, 'impostor:cleaner');
  assert.equal(g.winner, null);
  g = game({ a: 'thief', b: 'cleaner', c: 'investigator', ...crowd });
  night(g, { c: 'search b' });
  night(g, { a: 'steal c' });
  assert.ok(last(g, 'a', 'search').cards.includes('impostor:cleaner'));
  g = game({ a: 'thief', b: 'cleaner', c: 'insane:doctor', ...crowd });
  night(g, { a: 'steal c' });
  assert.equal(g.players.get('a').role, 'insane');
  assert.ok(!last(g, 'a', 'stole').card.includes('insane'));
  g = game({ a: 'thief', b: 'cleaner', c: 'survivor', d: 'doctor', ...crowd });
  night(g, { a: 'steal c' });
  assert.ok(alive(g, 'c'));
  night(g, { a: 'steal x', d: 'heal x' });
  assert.equal(g.players.get('a').role, 'thief');
});

test('sorcerer: right guess kills through a doctor and a shield, wrong guess kills them', () => {
  let g = game({ a: 'sorcerer', b: 'cleaner', c: 'doctor', d: 'survivor', ...crowd });
  E.startNight(g);
  assert.equal(E.act(g, 'a', { mode: 'strike', target: 'd', guess: 'king' }), false);
  assert.equal(E.act(g, 'a', { mode: 'strike', target: 'd', guess: 'toString' }), false);
  g.night = 0;
  night(g, { a: 'strike d survivor', c: 'heal d', d: 'shield' });
  assert.equal(alive(g, 'd'), false);
  night(g, { a: 'stay', b: 'kill a' });
  assert.ok(alive(g, 'a'));
  night(g, { a: 'strike b police' });
  assert.equal(alive(g, 'a'), false);
  assert.ok(alive(g, 'b'));
});

test('haunter: voted out, takes the candle’s owner along past any doctor, and wins', () => {
  const g = game({ a: 'haunter', b: 'cleaner', c: 'doctor', ...crowd });
  night(g, { a: 'candle x' });
  vote(g, { x: 'a', y: 'a', z: 'a', b: 'a' });
  assert.equal(g.verdict.out, 'a');
  assert.equal(g.winner, null);
  night(g, { c: 'heal x' });
  assert.equal(alive(g, 'x'), false);
  vote(g, { y: 'b', z: 'b', c: 'b' });
  assert.equal(g.winner, 'innocent');
  assert.ok(g.winners.includes('a'));
});

test('haunter: no win without a candle, or when killed at night', () => {
  let g = game({ a: 'haunter', b: 'cleaner', c: 'doctor', ...crowd });
  vote(g, { x: 'a', y: 'a', z: 'a', b: 'a' });
  night(g, {});
  assert.equal(g.players.get('a').haunted, false);
  g = game({ a: 'haunter', b: 'cleaner', c: 'doctor', ...crowd });
  night(g, { a: 'candle x', b: 'kill a' });
  night(g, {});
  assert.ok(alive(g, 'x'));
});

test('votes: more than half of the living, missing votes count against, no take-backs', () => {
  const mk = () => { const g = game({ a: 'doctor', b: 'cleaner', ...crowd }); E.startVote(g); return g; };
  let g = mk(); // 5 alive, 3 needed
  assert.equal(E.votesNeeded(g), 3);
  E.castVote(g, 'a', 'x'); E.castVote(g, 'b', 'x');
  assert.equal(E.castVote(g, 'a', 'b'), false);
  E.resolveVote(g);
  assert.equal(g.verdict.out, null);
  g = mk(); for (const i of ['a', 'b', 'y']) E.castVote(g, i, 'x'); E.resolveVote(g);
  assert.equal(g.verdict.out, 'x');
  g = mk(); for (const i of ['a', 'b', 'y']) E.castVote(g, i, null); E.resolveVote(g);
  assert.equal(g.verdict.out, null);
});

test('mayor: elected on the first day, vote weighs one and a half', () => {
  const g = game({ a: 'doctor', b: 'cleaner', c: 'doctor', d: 'doctor' });
  E.startVote(g, 'mayor');
  assert.ok(E.castVote(g, 'a', 'a'));
  E.castVote(g, 'b', 'a');
  E.resolveVote(g);
  assert.equal(g.mayor, 'a');
  assert.ok(alive(g, 'a'));
  assert.equal(E.votesNeeded(g), 2.5); // 4.5 votes in all
  vote(g, { a: 'b', c: 'b' });
  assert.equal(g.verdict.out, 'b');
  const h = game({ a: 'doctor', b: 'cleaner', c: 'doctor', d: 'doctor' });
  E.startVote(h, 'mayor'); E.castVote(h, 'a', 'a'); E.castVote(h, 'b', 'b'); E.resolveVote(h);
  assert.equal(h.mayor, null);
});

test('the last two: an impostor wins, unless they were provoked and get voted out', () => {
  let g = game({ a: 'provoker', b: 'cleaner', c: 'doctor' });
  night(g, { b: 'kill c' });
  assert.equal(g.winner, 'impostor');
  g = game({ a: 'provoker', b: 'cleaner', c: 'doctor' });
  night(g, { b: 'kill c', a: 'provoke b' });
  assert.equal(g.winner, null);
  vote(g, { a: 'b' });
  assert.equal(g.winner, 'innocent');
});

test('impostors must outlast a Serial Killer before they win', () => {
  const g = game({ a: 'cleaner', b: 'blamer', c: 'killer', d: 'doctor' });
  night(g, { a: 'kill d' });
  assert.equal(g.winner, null);
  night(g, { a: 'kill c' });
  assert.equal(g.winner, 'impostor');
});

test('nothing out of turn', () => {
  const g = game({ a: 'doctor', b: 'cleaner', ...crowd });
  assert.equal(E.act(g, 'b', { mode: 'kill', target: 'a' }), false);
  E.startNight(g);
  assert.equal(E.act(g, 'a', { mode: 'kill', target: 'b' }), false);
  assert.equal(E.act(g, 'b', { mode: 'kill', target: 'nobody' }), false);
  assert.equal(E.act(g, 'b', undefined), false);
  assert.equal(E.act(g, 'zz', { mode: 'stay' }), false);
  assert.equal(E.castVote(g, 'a', 'b'), false);
  E.act(g, 'b', { mode: 'kill', target: 'a' }); E.resolveNight(g);
  E.startVote(g);
  assert.equal(E.castVote(g, 'a', 'b'), false);
  assert.equal(E.castVote(g, 'x', 'a'), false);
  assert.equal(E.castVote(g, 'x', 'x'), false);
});

test('a quiet first night has no attacks', () => {
  const g = game({ a: 'thief', b: 'cleaner', c: 'killer', ...crowd }, { quietFirst: true });
  E.startNight(g);
  assert.deepEqual(['a', 'b', 'c'].map((i) => E.optionsFor(g, i).map((o) => o.mode).join()), ['hunch', 'clean', 'hunch']);
});

test('hearing: the dead hear the living, not the other way round; nights are silent', () => {
  const g = game({ a: 'doctor', b: 'cleaner', ...crowd });
  night(g, { b: 'kill a' });
  g.phase = 'day';
  assert.equal(E.canHear(g, 'a', 'x'), true);
  assert.equal(E.canHear(g, 'x', 'a'), false);
  assert.equal(E.canHear(g, 'x', 'spectator'), false);
  E.startNight(g);
  assert.equal(E.canHear(g, 'a', 'x'), false);
  assert.equal(E.canHear(null, 'a', 'x'), true);
});

test('9000 random games all finish, with every role on the table', () => {
  const wins = {}; const seen = new Set();
  const rnd = (l) => l[Math.floor(Math.random() * l.length)];
  for (let k = 0; k < 9000; k++) {
    const n = 4 + (k % 9);
    const g = E.createGame([...Array(n)].map((_, i) => `p${i}`), { ...base, impostors: suggestedImpostors(n), neutrals: suggestedNeutrals(n) });
    for (const p of g.players.values()) seen.add(`${p.side}:${p.role}`);
    let rounds = 0;
    while (!g.winner) {
      assert.ok(++rounds < 200, 'never ends');
      E.startNight(g);
      for (const p of E.living(g)) {
        const o = rnd(E.optionsFor(g, p.id));
        assert.ok(E.act(g, p.id, Math.random() < 0.15 ? { mode: 'stay' } : { mode: o.mode, target: o.targets && rnd(o.targets), guess: rnd(Object.keys(ROLES)) }));
      }
      E.resolveNight(g);
      if (g.winner) break;
      E.startVote(g);
      const l = E.living(g).map((p) => p.id);
      const target = rnd(l);
      for (const id of l) E.castVote(g, id, id === target || Math.random() < 0.4 ? null : target);
      E.resolveVote(g);
    }
    wins[g.winner] = (wins[g.winner] ?? 0) + 1;
  }
  assert.equal(seen.size, 24);
  console.log('random-play wins', wins);
});
