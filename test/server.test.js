import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../server.js';

async function boot(opts) {
  const server = createServer(opts).listen(0);
  await once(server, 'listening');
  const { port } = server.address();
  const connect = async () => {
    const ws = new WebSocket(`ws://localhost:${port}/ws`);
    const box = [];
    ws.on('message', (m) => box.push(JSON.parse(m)));
    await once(ws, 'open');
    const until = async (fn, ms = 8000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) { const hit = box.find(fn); if (hit) return hit; await new Promise((r) => { setTimeout(r, 5); }); }
      throw new Error(`timed out; last: ${JSON.stringify(box.at(-1)).slice(0, 300)}`);
    };
    return { ws, box, until, send: (m) => ws.send(JSON.stringify(m)) };
  };
  return { server, connect, url: `http://localhost:${port}` };
}

test('pages: index, invite links, no escaping the public folder', async () => {
  const { server, url } = await boot();
  const code = async (p) => (await fetch(url + p)).status;
  assert.equal(await code('/healthz'), 200);
  assert.equal(await code('/js/roles.js'), 200);
  assert.equal(await code('/..%2fserver.js'), 404);
  assert.equal(await code('/%2e%2e/package.json'), 404);
  assert.equal(await code('/%'), 400);
  assert.equal(await code('/js'), 404);
  server.stop();
});

test('create, join with a lower-case code, wrong code, rubbish messages', async () => {
  const { server, connect } = await boot();
  const a = await connect(); const b = await connect();
  a.ws.send('not json'); a.ws.send('null'); a.send({ t: 'start' });
  a.send({ t: 'create', name: '<b>Ana</b>' });
  const { code } = await a.until((m) => m.t === 'joined');
  assert.match(code, /^[A-Z]{4}$/);
  b.send({ t: 'join', code: 'ZZZ', name: 'Bo' });
  await b.until((m) => m.t === 'error');
  b.send({ t: 'join', code: code.toLowerCase(), name: 'Bo' });
  await b.until((m) => m.t === 'joined');
  await a.until((m) => m.t === 'state' && m.members.length === 2);
  server.stop();
});

test('a whole game of one person and bots runs to the end by itself', async () => {
  const { server, connect } = await boot({ timeScale: 0.004 });
  const a = await connect();
  a.send({ t: 'create', name: 'Ana' });
  await a.until((m) => m.t === 'joined');
  for (let i = 0; i < 7; i++) a.send({ t: 'bot' });
  a.send({ t: 'start' });
  const end = await a.until((m) => m.phase === 'end', 20000);
  assert.ok(['innocent', 'impostor', 'fool'].includes(end.winner));
  assert.ok(end.seats.every((s) => s.role));
  server.stop();
});
