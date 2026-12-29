import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { OPTIONAL_ROLES } from '../public/js/roles.js';

const base = { roles: OPTIONAL_ROLES, impostors: 1, quietFirst: false };

/** Build a game with fixed roles: { a: 'doctor', b: 'impostor', c: 'insane:police' } */
function game(roles, settings = {}) {
  const ids = Object.keys(roles);
  const g = E.createGame(ids, { ...base, ...settings });
  g.possible = ['villager', 'impostor', ...OPTIONAL_ROLES];
  for (const [id, r] of Object.entries(roles)) {
    const [role, believes] = r.split(':');
    Object.assign(g.players.get(id), { role, believes: believes ?? role });
  }
  return g;
}
function night(g, actions) {
  E.startNight(g);
  for (const [id, t] of Object.entries(actions)) assert.ok(E.act(g, id, t), `${id} -> ${t} refused`);
  E.resolveNight(g);
}
const last = (g, id, kind) => g.players.get(id).log.filter((l) => l.kind === kind).at(-1);
const alive = (g, id) => g.players.get(id).alive;

test('dealing: right number of impostors and always one insane when it is on', () => {
  for (let n = 4; n <= 12; n++) for (let i = 1; i <= 3; i++) for (let k = 0; k < 40; k++) {
    const r = E.dealRoles(n, { ...base, impostors: i });
    const bad = r.filter((x) => x === 'impostor' || x === 'silencer').length;
    assert.equal(r.length, n);
    assert.equal(bad, Math.min(i, Math.max(1, Math.min(3, Math.ceil(n / 2) - 1))));
    assert.ok(bad * 2 < n);
    assert.ok(r.includes('impostor'));
    assert.equal(r.filter((x) => x === 'insane').length, 1);
  }
});

test('dealing: with every extra role off, only villagers and impostors', () => {
  const r = E.dealRoles(6, { roles: [], impostors: 2 });
  assert.deepEqual([...new Set(r)].sort(), ['impostor', 'villager']);
});

test('possible roles never list a role that cannot be there', () => {
  assert.ok(!E.possibleRoles(5, base).includes('silencer'));
  assert.ok(!E.possibleRoles(5, base).includes('villager'));
  assert.ok(E.possibleRoles(12, { ...base, impostors: 3 }).includes('villager'));
});

test('a kill works and the doctor stops it', () => {
  let g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'doctor' });
  night(g, { b: 'a', e: 'c' });
  assert.equal(alive(g, 'a'), false);
  assert.equal(g.news.dead, 'a');
  g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'doctor' });
  night(g, { b: 'a', e: 'a' });
  assert.equal(alive(g, 'a'), true);
  assert.equal(last(g, 'e', 'doctor').saved, true);
  assert.ok(last(g, 'a', 'survived'));
  assert.equal(last(g, 'b', 'kill').ok, false);
});

test('the doctor may guard themself but not the same house twice running', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'doctor' });
  night(g, { e: 'e' });
  E.startNight(g);
  assert.equal(E.act(g, 'e', 'e'), false);
  assert.equal(E.act(g, 'e', 'a'), true);
});

test('an insane doctor saves nobody', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'insane:doctor' });
  night(g, { b: 'a', e: 'a' });
  assert.equal(alive(g, 'a'), false);
  assert.equal(last(g, 'e', 'doctor').saved, false);
});

test('police stop a killer, insane police do not', () => {
  let g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'police' });
  night(g, { b: 'a', e: 'b' });
  assert.equal(alive(g, 'a'), true);
  assert.ok(last(g, 'b', 'jailed'));
  g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'insane:police' });
  night(g, { b: 'a', e: 'b' });
  assert.equal(alive(g, 'a'), false);
  assert.equal(last(g, 'b', 'jailed'), undefined);
});

test('with one impostor locked up, the other still kills', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'impostor', d: 'villager', e: 'police', f: 'villager', h: 'villager' });
  night(g, { b: 'a', c: 'a', e: 'b' });
  assert.equal(alive(g, 'a'), false);
});

test('a trap catches every visitor, spares the trapper and stops the kill', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'lookout', d: 'trapper', e: 'doctor', f: 'villager' });
  night(g, { b: 'a', c: 'a', d: 'a', e: 'a' });
  assert.equal(alive(g, 'a'), true);
  for (const id of ['b', 'c', 'e']) assert.ok(last(g, id, 'trapped'), id);
  assert.equal(last(g, 'd', 'trapper').caught, 3);
  assert.equal(last(g, 'b', 'kill'), undefined);
});

test('police caught in a trap lock nobody up; a locked up trapper has no trap', () => {
  let g = game({ a: 'villager', b: 'impostor', c: 'police', d: 'trapper', e: 'villager' });
  night(g, { b: 'a', c: 'b', d: 'b' });
  assert.ok(last(g, 'c', 'trapped'));
  assert.equal(alive(g, 'a'), false);
  g = game({ a: 'villager', b: 'impostor', c: 'police', d: 'trapper', e: 'villager' });
  night(g, { b: 'a', c: 'd', d: 'a' });
  assert.ok(last(g, 'd', 'jailed'));
  assert.equal(alive(g, 'a'), false);
});

test('an insane trapper catches nobody', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'insane:trapper', e: 'villager' });
  night(g, { b: 'a', d: 'a' });
  assert.equal(alive(g, 'a'), false);
  assert.equal(last(g, 'd', 'trapper').caught, 0);
});

test('the lookout sees who visited, including the insane, not hunches', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'lookout', d: 'insane:doctor', e: 'fool', f: 'villager' });
  night(g, { b: 'a', c: 'a', d: 'a', e: 'a' });
  assert.deepEqual(last(g, 'c', 'lookout').seen.sort(), ['b', 'd']);
});

test('the investigator always gets the truth among two; the insane never does', () => {
  for (let i = 0; i < 200; i++) {
    const g = game({ a: 'fool', b: 'impostor', c: 'investigator', d: 'insane:investigator', e: 'villager' });
    night(g, { c: 'a', d: 'b' });
    const real = last(g, 'c', 'investigator').roles;
    assert.equal(new Set(real).size, 2);
    assert.ok(real.includes('fool'));
    assert.ok(!last(g, 'd', 'investigator').roles.includes('impostor'));
  }
});

test('an insane lookout never gets the true answer', () => {
  for (let i = 0; i < 200; i++) {
    const g = game({ a: 'villager', b: 'impostor', c: 'insane:lookout', d: 'doctor', e: 'villager', f: 'villager' });
    night(g, i % 2 ? { b: 'a', c: 'a' } : { c: 'a' });
    assert.notDeepEqual(last(g, 'c', 'lookout').seen, i % 2 ? ['b'] : []);
  }
});

test('insane notes look exactly like sane notes', () => {
  for (const role of ['doctor', 'police', 'investigator', 'lookout', 'trapper']) {
    const keys = [role, `insane:${role}`].map((r) => {
      const g = game({ a: 'villager', b: 'impostor', c: r, d: 'villager', e: 'villager' });
      night(g, { c: 'a' });
      return Object.keys(last(g, 'c', role)).join();
    });
    assert.equal(keys[0], keys[1]);
  }
});

test('the silencer takes a voice for a day, and takes over when the last killer is gone', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'silencer', d: 'villager', e: 'villager', f: 'villager', h: 'villager' });
  night(g, { c: 'a' });
  assert.deepEqual(g.news.silenced, ['a']);
  g.phase = 'day';
  assert.equal(E.canHear(g, 'd', 'a'), false);
  assert.equal(E.canHear(g, 'a', 'd'), true);
  E.startVote(g);
  for (const id of ['a', 'd', 'e']) E.castVote(g, id, 'b');
  E.resolveVote(g);
  assert.equal(g.players.get('c').role, 'impostor');
  E.startNight(g);
  assert.equal(E.promptFor(g, 'c'), 'impostor');
});

test('first quiet night: impostors get the harmless question', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager' }, { quietFirst: true });
  E.startNight(g);
  assert.equal(E.promptFor(g, 'b'), 'hunch');
  E.act(g, 'b', 'a');
  E.resolveNight(g);
  assert.equal(g.news.dead, null);
  E.startNight(g);
  assert.equal(E.promptFor(g, 'b'), 'impostor');
});

test('votes: most goes, ties and "nobody" keep everyone', () => {
  const mk = () => { const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'villager' }); E.startVote(g); return g; };
  let g = mk(); E.castVote(g, 'a', 'c'); E.castVote(g, 'b', 'c'); E.castVote(g, 'c', 'b'); E.resolveVote(g);
  assert.equal(g.verdict.out, 'c');
  g = mk(); E.castVote(g, 'a', 'c'); E.castVote(g, 'c', 'a'); E.resolveVote(g);
  assert.equal(g.verdict.out, null);
  g = mk(); E.castVote(g, 'a', null); E.castVote(g, 'b', null); E.castVote(g, 'c', 'b'); E.resolveVote(g);
  assert.equal(g.verdict.out, null);
  g = mk(); E.resolveVote(g);
  assert.equal(g.verdict.out, null);
});

test('wins: innocents, impostors at half, and the fool', () => {
  let g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager' });
  E.startVote(g); E.castVote(g, 'a', 'b'); E.resolveVote(g);
  assert.equal(g.winner, 'innocent');
  assert.deepEqual(g.winners, ['a', 'c', 'd']);
  g = game({ a: 'villager', b: 'impostor', c: 'villager' });
  night(g, { b: 'a' });
  assert.equal(g.winner, 'impostor');
  g = game({ a: 'villager', b: 'impostor', c: 'fool', d: 'villager', e: 'villager' });
  E.startVote(g); E.castVote(g, 'a', 'c'); E.resolveVote(g);
  assert.equal(g.winner, 'fool');
  assert.deepEqual(g.winners, ['c']);
});

test('nothing out of turn: the dead, wrong phases, bad targets', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'impostor', d: 'villager', e: 'villager', f: 'villager', h: 'villager' });
  assert.equal(E.act(g, 'b', 'a'), false);
  E.startNight(g);
  assert.equal(E.act(g, 'b', 'c'), false);
  assert.equal(E.act(g, 'b', 'nobody'), false);
  assert.equal(E.act(g, 'zz', 'a'), false);
  assert.equal(E.castVote(g, 'a', 'b'), false);
  E.act(g, 'b', 'a'); E.resolveNight(g);
  E.startVote(g);
  assert.equal(E.castVote(g, 'a', 'b'), false);
  assert.equal(E.castVote(g, 'd', 'a'), false);
  assert.equal(E.castVote(g, 'd', 'd'), false);
});

test('someone leaving can end the game', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager' });
  E.removePlayer(g, 'b');
  assert.equal(g.winner, 'innocent');
});

test('hearing: ghosts hear the living, not the other way round; nights are silent', () => {
  const g = game({ a: 'villager', b: 'impostor', c: 'villager', d: 'villager', e: 'villager' });
  night(g, { b: 'a' });
  g.phase = 'day';
  assert.equal(E.canHear(g, 'a', 'c'), true);
  assert.equal(E.canHear(g, 'c', 'a'), false);
  assert.equal(E.canHear(g, 'spectator', 'a'), true);
  assert.equal(E.canHear(g, 'c', 'spectator'), false);
  E.startNight(g);
  assert.equal(E.canHear(g, 'a', 'c'), false);
  assert.equal(E.canHear(null, 'a', 'c'), true);
});

test('5000 random games all finish', () => {
  const wins = {};
  for (let k = 0; k < 5000; k++) {
    const n = 4 + (k % 9);
    const g = E.createGame([...Array(n)].map((_, i) => `p${i}`), { ...base, impostors: n >= 10 ? 3 : n >= 7 ? 2 : 1, quietFirst: true });
    const rnd = (l) => l[Math.floor(Math.random() * l.length)];
    let rounds = 0;
    while (!g.winner) {
      assert.ok(++rounds < 200);
      E.startNight(g);
      for (const p of E.living(g)) E.act(g, p.id, rnd([null, ...E.targetsFor(g, p.id)]));
      E.resolveNight(g);
      if (g.winner) break;
      E.startVote(g);
      const l = E.living(g).map((p) => p.id);
      for (const id of l) E.castVote(g, id, rnd([null, ...l.filter((x) => x !== id)]));
      E.resolveVote(g);
    }
    assert.ok(g.winners.length || g.winner);
    wins[g.winner] = (wins[g.winner] ?? 0) + 1;
  }
  console.log('random-play wins', wins);
});
