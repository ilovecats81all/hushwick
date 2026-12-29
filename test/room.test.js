import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, cleanName } from '../src/room.js';

/** A room of n people who remember every message they get. */
function lobby(n, opts = {}) {
  const room = new Room('ABCD', { timeScale: 1000, ...opts });
  const people = Array.from({ length: n }, (_, i) => {
    const inbox = [];
    const send = (m) => inbox.push(structuredClone(m));
    const { member } = room.add({ name: `P${i}`, send });
    return { id: member.id, token: member.token, inbox, send,
      say: (m) => room.handle(member.id, m),
      state: () => inbox.filter((m) => m.t === 'state').at(-1),
      chats: () => inbox.filter((m) => m.t === 'chat') };
  });
  return { room, people };
}
function cast(room, people, roles) {
  roles.forEach((r, i) => {
    const [role, believes] = r.split(':');
    Object.assign(room.game.players.get(people[i].id), { role, believes: believes ?? role });
  });
  room.push();
}

test('names are cleaned and made unique', () => {
  assert.equal(cleanName('  a\u0000\u202E  b  '), 'a b');
  assert.equal(cleanName('x'.repeat(50)).length, 14);
  const { room } = lobby(0);
  room.add({ name: 'Ana', send() {} });
  assert.equal(room.add({ name: 'ana', send() {} }).member.name, 'ana 2');
  assert.equal(room.add({ name: '   ', send() {} }).member.name, 'Villager');
  room.close();
});

test('only the host changes settings, kicks and starts; four players are needed', () => {
  const { room, people } = lobby(3);
  people[1].say({ t: 'settings', set: { mode: 'room' } });
  assert.equal(room.settings.mode, 'online');
  people[0].say({ t: 'start' });
  assert.equal(room.phase, 'lobby');
  people[0].say({ t: 'bot' });
  people[1].say({ t: 'start' });
  assert.equal(room.phase, 'lobby');
  people[0].say({ t: 'start' });
  assert.equal(room.phase, 'reveal');
  people[0].say({ t: 'kick', id: people[1].id });
  assert.ok(room.members.has(people[1].id));
  room.close();
});

test('bad settings are ignored', () => {
  const { room, people } = lobby(4);
  people[0].say({ t: 'settings', set: { impostors: 99, day: 1, roles: ['king', 'doctor'], quietFirst: 'yes', mode: 'x' } });
  assert.equal(room.settings.impostors, 1);
  assert.equal(room.settings.day, 120);
  assert.deepEqual(room.settings.roles, ['doctor']);
  assert.equal(room.settings.quietFirst, true);
  people[0].say({ t: 'settings', set: null });
  people[0].say({ t: 'settings' });
  room.close();
});

test('nobody is told a secret: other roles, or that they are insane', () => {
  const { room, people } = lobby(6);
  people[0].say({ t: 'start' });
  cast(room, people, ['insane:doctor', 'impostor', 'silencer', 'fool', 'villager', 'police']);
  room.enter('night');
  const mine = people[0].state();
  assert.equal(mine.me.role, 'doctor');
  assert.equal(mine.me.prompt, 'doctor');
  assert.ok(mine.seats.every((s) => s.role === undefined && s.believed === undefined));
  const { settings, possible, ...rest } = mine;
  assert.ok(!JSON.stringify(rest).includes('insane'));
  assert.equal(mine.matePicks, undefined);
  // Impostors know each other and nobody else.
  assert.deepEqual(people[1].state().seats.map((s) => s.role), [undefined, 'impostor', 'silencer', undefined, undefined, undefined]);
  assert.equal(people[4].state().seats.filter((s) => s.role).length, 0);
  room.close();
});

test('the state never carries a way back into somebody else’s seat', () => {
  const { room, people } = lobby(4);
  assert.ok(!JSON.stringify(people[1].inbox).includes(people[0].token));
  room.close();
});

test('votes stay secret until the verdict', () => {
  const { room, people } = lobby(5);
  people[0].say({ t: 'start' });
  cast(room, people, ['villager', 'impostor', 'villager', 'villager', 'villager']);
  room.enter('vote');
  people[1].say({ t: 'vote', target: people[0].id });
  const s = people[2].state();
  assert.equal(s.verdict, null);
  assert.equal(s.seats[1].done, true);
  assert.equal(s.me.vote, null);
  room.next();
  assert.equal(people[2].state().verdict.votes[people[1].id], people[0].id);
  room.close();
});

test('chat: ghosts, the silenced, impostors at night, and same-room mode', () => {
  const { room, people } = lobby(7);
  const say = (i) => { people.forEach((p) => { p.inbox.length = 0; }); people[i].say({ t: 'chat', text: 'hi' }); return people.map((p) => p.chats().length); };
  assert.deepEqual(say(0), [1, 1, 1, 1, 1, 1, 1]);
  people[0].say({ t: 'start' });
  cast(room, people, ['villager', 'impostor', 'silencer', 'fool', 'villager', 'police', 'villager']);
  room.game.settings.quietFirst = false;
  assert.deepEqual(say(0), [0, 0, 0, 0, 0, 0, 0]);
  room.enter('night');
  assert.deepEqual(say(0), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(say(1), [0, 1, 1, 0, 0, 0, 0]);
  people[1].say({ t: 'act', target: people[0].id });
  people[2].say({ t: 'act', target: people[4].id });
  room.next(); room.next();
  assert.equal(room.phase, 'day');
  assert.deepEqual(say(0), [1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(say(4), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(say(5), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(people[4].state?.()?.canChat ?? false, false);
  room.settings.mode = 'room';
  assert.deepEqual(say(5), [0, 0, 0, 0, 0, 0, 0]);
  room.close();
});

test('chat is limited to 6 lines in 5 seconds and 200 letters', () => {
  const { room, people } = lobby(2);
  for (let i = 0; i < 20; i++) people[0].say({ t: 'chat', text: 'x'.repeat(500) });
  assert.equal(people[1].chats().length, 6);
  assert.equal(people[1].chats()[0].text.length, 200);
  room.close();
});

test('a dropped player gets the same seat back, even in a game', () => {
  const { room, people } = lobby(4);
  people[0].say({ t: 'start' });
  const role = people[2].state().me.role;
  room.drop(people[2].id, people[2].send);
  assert.equal(people[0].state().members[2].online, false);
  const again = [];
  assert.equal(room.resume('wrong', () => {}), null);
  assert.equal(room.resume(people[2].token, (m) => again.push(m)).id, people[2].id);
  assert.equal(again.at(-1).me.role, role);
  room.close();
});

test('an old tab closing does not disconnect the new one', () => {
  const { room, people } = lobby(2);
  const send = () => {};
  room.resume(people[1].token, send);
  assert.equal(people[1].inbox.at(-1).t, 'replaced');
  room.drop(people[1].id, people[1].send);
  assert.equal(room.members.get(people[1].id).send, send);
  room.close();
});

test('a missing host is replaced, and an empty lobby closes', () => {
  let gone = false;
  const { room, people } = lobby(3, { onEmpty: () => { gone = true; } });
  room.drop(people[0].id, people[0].send);
  room.sweep();
  assert.equal(room.hostId, people[0].id);
  room.sweep(Date.now() + 60_000);
  assert.equal(room.hostId, people[1].id);
  room.sweep(Date.now() + 6 * 60_000);
  assert.equal(room.members.has(people[0].id), false);
  room.leave(people[1].id); room.leave(people[2].id);
  room.sweep();
  assert.equal(gone, true);
});

test('the night does not wait for people who are offline', () => {
  const { room, people } = lobby(5);
  people[0].say({ t: 'start' });
  room.enter('night');
  room.drop(people[4].id, people[4].send);
  const before = room.endsAt;
  for (const p of people.slice(0, 4)) p.say({ t: 'act', target: null });
  assert.ok(room.endsAt < before);
  room.close();
});

test('an impostor leaving ends the game', () => {
  const { room, people } = lobby(4);
  people[0].say({ t: 'start' });
  cast(room, people, ['villager', 'impostor', 'villager', 'villager']);
  room.enter('day');
  room.leave(people[1].id);
  assert.equal(room.phase, 'end');
  assert.equal(people[0].state().winner, 'innocent');
  people[0].say({ t: 'lobby' });
  assert.equal(room.phase, 'lobby');
  room.close();
});

test('someone who joins mid-game only watches', () => {
  const { room, people } = lobby(4);
  people[0].say({ t: 'start' });
  const inbox = [];
  const { member } = room.add({ name: 'Late', send: (m) => inbox.push(m) });
  assert.equal(inbox.at(-1).me, undefined);
  assert.equal(inbox.at(-1).seats.length, 4);
  room.handle(member.id, { t: 'act', target: people[0].id });
  room.handle(member.id, { t: 'ready' });
  assert.equal(room.game.ready.size, 0);
  room.close();
});

test('voice messages only pass between people who are in voice', () => {
  const { room, people } = lobby(3);
  people[0].say({ t: 'voice', on: true });
  people[0].say({ t: 'sig', to: people[1].id, data: 1 });
  assert.equal(people[1].inbox.some((m) => m.t === 'sig'), false);
  people[1].say({ t: 'voice', on: true });
  people[0].say({ t: 'sig', to: people[1].id, data: 1 });
  assert.equal(people[1].inbox.at(-1).t, 'sig');
  people[0].say({ t: 'settings', set: { mode: 'room' } });
  assert.equal(room.members.get(people[1].id).voice, false);
  people[1].say({ t: 'voice', on: true });
  assert.equal(room.members.get(people[1].id).voice, false);
  room.close();
});
