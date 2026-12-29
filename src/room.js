// One lobby: who is in it, the clock, chat, bots, and what each player is allowed to see.
import { randomBytes } from 'node:crypto';
import * as E from './engine.js';
import {
  MIN_PLAYERS, MAX_PLAYERS, FACES, ROLES, ALL_CARDS, card, deckProblem,
  maxImpostors, maxNeutrals, suggestedImpostors, suggestedNeutrals,
} from '../public/js/roles.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
export const TIMES = { night: [30, 45, 60, 90], day: [60, 120, 180, 300], vote: [20, 30, 45, 60] };
const FIXED = { reveal: 20, news: 12, verdict: 10 };
const BOT_NAMES = ['Ashby', 'Barlow', 'Crane', 'Dunn', 'Everly', 'Finch', 'Grieve', 'Hollis', 'Ives', 'Kettle', 'Lark', 'Marsh'];

export const cleanName = (v) => String(v ?? '')
  .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14).trim();
const cleanChat = (v) => String(v ?? '')
  .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const id = (bytes = 5) => randomBytes(bytes).toString('hex');

export class Room {
  constructor(code, { timeScale = 1, onEmpty = () => {} } = {}) {
    this.code = code;
    this.timeScale = timeScale;
    this.onEmpty = onEmpty;
    this.members = new Map();
    this.hostId = null;
    this.game = null;
    this.roster = [];
    this.timer = null;
    this.endsAt = 0;
    this.botTimers = new Set();
    this.quietSince = Date.now();
    this.closed = false;
    this.settings = {
      mode: 'online',
      deck: 'auto',        // 'auto' draws roles by the numbers below, 'custom' deals exactly settings.cards
      impostors: 1,
      neutrals: 0,
      autoNumbers: true,   // the numbers follow the size of the lobby until the host changes them
      off: [],
      cards: [],
      mayor: true,
      quietFirst: false,
      showRoles: true,
      night: 45, day: 120, vote: 30,
    };
  }

  get phase() { return this.game?.phase ?? 'lobby'; }
  get playing() { return Boolean(this.game) && this.phase !== 'end'; }

  // ---- People ----

  add({ name, face, send = null, bot = false }) {
    if (this.members.size >= MAX_PLAYERS) return { error: 'This lobby is full (12 players).' };
    const wanted = cleanName(name) || 'Villager';
    const taken = new Set([...this.members.values()].map((m) => m.name.toLowerCase()));
    let unique = wanted;
    for (let i = 2; taken.has(unique.toLowerCase()); i++) unique = `${wanted.slice(0, 11).trim()} ${i}`;
    const m = {
      id: id(), token: id(16), name: unique, face: this.freeFace(face), send, bot,
      voice: false, muted: false, lostAt: null, joinedAt: Date.now(), chatTimes: [],
    };
    this.members.set(m.id, m);
    if (!this.hostId && !bot) this.hostId = m.id;
    this.fitNumbers();
    this.push();
    return { member: m };
  }

  freeFace(wanted, except = null) {
    const used = new Set([...this.members.values()].filter((m) => m.id !== except).map((m) => m.face));
    const free = Array.from({ length: FACES }, (_, i) => i).filter((f) => !used.has(f));
    if (free.includes(wanted)) return wanted;
    return free[Math.floor(Math.random() * free.length)];
  }

  /** Come back to a seat. Returns the member, or null if the token is unknown. */
  resume(token, send) {
    const m = [...this.members.values()].find((x) => !x.bot && x.token === token);
    if (!m) return null;
    const old = m.send;
    m.send = send;
    m.lostAt = null;
    m.voice = false;
    if (old && old !== send) old({ t: 'replaced' });
    if (!this.members.get(this.hostId)?.send) this.passHost();
    this.push();
    return m;
  }

  /** The connection dropped. The seat is kept for a while. */
  drop(memberId, send) {
    const m = this.members.get(memberId);
    if (!m || m.send !== send) return;
    m.send = null;
    m.voice = false;
    m.lostAt = Date.now();
    this.afterChange();
  }

  leave(memberId) {
    const m = this.members.get(memberId);
    if (!m) return;
    this.members.delete(memberId);
    if (this.playing) E.removePlayer(this.game, memberId);
    if (this.hostId === memberId) this.passHost();
    this.fitNumbers();
    this.afterChange();
  }

  passHost() {
    const humans = [...this.members.values()].filter((m) => !m.bot);
    const next = humans.find((m) => m.send) ?? humans.find((m) => m.id === this.hostId) ?? humans[0];
    this.hostId = next?.id ?? null;
  }

  /** Called every few seconds: hand over from missing hosts, free seats of people who are gone. */
  sweep(now = Date.now()) {
    const humans = [...this.members.values()].filter((m) => !m.bot);
    if (humans.some((m) => m.send)) this.quietSince = now;
    else if (now - this.quietSince > 10 * MINUTE || !humans.length) return this.close();
    const host = this.members.get(this.hostId);
    if (host && !host.send && now - host.lostAt > 45 * SECOND && humans.some((m) => m.send)) {
      this.passHost();
      this.push();
    }
    for (const m of humans) {
      if (!m.send && now - m.lostAt > 5 * MINUTE && humans.some((x) => x.send)) this.leave(m.id);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    for (const t of this.botTimers) clearTimeout(t);
    this.onEmpty(this);
  }

  fitNumbers() {
    const n = Math.max(MIN_PLAYERS, this.members.size);
    const s = this.settings;
    s.impostors = s.autoNumbers ? suggestedImpostors(n) : Math.min(s.impostors, maxImpostors(n));
    s.neutrals = s.autoNumbers ? suggestedNeutrals(n) : Math.min(s.neutrals, maxNeutrals(n, s.impostors));
  }

  // ---- Messages from a player ----

  handle(memberId, msg) {
    const m = this.members.get(memberId);
    if (!m) return;
    const host = memberId === this.hostId;
    const g = this.game;
    switch (msg.t) {
      case 'settings':
        // The host can move the talking on or off the phones at any time. The rest waits for the lobby.
        if (host) this.changeSettings(this.playing ? { mode: msg.set?.mode } : msg.set);
        break;
      case 'look':
        if (!this.playing) { m.face = this.freeFace(msg.face, m.id); this.push(); }
        break;
      case 'bot':
        if (host && !this.playing) {
          const used = new Set([...this.members.values()].map((x) => x.name));
          this.add({ name: BOT_NAMES.find((n) => !used.has(n)), bot: true });
        }
        break;
      case 'kick':
        if (host && !this.playing && msg.id !== memberId && this.members.has(msg.id)) {
          this.members.get(msg.id).send?.({ t: 'kicked' });
          this.leave(msg.id);
        }
        break;
      case 'start': if (host && !this.playing) this.start(); break;
      case 'lobby': if (host && this.phase === 'end') { this.game = null; this.push(); } break;
      case 'ready':
        if (g && ['reveal', 'day', 'news', 'verdict'].includes(this.phase) && g.players.get(memberId)?.alive) {
          g.ready.add(memberId);
          this.afterChange();
        }
        break;
      case 'act': if (g && E.act(g, memberId, { mode: msg.mode, target: msg.target ?? null, guess: msg.guess ?? null })) this.afterChange(); break;
      case 'vote': if (g && E.castVote(g, memberId, msg.target ?? null)) this.afterChange(); break;
      case 'chat': this.chat(m, msg.text); break;
      case 'voice':
        m.voice = this.settings.mode === 'online' && Boolean(msg.on);
        m.muted = Boolean(msg.muted);
        this.push();
        break;
      case 'sig': {
        const to = this.members.get(msg.to);
        if (m.voice && to?.voice) to.send?.({ t: 'sig', from: m.id, data: msg.data });
        break;
      }
      default:
    }
  }

  changeSettings(set) {
    if (!set || typeof set !== 'object') return;
    const s = this.settings;
    if (set.mode === 'online' || set.mode === 'room') s.mode = set.mode;
    if (s.mode === 'room') for (const m of this.members.values()) m.voice = false;
    if (set.deck === 'custom' && !s.cards.length) {
      // Start from a sensible deck instead of an empty one.
      s.cards = E.dealCards(Math.max(MIN_PLAYERS, this.members.size), { ...s, deck: 'auto' });
    }
    if (set.deck === 'auto' || set.deck === 'custom') s.deck = set.deck;
    for (const k of ['impostors', 'neutrals']) {
      if (!Number.isInteger(set[k])) continue;
      s.autoNumbers = false;
      s[k] = Math.max(k === 'impostors' ? 1 : 0, set[k]);
      this.fitNumbers();
    }
    if (Array.isArray(set.off)) s.off = ALL_CARDS.filter((c) => set.off.includes(c));
    if (Array.isArray(set.cards)) s.cards = set.cards.filter((c) => ALL_CARDS.includes(c)).slice(0, MAX_PLAYERS);
    for (const k of ['mayor', 'quietFirst', 'showRoles']) if (typeof set[k] === 'boolean') s[k] = set[k];
    for (const k of Object.keys(TIMES)) if (TIMES[k].includes(set[k])) s[k] = set[k];
    this.push();
  }

  // ---- Chat ----

  /** Who a chat line from this member reaches right now, and in which channel. */
  chatAudience(m) {
    const g = this.game;
    if (this.settings.mode !== 'online') return null;
    const p = g?.players.get(m.id);
    if (this.phase === 'night' && p?.alive) {
      if (!E.isImpostor(p)) return null;
      return { channel: 'impostor', ids: E.living(g).filter(E.isImpostor).map((x) => x.id) };
    }
    if (this.phase === 'reveal' && p?.alive) return null;
    const ids = [...this.members.keys()].filter((x) => E.canHear(g, x, m.id));
    return { channel: this.playing && !p?.alive ? 'ghost' : 'all', ids };
  }

  chat(m, raw) {
    const text = cleanChat(raw);
    const now = Date.now();
    m.chatTimes = m.chatTimes.filter((t) => now - t < 5 * SECOND);
    if (!text || m.chatTimes.length >= 6) return;
    const to = this.chatAudience(m);
    if (!to) return;
    m.chatTimes.push(now);
    for (const x of to.ids) {
      this.members.get(x)?.send?.({ t: 'chat', from: m.id, name: m.name, face: m.face, channel: to.channel, text });
    }
  }

  // ---- The clock ----

  start() {
    if (deckProblem(this.members.size, this.settings)) return;
    this.fitNumbers();
    this.roster = [...this.members.values()].map(({ id: i, name, face, bot }) => ({ id: i, name, face, bot }));
    this.game = E.createGame(this.roster.map((r) => r.id), structuredClone(this.settings));
    this.game.electing = this.settings.mayor;
    this.enter('reveal');
  }

  enter(phase) {
    const g = this.game;
    if (phase === 'night') E.startNight(g);
    else if (phase === 'vote') E.startVote(g, g.electing ? 'mayor' : 'out');
    else g.phase = phase;
    g.ready = new Set();
    clearTimeout(this.timer);
    this.timer = null;
    this.endsAt = 0;
    if (phase !== 'end') {
      const nobodyToTalk = phase === 'day' && !this.waitingFor().length;
      this.setClock((nobodyToTalk ? 5 : FIXED[phase] ?? g.settings[phase]) * SECOND * this.timeScale);
    }
    this.moveBots();
    this.push();
  }

  setClock(ms) {
    clearTimeout(this.timer);
    this.endsAt = Date.now() + ms;
    this.length = Math.max(ms, 1);
    this.timer = setTimeout(() => this.next(), ms);
  }

  next() {
    const g = this.game;
    if (!g || this.closed) return;
    switch (g.phase) {
      // The village meets and picks a mayor before the first night.
      case 'reveal': this.enter(g.electing ? 'day' : 'night'); break;
      case 'night': E.resolveNight(g); this.enter('news'); break;
      case 'news': this.enter(g.winner ? 'end' : 'day'); break;
      case 'day': this.enter('vote'); break;
      case 'vote': E.resolveVote(g); this.enter('verdict'); break;
      case 'verdict': g.electing = false; this.enter(g.winner ? 'end' : 'night'); break;
      default:
    }
  }

  /** Living people whose answer we wait for: connected humans, or everyone when only bots are left. */
  waitingFor() {
    const alive = E.living(this.game).map((p) => p.id);
    const bots = this.phase === 'night' || this.phase === 'vote';
    return alive.filter((i) => {
      const m = this.members.get(i);
      return m && (m.bot ? bots : m.send);
    });
  }

  needReady() {
    const n = this.waitingFor().length;
    return this.phase === 'day' ? Math.floor(n / 2) + 1 : n;
  }

  afterChange() {
    const g = this.game;
    if (this.playing) {
      if (g.winner && !['news', 'verdict'].includes(g.phase)) return this.enter('end');
      const wait = this.waitingFor();
      const has = g.phase === 'night' ? g.actions : g.phase === 'vote' ? g.votes : g.ready;
      const count = wait.filter((i) => has.has(i)).length;
      // A short pause, so the last player can see their choice land or change it.
      if (wait.length && count >= this.needReady() && this.endsAt - Date.now() > 1200 * this.timeScale) {
        this.setClock(1200 * this.timeScale);
      }
    }
    this.push();
  }

  moveBots() {
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers.clear();
    const g = this.game;
    if (!['night', 'vote'].includes(g.phase)) return;
    const { phase, night } = g;
    for (const r of this.roster.filter((x) => x.bot && g.players.get(x.id).alive)) {
      const t = setTimeout(() => {
        this.botTimers.delete(t);
        if (this.closed || g !== this.game || g.phase !== phase || g.night !== night) return;
        const any = (l) => l[Math.floor(Math.random() * l.length)] ?? null;
        if (phase === 'night') {
          const o = any(E.optionsFor(g, r.id));
          if (o) E.act(g, r.id, { mode: o.mode, target: o.targets && any(o.targets), guess: any(Object.keys(ROLES)) });
        } else {
          const mine = g.players.get(r.id);
          const fits = (i) => i && i !== r.id && g.players.get(i).alive && !(E.isImpostor(mine) && E.isImpostor(g.players.get(i)));
          // Bots mostly follow the crowd. Otherwise nobody would ever reach a majority.
          const said = any([...g.votes.values()].filter(fits));
          const own = any(E.living(g).map((p) => p.id).filter(fits));
          E.castVote(g, r.id, said && Math.random() < 0.7 ? said : Math.random() < 0.3 ? null : own);
        }
        this.afterChange();
      }, (1500 + Math.random() * 5000) * this.timeScale);
      this.botTimers.add(t);
    }
  }

  // ---- What each player sees ----

  push() {
    if (this.closed) return;
    for (const m of this.members.values()) m.send?.(this.viewFor(m.id));
  }

  viewFor(me) {
    const g = this.game;
    const view = {
      t: 'state', code: this.code, you: me, host: this.hostId, phase: this.phase,
      settings: this.settings,
      members: [...this.members.values()].map((m) => ({
        id: m.id, name: m.name, face: m.face, bot: m.bot, online: m.bot || Boolean(m.send), voice: m.voice, muted: m.muted,
      })),
      hear: this.settings.mode === 'online' ? [...this.members.keys()].filter((x) => x !== me && E.canHear(g, me, x)) : [],
      speak: this.settings.mode === 'online' ? [...this.members.keys()].filter((x) => x !== me && E.canHear(g, x, me)) : [],
      canChat: Boolean(this.chatAudience(this.members.get(me))),
    };
    if (!g) return view;

    const p = g.players.get(me);
    const over = g.phase === 'end';
    const has = g.phase === 'night' ? g.actions : g.phase === 'vote' ? g.votes : g.ready;
    const team = p && E.isImpostor(p);
    Object.assign(view, {
      night: g.night,
      electing: Boolean(g.electing),
      mayor: g.mayor,
      possible: g.possible,
      remain: Math.max(0, this.endsAt - Date.now()),
      total: this.length,
      seats: this.roster.map((r) => {
        const s = g.players.get(r.id);
        const seat = { id: r.id, name: r.name, face: r.face, bot: r.bot, alive: s.alive, left: s.left, done: has.has(r.id) };
        // card is what everyone may know: a role, or null for "nobody can tell".
        if (over) seat.card = card(s.side, s.role);
        else if (!s.alive && g.settings.showRoles) seat.card = s.shown;
        else if (team && E.isImpostor(s)) seat.card = card(s.side, s.role);
        if (over && s.role === 'insane') seat.believed = s.believes;
        return seat;
      }),
      news: g.news, verdict: g.verdict,
      need: this.playing ? this.needReady() : 0,
      have: this.playing ? this.waitingFor().filter((i) => has.has(i)).length : 0,
    });
    if (g.phase === 'vote') Object.assign(view, { voteKind: g.voteKind, votesNeeded: E.votesNeeded(g), provoked: Object.fromEntries(g.provoked) });
    if (p) {
      view.me = {
        // The role they believe in. An Insane player's browser isn't told otherwise until the game ends.
        side: p.side, role: over ? p.role : p.believes, uses: p.uses,
        alive: p.alive,
        options: E.optionsFor(g, me),
        action: g.phase === 'night' ? g.actions.get(me) ?? null : null,
        voted: g.phase === 'vote' && g.votes.has(me),
        vote: g.votes.get(me) ?? null,
        ready: g.ready.has(me),
        bombs: p.bombs, candle: p.candle,
        log: p.log,
      };
      // Online, impostors plan in their own chat. In the same room they can't, so they see each other's picks.
      if (team && p.alive && g.phase === 'night' && this.settings.mode === 'room') {
        view.matePicks = E.living(g).filter((x) => x.id !== me && E.isImpostor(x) && g.actions.get(x.id)?.target)
          .map((x) => ({ id: x.id, ...g.actions.get(x.id) }));
      }
    }
    if (over) Object.assign(view, { winner: g.winner, winners: g.winners });
    return view;
  }
}
