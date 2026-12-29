// Serves the web page and runs the lobbies.
import http from 'node:http';
import { randomInt } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './src/room.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const LETTERS = 'ABCDEFGHJKMNPRSTUVWXYZ'; // without I, L, O and Q, which are easy to mix up
const MAX_ROOMS = 500;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
};
const SAFE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=()',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
    + "connect-src 'self' ws: wss:; media-src 'self' blob: mediastream:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

/** Servers that help two browsers find each other for voice. A TURN server is optional. */
function iceServers(env = process.env) {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (env.TURN_URL) {
    list.push({ urls: env.TURN_URL.split(','), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  }
  return list;
}

async function page(req, res) {
  const send = (status, headers, body) => {
    res.writeHead(status, { ...SAFE_HEADERS, ...headers });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, {}, 'Method not allowed');
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { return send(400, {}, 'Bad address'); }
  if (url === '/healthz') return send(200, { 'Content-Type': 'text/plain' }, 'ok');
  // An invite link is the site's address plus the lobby code.
  if (url === '/' || /^\/[a-z]{4}\/?$/i.test(url)) url = '/index.html';
  const file = path.join(PUBLIC, path.normalize(url));
  if (!file.startsWith(PUBLIC + path.sep) || url.includes('\0')) return send(404, {}, 'Not found');
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    const body = await readFile(file);
    const ext = path.extname(file);
    return send(200, {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
    }, body);
  } catch {
    return send(404, { 'Content-Type': 'text/plain' }, 'Not found');
  }
}

export function createServer({ timeScale = 1 } = {}) {
  const rooms = new Map();
  const server = http.createServer(page);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

  const newCode = () => {
    for (;;) {
      const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
      if (!rooms.has(code)) return code;
    }
  };

  wss.on('connection', (ws) => {
    let room = null;
    let memberId = null;
    let misses = 0;
    let budget = 60;
    let refilled = Date.now();
    ws.isAlive = true;
    const send = (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
    const enter = (r, m) => {
      if (room && memberId !== m.id) room.leave(memberId);
      room = r;
      memberId = m.id;
      send({ t: 'joined', code: r.code, token: m.token, id: m.id, ice: iceServers() });
      r.push();
    };

    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      ws.isAlive = true;
      // At most 60 messages at once, refilled at 20 a second.
      const now = Date.now();
      budget = Math.min(60, budget + ((now - refilled) / 1000) * 20);
      refilled = now;
      if (budget < 1) return;
      budget -= 1;

      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      const find = () => rooms.get(String(msg.code ?? '').trim().toUpperCase());

      if (msg.t === 'ping') return send({ t: 'pong' });
      if (msg.t === 'create') {
        if (rooms.size >= MAX_ROOMS) return send({ t: 'error', msg: 'The village is full right now. Try again in a few minutes.' });
        const r = new Room(newCode(), { timeScale, onEmpty: (x) => rooms.delete(x.code) });
        rooms.set(r.code, r);
        return enter(r, r.add({ name: msg.name, face: msg.face, send }).member);
      }
      if (msg.t === 'join') {
        const r = find();
        if (!r) {
          if (++misses > 20) ws.close();
          return send({ t: 'error', msg: 'No lobby has that code. Check the four letters with your host.' });
        }
        if (room === r) return undefined;
        const { member, error } = r.add({ name: msg.name, face: msg.face, send });
        return error ? send({ t: 'error', msg: error }) : enter(r, member);
      }
      if (msg.t === 'resume') {
        const r = find();
        const m = r?.resume(String(msg.token ?? ''), send);
        return m ? enter(r, m) : send({ t: 'gone' });
      }
      if (!room) return undefined;
      if (msg.t === 'leave') {
        room.leave(memberId);
        room = null;
        memberId = null;
        return undefined;
      }
      // Someone who was removed, or who took their seat to another tab, no longer speaks for it.
      if (room.members.get(memberId)?.send !== send) return undefined;
      return room.handle(memberId, msg);
    });
    ws.on('close', () => room?.drop(memberId, send));
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
    for (const r of [...rooms.values()]) r.sweep();
  }, 12_000);
  server.on('close', () => { clearInterval(beat); for (const r of [...rooms.values()]) r.close(); });
  server.rooms = rooms;
  server.stop = () => { for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); };
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.env.PORT) || 3000;
  createServer({ timeScale: Number(process.env.TIME_SCALE) || 1 })
    .listen(port, () => console.log(`Hushwick is open on http://localhost:${port}`));
}
