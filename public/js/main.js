// The screens. The server sends a full picture of the game; this file draws it.
import {
  ROLES, SIDES, FACES, MIN_PLAYERS, MAX_PLAYERS, card, readCard, cardName, cardsOf, maxImpostors, maxNeutrals, deckProblem,
} from './roles.js';
import { portrait, sign, icon } from './art.js';
import { MODES, WIN, list, noteText } from './text.js';
import { connect, lastSeat } from './net.js';
import { createVoice } from './voice.js';
import { play, soundOn, toggleSound } from './sound.js';
import qrcode from '../vendor/qrcode.mjs';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const bar = $('#bar');
const chatBox = $('#chat');
const sheet = $('#sheet');

/** Make an element. Text always goes in as text, so names can't inject HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'art') el.innerHTML = v; // only ever our own drawings
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const button = (label, onclick, props = {}) => h('button', { type: 'button', class: 'btn', onclick, 'data-k': label, ...props }, label);

// ---- What this browser remembers ----
const store = {
  get(k) { try { return localStorage.getItem(`hushwick-${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`hushwick-${k}`, v); } catch { /* private window */ } },
};
const me = {
  name: store.get('name') ?? '',
  face: /^([0-9]|1[01])$/.test(store.get('face') ?? '') ? Number(store.get('face')) : Math.floor(Math.random() * FACES),
};
const invited = /^\/([a-z]{4})\/?$/i.exec(location.pathname)?.[1]?.toUpperCase() ?? '';

let view = null;       // the last state from the server
let deadline = 0;
let online = false;
let choice = {};       // what I picked but haven't confirmed: { mode, target, guess }
let typedCode = invited;
let homeError = '';
let chatOpen = false;
let unread = 0;
let busyVoice = false;
const lines = [];

// ---- Connection ----
const net = connect((m) => {
  switch (m.t) {
    case 'online':
      online = true;
      if (voice.joined) voice.reset();
      draw();
      break;
    case 'offline': online = false; draw(); break;
    case 'joined':
      voice.setIce(m.ice);
      homeError = '';
      history.replaceState(null, '', `/${m.code}`);
      break;
    case 'state': receive(m); break;
    case 'chat': addLine(m); break;
    case 'sig': voice.onSignal(m.from, m.data); break;
    case 'error': homeError = m.msg; draw(); break;
    case 'gone': goHome('That lobby has closed.'); break;
    case 'kicked': goHome('The host removed you from the lobby.'); break;
    case 'replaced': goHome('You continued in another tab or on another device.'); break;
    default:
  }
});
const voice = createVoice({
  signal: (to, data) => net.send({ t: 'sig', to, data }),
  changed: (what) => (what === 'talk' ? markTalking() : draw()),
});

function goHome(message = '') {
  view = null;
  voice.stop();
  lines.length = 0;
  homeError = message;
  typedCode = '';
  chatOpen = false;
  if (sheet.open) sheet.close();
  history.replaceState(null, '', '/');
  draw();
}

function receive(m) {
  const before = view;
  view = m;
  deadline = m.remain ? Date.now() + m.remain : 0;
  const changed = !before || before.phase !== m.phase || before.night !== m.night;
  if (changed) {
    choice = {};
    if (before) play(m.phase);
    if (m.phase === 'lobby' || m.phase === 'reveal') lines.length = 0;
    if (sheet.open && before) sheet.close();
  }
  if (voice.joined && !m.members.find((x) => x.id === m.you)?.voice && m.settings.mode === 'online' && online) {
    net.send({ t: 'voice', on: true, muted: voice.muted });
  }
  if (before && before.settings.mode !== m.settings.mode && m.phase !== 'lobby') {
    toast(m.settings.mode === 'room' ? 'The host turned voice and chat off.' : 'The host turned voice and chat on.');
  }
  voice.update(m);
  keepAwake(!['lobby', 'end'].includes(m.phase));
  draw(changed);
  if (changed) window.scrollTo(0, 0);
}

let lock = null;
let wantAwake = false;
async function keepAwake(yes) {
  wantAwake = yes;
  try {
    if (yes && !lock && !document.hidden) {
      lock = await navigator.wakeLock?.request('screen') ?? null;
      lock?.addEventListener('release', () => { lock = null; });
    } else if (!yes && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(wantAwake); });

// ---- Drawing ----
// Redrawing while a finger is down would swallow the tap, so wait until it lifts.
let fingerDown = 0;
let owed = false;
window.addEventListener('pointerdown', () => { fingerDown = Date.now(); }, true);
const lift = () => { fingerDown = 0; if (owed) setTimeout(() => draw(), 0); };
window.addEventListener('pointerup', lift, true);
window.addEventListener('pointercancel', lift, true);

function draw(entering = false) {
  if (fingerDown && Date.now() - fingerDown < 10_000 && !entering) { owed = true; return; }
  owed = false;
  const active = document.activeElement;
  const key = active?.dataset?.k;
  const caret = active?.selectionStart;
  document.body.dataset.scene = view?.phase ?? 'home';
  document.body.dataset.winner = view?.winner ?? '';
  drawBar();
  stage.replaceChildren(...[!view ? home() : view.phase === 'lobby' ? lobby() : view.phase === 'end' ? ending() : round()].flat(9).filter(Boolean));
  stage.classList.toggle('enter', entering);
  drawChat();
  markTalking();
  tick();
  if (key && !document.activeElement?.dataset?.k) {
    const again = document.querySelector(`[data-k="${CSS.escape(key)}"]`);
    again?.focus({ preventScroll: true });
    if (caret !== null && caret !== undefined && again?.setSelectionRange) try { again.setSelectionRange(caret, caret); } catch { /* not a text box */ }
  }
}

const isHost = () => view.host === view.you;
const roomMode = () => view.settings.mode === 'room';
const person = (id) => view.seats?.find((s) => s.id === id) ?? view.members.find((m) => m.id === id);
const nameOf = (id) => (id === view.you ? 'you' : person(id)?.name ?? 'someone');
const plainName = (id) => person(id)?.name ?? 'Someone';

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 4500);
}

/** In same-room mode, hide something until it is held down. */
function secret(node, label = 'Hold to read your secret') {
  if (!roomMode()) return node;
  const show = (yes) => () => box.classList.toggle('open', yes);
  const box = h('div', { class: 'secret', tabindex: 0, role: 'button', 'aria-label': label, 'data-k': label,
    onpointerdown: show(true), onpointerup: show(false), onpointerleave: show(false), onpointercancel: show(false), onblur: show(false),
    onkeydown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); show(true)(); } },
    onkeyup: show(false), oncontextmenu: (e) => e.preventDefault() },
  h('div', { class: 'secret-inside' }, node), h('div', { class: 'secret-cover' }, label));
  return box;
}

// ---- Top bar ----
function drawBar() {
  if (!view) {
    bar.replaceChildren(h('span', { class: 'grow' }), h('a', { class: 'text-link', href: '#roles' }, 'The roles'), howButton(), soundButton());
    return;
  }
  const kids = [
    h('button', { type: 'button', class: 'round', 'aria-label': 'Leave', title: 'Leave', 'data-k': 'leave', art: icon('exit'), onclick: askLeave }),
    view.phase === 'lobby' ? h('span', { class: 'grow' }) : h('span', { class: 'grow code-small' }, h('span', { class: 'code-small-text' }, view.code)),
  ];
  if (!online) kids.push(h('span', { class: 'pill bad' }, 'Reconnecting…'));
  if (!roomMode()) {
    if (!voice.joined) {
      kids.push(h('button', { type: 'button', class: 'pill', 'data-k': 'voice', disabled: busyVoice, onclick: joinVoice },
        h('span', { art: icon('mic') }), busyVoice ? 'Joining…' : 'Join voice'));
    } else {
      const blocked = !view.speak.length && view.members.length > 1;
      kids.push(h('button', { type: 'button', class: `pill ${voice.muted ? '' : 'on'}`, 'data-k': 'mic',
        'aria-label': voice.muted ? 'Turn microphone on' : 'Mute microphone', disabled: !voice.hasMic,
        onclick: () => { voice.setMuted(!voice.muted); net.send({ t: 'voice', on: true, muted: voice.muted }); draw(); } },
      h('span', { art: icon(voice.muted || blocked ? 'micoff' : 'mic') }),
      h('span', { class: 'long' }, !voice.hasMic ? 'Listening' : voice.muted ? 'Muted' : blocked ? 'Quiet now' : 'Mic on')));
      kids.push(h('button', { type: 'button', class: 'round', 'aria-label': 'Leave voice', title: 'Leave voice', 'data-k': 'novoice', art: icon('close'),
        onclick: () => { voice.stop(); net.send({ t: 'voice', on: false }); draw(); } }));
    }
    kids.push(h('button', { type: 'button', class: 'round chat-button', 'aria-label': unread ? `Chat, ${unread} new` : 'Chat', 'data-k': 'chat',
      onclick: () => { chatOpen = !chatOpen; unread = 0; draw(); if (chatOpen) chatScroll(); } },
    h('span', { art: icon('chat') }), unread ? h('b', { class: 'dot' }, String(Math.min(unread, 99))) : null));
  }
  kids.push(howButton(), soundButton());
  bar.replaceChildren(...kids);
}
const howButton = () => h('button', { type: 'button', class: 'round', 'aria-label': 'How to play', title: 'How to play', 'data-k': 'how', art: icon('help'), onclick: showRules });
const soundButton = () => h('button', { type: 'button', class: 'round sound', 'aria-label': 'Sounds', title: 'Sounds', 'aria-pressed': String(soundOn()), 'data-k': 'sound',
  art: icon(soundOn() ? 'bell' : 'belloff'), onclick: () => { toggleSound(); draw(); } });

async function joinVoice() {
  busyVoice = true;
  draw();
  const problem = await voice.start();
  busyVoice = false;
  if (!view || roomMode()) { voice.stop(); draw(); return; }
  net.send({ t: 'voice', on: true, muted: voice.muted });
  if (problem) toast(problem);
  draw();
}

function markTalking() {
  for (const el of document.querySelectorAll('[data-seat]')) el.classList.toggle('talking', voice.talking.has(el.dataset.seat));
}

// ---- Sheets ----
function openSheet(title, ...body) {
  sheet.replaceChildren(h('div', { class: 'sheet-in' },
    h('div', { class: 'sheet-head' }, h('h2', {}, title),
      h('button', { type: 'button', class: 'round', 'aria-label': 'Close', art: icon('close'), onclick: () => sheet.close() })),
    ...body.flat(9).filter(Boolean)));
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

function askLeave() {
  const playing = view.phase !== 'lobby' && view.phase !== 'end' && view.me?.alive;
  openSheet(playing ? 'Leave this game?' : 'Leave this lobby?',
    h('p', {}, playing ? 'You’re still in the game. If you leave, you’re out and can’t take your seat back.' : 'You can join again with the code.'),
    h('div', { class: 'row' }, button('Leave', () => { net.leave(); goHome(); }, { class: 'btn danger' }), button('Stay', () => sheet.close(), { class: 'btn quiet' })));
}

function roleList(cards, withBlurb = true) {
  return Object.entries(SIDES).map(([side, { plural }]) => {
    const mine = cards.filter((c) => readCard(c).side === side);
    return mine.length ? h('section', { class: `side-list ${side}` }, h('h3', {}, plural), h('ul', { class: 'roles' }, mine.map((c) => h('li', {},
      h('span', { art: sign(c) }), h('div', {}, h('b', {}, ROLES[readCard(c).role].name), withBlurb ? h('p', {}, ROLES[readCard(c).role].blurb) : null))))) : null;
  });
}

function showRules() {
  openSheet('How to play',
    h('div', { class: 'row' }, button(soundOn() ? 'Turn sounds off' : 'Turn sounds on', () => { toggleSound(); draw(); showRules(); }),
      view && isHost() && view.phase !== 'lobby' ? button(roomMode() ? 'Turn voice and chat on' : 'Turn voice and chat off', () => {
        net.send({ t: 'settings', set: { mode: roomMode() ? 'online' : 'room' } });
        sheet.close();
      }) : null),
    h('p', {}, 'Everyone gets a secret role. Impostors know each other. Nobody else knows anything.'),
    h('p', {}, h('b', {}, 'At night '), 'everyone picks what to do. An impostor either kills or uses their ability.'),
    h('p', {}, h('b', {}, 'In the morning '), 'you hear who died and read what you learned. Then the village talks and votes. It takes more than half of the living to send someone away, and not voting counts as a no.'),
    h('p', {}, h('b', {}, 'The village wins '), 'when every impostor and every killer is gone. ', h('b', {}, 'Impostors win '), 'when they make up half of the living. Neutral roles have goals of their own.'),
    h('p', {}, h('b', {}, 'The mayor '), 'is elected on the first day. Their vote counts as one and a half.'),
    view?.possible ? [h('h2', {}, view.settings.deck === 'custom' ? 'Roles in this game' : 'Roles that can be in this game'), roleList(view.possible)]
      : [h('h2', {}, 'Roles'), roleList(ALL_ROLES)]);
}
// Each role once, under the first side it can be on.
const ALL_ROLES = Object.entries(ROLES).map(([r, { sides }]) => card(sides[0], r));

// ---- Home ----
function home() {
  const old = lastSeat();
  const name = h('input', { id: 'name', class: 'field', maxlength: 14, autocomplete: 'nickname', value: me.name, 'data-k': 'name',
    oninput: (e) => { me.name = e.target.value; store.set('name', me.name); } });
  const code = h('input', { id: 'code', class: 'field code-field', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Code', 'aria-label': 'Lobby code', value: typedCode, 'data-k': 'code',
    oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); typedCode = e.target.value; } });
  const need = () => {
    if (me.name.trim()) return true;
    homeError = 'Type your name first.';
    draw();
    $('#name').focus();
    return false;
  };
  const join = (e) => {
    e?.preventDefault();
    if (!need()) return;
    if (typedCode.length !== 4) { homeError = 'A lobby code has four letters.'; draw(); $('#code').focus(); return; }
    net.send({ t: 'join', code: typedCode, name: me.name, face: me.face });
  };
  const create = (e) => { e?.preventDefault(); if (need()) net.send({ t: 'create', name: me.name, face: me.face }); };
  const pick = (f) => () => { me.face = f; store.set('face', f); draw(); };

  return [h('section', { class: 'home' },
    h('div', { class: 'intro' },
      h('h1', { class: 'title' }, 'Hushwick'),
      h('p', { class: 'lead' }, 'A game of secret roles for 4 to 12 people. Some of you are killers. One of you is wrong about everything and doesn’t know it.'),
      h('form', { class: 'entry', onsubmit: invited || typedCode ? join : create },
        h('label', { for: 'name' }, 'Your name'), name,
        h('p', { class: 'error', role: 'alert' }, homeError),
        invited
          ? [button(`Join lobby ${typedCode || invited}`, join, { class: 'btn main', type: 'submit', 'data-k': 'join' }), h('details', {}, h('summary', {}, 'Use another code, or open your own lobby'), h('div', { class: 'join' }, code), button('Open a new lobby', create))]
          : [button('Open a lobby', create, { class: 'btn main' }), h('div', { class: 'join' }, code, button('Join with a code', join))],
        old ? button(`Go back to lobby ${old.code}`, () => net.rejoin(old), { class: 'btn quiet' }) : null,
        online ? null : h('p', { class: 'dim' }, 'Starting the server. After a quiet spell this takes up to a minute.'))),
    h('div', { class: 'wall', role: 'radiogroup', 'aria-label': 'Pick your portrait' }, Array.from({ length: FACES }, (_, f) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(f === me.face), 'aria-label': `Portrait ${f + 1}`, 'data-k': `face-${f}`, class: f === me.face ? 'mine' : '', onclick: pick(f),
      art: portrait(f, { flip: f === me.face }) })))),
  h('section', { class: 'about' },
    h('div', { class: 'phases' },
      h('div', {}, h('h2', {}, 'Night'), h('p', {}, 'Everyone acts in secret. The doctor treats someone, the police lock a door, the impostors choose who dies.')),
      h('div', {}, h('h2', {}, 'Morning'), h('p', {}, 'You find out who didn’t make it, and read what you learned. Some of it may be false.')),
      h('div', {}, h('h2', {}, 'The vote'), h('p', {}, 'Argue it out. If more than half of the village agrees, that person has to go.'))),
    h('div', { class: 'ways' },
      h('div', {}, h('h3', {}, 'Playing online'), h('p', {}, 'Voice and text chat are built in. The dead can listen, but the living can’t hear them.')),
      h('div', {}, h('h3', {}, 'In the same room'), h('p', {}, 'Turn voice and chat off. Your role stays covered until you hold your finger on it.'))),
    h('h2', { id: 'roles' }, 'The roles'),
    h('p', { class: 'dim' }, 'Police, Lookout, Investigator, Trapper, Snitch, Provoker and Tracker can also be impostors.'),
    h('div', { class: 'role-columns' }, roleList(ALL_ROLES)),
    h('footer', {}, h('p', {}, 'Role symbols from ', h('a', { href: 'https://game-icons.net', rel: 'noopener' }, 'game-icons.net'), ', CC BY 3.0.'),
      h('a', { href: 'https://github.com/ilovecats81all/hushwick', rel: 'noopener' }, 'Source code on GitHub')))];
}

// ---- The village: everyone's portrait ----
function village(seats, { onpick, selected, extra, caption, asleep = () => false, off = () => false } = {}) {
  const n = seats.length;
  return h('div', { class: 'village', 'data-n': n <= 4 ? 'few' : n <= 9 ? 'some' : 'many' }, seats.map((s) => {
    const m = view.members.find((x) => x.id === s.id);
    const dead = s.alive === false;
    const pickable = onpick && !dead && !off(s);
    const over = view.phase === 'end';
    const showCard = 'card' in s && (!roomMode() || dead || over);
    const lines = [
      dead && showCard ? (s.card ? cardName(s.card) : 'Unknown role') : null,
      view.mayor === s.id && !dead ? 'Mayor' : null,
      s.id === view.host && view.phase === 'lobby' ? 'Host' : null,
      s.left ? 'Left' : m && !m.online ? 'Offline' : null,
      caption?.(s),
    ].filter(Boolean);
    const spoken = [s.name, s.id === view.you ? 'you' : null, dead ? 'dead' : null, ...lines].filter(Boolean).join(', ');
    return h(onpick ? 'button' : 'div', {
      type: onpick ? 'button' : null, 'data-k': `seat-${s.id}`, 'data-seat': s.id,
      class: ['seat', dead && 'dead', s.id === view.you && 'me', selected === s.id && 'picked', pickable && 'can', !dead && asleep(s) && 'asleep', m && !m.online && 'away'].filter(Boolean).join(' '),
      'aria-label': onpick ? spoken : null, 'aria-pressed': onpick ? String(selected === s.id) : null, 'aria-disabled': onpick && !pickable ? 'true' : null,
      onclick: onpick ? () => (pickable ? onpick(s.id) : toast(dead ? `${s.name} is dead.` : s.id === view.you ? 'You can’t pick yourself.' : `You can’t pick ${s.name} right now.`)) : null,
    },
    h('span', { class: 'art', art: portrait(s.face) }),
    showCard ? h('span', { class: 'badge', art: sign(s.card) }) : null,
    h('span', { class: 'plate' }, s.name),
    lines.length ? h('span', { class: 'lines' }, lines.map((l) => h('span', {}, l))) : null,
    extra?.(s));
  }));
}

// ---- Lobby ----
const clock = (v) => (v < 60 ? `${v} s` : v % 60 ? `${Math.floor(v / 60)}:${v % 60}` : `${v / 60} min`);
const set = (patch) => net.send({ t: 'settings', set: patch });

function segment(label, options, value, onpick) {
  return h('div', { class: 'setting' }, h('span', { class: 'label' }, label),
    h('div', { class: 'segment', role: 'group', 'aria-label': label }, options.map(([v, text]) => h('button', {
      type: 'button', 'data-k': `${label}-${v}`, 'aria-pressed': String(v === value), disabled: !isHost(), onclick: () => onpick(v) }, text))));
}
function toggle(label, hint, value, onpick) {
  return h('label', { class: 'setting switch' },
    h('span', { class: 'label' }, label, hint ? h('small', {}, hint) : null),
    h('input', { type: 'checkbox', role: 'switch', checked: value, disabled: !isHost(), 'data-k': label, onchange: (e) => onpick(e.target.checked) }));
}

/** Automatic: tap a card to leave it out. Hand-picked: say how many of each. */
function deck() {
  const s = view.settings;
  const host = isHost();
  const auto = s.deck === 'auto';
  const count = (c) => s.cards.filter((x) => x === c).length;
  const minus = (c) => { const cards = [...s.cards]; cards.splice(cards.lastIndexOf(c), 1); set({ cards }); };
  return Object.entries(SIDES).map(([side, { plural }]) => h('div', { class: 'deck-side' }, h('h3', {}, plural),
    h('div', { class: 'deck' }, cardsOf(side).map((c) => {
      const { role } = readCard(c);
      const { name, blurb } = ROLES[role];
      if (auto) {
        const on = !s.off.includes(c);
        return h('button', { type: 'button', class: `card ${on ? '' : 'out'}`, 'aria-pressed': String(on), disabled: !host, title: blurb, 'data-k': c,
          onclick: () => set({ off: on ? [...s.off, c] : s.off.filter((x) => x !== c) }) }, h('span', { art: sign(c) }), h('span', {}, name));
      }
      const n = count(c);
      return h('div', { class: `card ${n ? '' : 'out'}`, title: blurb }, h('span', { art: sign(c) }), h('span', { class: 'grow' }, name),
        host ? h('button', { type: 'button', class: 'step', 'aria-label': `One ${cardName(c)} less`, disabled: !n, 'data-k': `-${c}`, onclick: () => minus(c) }, '−') : null,
        h('b', { class: 'count' }, String(n)),
        host ? h('button', { type: 'button', class: 'step', 'aria-label': `One ${cardName(c)} more`, disabled: s.cards.length >= MAX_PLAYERS, 'data-k': `+${c}`, onclick: () => set({ cards: [...s.cards, c] }) }, '+') : null);
    }))));
}

function lobby() {
  const { members, settings: s } = view;
  const host = isHost();
  const n = Math.max(MIN_PLAYERS, members.length);
  const problem = deckProblem(members.length, s);
  const inVoice = members.filter((m) => m.voice).length;
  const upTo = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, String(from + i)]);

  const tiles = village(members, {
    extra: (m) => (host && m.id !== view.you ? h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${m.name}`, title: `Remove ${m.name}`, 'data-k': `x-${m.id}`, art: icon('close'), onclick: () => net.send({ t: 'kick', id: m.id }) }) : null),
  });
  for (let i = members.length; i < MIN_PLAYERS; i++) tiles.append(h('div', { class: 'seat vacant' }, h('span', { class: 'art' }), h('span', { class: 'plate' }, 'Empty')));
  if (members.length < MIN_PLAYERS) tiles.dataset.n = 'few';

  return [h('section', { class: 'lobby' },
    h('div', { class: 'gather' },
      h('div', { class: 'invite' },
        h('p', {}, 'Lobby code'),
        h('div', { class: 'code', 'aria-label': view.code.split('').join(' ') }, view.code),
        h('div', { class: 'row' }, button('Share the link', share), button('Show QR code', showQr))),
      tiles,
      h('div', { class: 'row' },
        button('Change my portrait', nextFace, { class: 'btn quiet' }),
        host && members.length < MAX_PLAYERS ? button('Add a bot', () => net.send({ t: 'bot' }), { class: 'btn quiet' }) : null)),
    h('div', { class: 'settings' },
      host ? null : h('p', { class: 'dim' }, `${plainName(view.host)} is the host and picks the settings.`),
      segment('Where are you playing?', [['online', 'Online'], ['room', 'Same room']], s.mode, (v) => set({ mode: v })),
      h('p', { class: 'hint' }, s.mode === 'online'
        ? `Voice and text chat are on.${inVoice ? ` ${inVoice} in voice now.` : ' Join voice at the top to talk.'}`
        : 'Voice and chat are off. Your role stays covered until you hold your finger on it.'),
      segment('Roles', [['auto', 'Automatic'], ['custom', 'Pick by hand']], s.deck, (v) => set({ deck: v })),
      s.deck === 'auto' ? [
        segment('Impostors', upTo(1, maxImpostors(n)), s.impostors, (v) => set({ impostors: v })),
        segment('Neutrals', upTo(0, maxNeutrals(n, s.impostors)), s.neutrals, (v) => set({ neutrals: v })),
      ] : h('p', { class: 'hint' }, `${s.cards.length} picked for ${members.length} ${members.length === 1 ? 'player' : 'players'}. Everyone can see this list during the game.`),
      h('details', { open: lobby.roles || s.deck === 'custom', ontoggle: (e) => { lobby.roles = e.target.open; } }, h('summary', { 'data-k': 'roles' }, s.deck === 'auto' ? 'Which roles can appear' : 'The roles'),
        s.deck === 'auto' ? h('p', { class: 'hint' }, `${host ? 'Tap a role to leave it out. ' : ''}${n <= 6 && s.neutrals ? 'With six players or fewer, the Serial Killer, Bomber and Sorcerer stay out.' : ''}`) : null, deck()),
      h('details', { open: lobby.rules, ontoggle: (e) => { lobby.rules = e.target.open; } }, h('summary', { 'data-k': 'rules' }, 'Rules and times'),
        toggle('Elect a mayor', 'On the first day. Their vote counts as one and a half.', s.mayor, (v) => set({ mayor: v })),
        toggle('Quiet first night', 'No attacks on the first night. Good for small groups.', s.quietFirst, (v) => set({ quietFirst: v })),
        toggle('Show the roles of the dead', null, s.showRoles, (v) => set({ showRoles: v })),
        segment('Night', [30, 45, 60, 90].map((v) => [v, clock(v)]), s.night, (v) => set({ night: v })),
        segment('Discussion', [60, 120, 180, 300].map((v) => [v, clock(v)]), s.day, (v) => set({ day: v })),
        segment('Vote', [20, 30, 45, 60].map((v) => [v, clock(v)]), s.vote, (v) => set({ vote: v }))))),
  dock(host ? button(problem ?? 'Start the game', () => net.send({ t: 'start' }), { class: 'btn main', disabled: Boolean(problem), 'data-k': 'start' })
    : h('p', { class: 'wait' }, problem ? `${problem}.` : `Waiting for ${plainName(view.host)} to start.`))];
}

function nextFace() {
  const used = new Set(view.members.map((m) => m.face));
  const mine = view.members.find((m) => m.id === view.you).face;
  for (let i = 1; i < FACES; i++) {
    const f = (mine + i) % FACES;
    if (!used.has(f)) { me.face = f; store.set('face', f); net.send({ t: 'look', face: f }); return; }
  }
  toast('All the other portraits are taken.');
}

const link = () => `${location.origin}/${view.code}`;
async function share() {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Hushwick', text: `Join my Hushwick lobby. The code is ${view.code}.`, url: link() }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link()); toast('Link copied.'); } catch { openSheet('Your lobby link', h('p', { class: 'link' }, link())); }
}
function showQr() {
  const qr = qrcode(0, 'M');
  qr.addData(link());
  qr.make();
  openSheet('Scan to join', h('div', { class: 'qr', art: qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true }) }), h('p', { class: 'link' }, link()));
}

// ---- A round ----
const heading = (title, ...sub) => h('div', { class: 'heading' }, h('h1', {}, title), sub.flat().filter(Boolean).map((x) => h('p', {}, x)));
const dock = (...kids) => h('div', { class: 'dock' }, ...kids);
const myCard = () => card(view.me.side, view.me.role);
const aRole = (c) => (c ? `the ${cardName(c)}` : null);

function roleLine() {
  if (!view.me) return h('p', { class: 'whoami' }, 'You’re watching. You can play in the next game.');
  if (!view.me.alive) return h('p', { class: 'whoami' }, roomMode() ? 'You’re dead. Keep what you know to yourself.' : 'You’re dead. Only the dead can hear or read you.');
  return null;
}

function notes(night) {
  const mine = (view.me?.log ?? []).filter((n) => n.night === night);
  // In the same room everyone gets this box, so having one gives nothing away.
  if (!mine.length && !(roomMode() && view.me)) return null;
  return secret(h('ul', { class: 'notes' }, mine.length ? mine.map((n) => h('li', {}, noteText(n, nameOf))) : h('li', {}, 'You learned nothing last night.')), 'Hold to read what you learned');
}

function round() {
  switch (view.phase) {
    case 'reveal': return reveal();
    case 'night': return night();
    case 'news': return news();
    case 'day': return day();
    case 'vote': return vote();
    default: return verdict();
  }
}

function reveal() {
  if (!view.me) return [heading('The roles are being dealt'), roleLine(), village(view.seats)];
  const { side, role } = view.me;
  const mates = view.seats.filter((s) => s.card && s.id !== view.you);
  return [h('section', { class: 'reveal' },
    secret(h('div', { class: `role-card ${side}` },
      h('span', { class: 'big', art: sign(myCard()) }),
      h('p', { class: 'which' }, SIDES[side].name), h('h1', {}, ROLES[role].name), h('p', { class: 'blurb' }, ROLES[role].blurb),
      side === 'impostor' ? h('p', { class: 'mates' }, 'Each night you either kill or use your ability. ', mates.length ? `Your team: ${mates.map((m) => `${m.name} (${ROLES[readCard(m.card).role].name})`).join(', ')}.` : 'You’re the only impostor.') : null), 'Hold to see your role')),
  dock(view.me.ready ? waiting() : button('I know my role', () => net.send({ t: 'ready' }), { class: 'btn main' }))];
}

const waiting = (text = 'Waiting for the others') => h('p', { class: 'wait' }, `${text} (${view.have} of ${view.need}).`);

function pickGuess(then) {
  openSheet('What is their role?', h('div', { class: 'deck' }, Object.keys(ROLES).filter((r) => view.possible.some((c) => readCard(c).role === r)).map((r) => h('button', { type: 'button', class: 'card', onclick: () => { sheet.close(); then(r); } },
    h('span', { art: sign(card(ROLES[r].sides[0], r)) }), h('span', {}, ROLES[r].name)))));
}

function night() {
  const mine = view.me;
  const asleep = (s) => s.done;
  if (!mine?.alive) return [heading(`Night ${view.night}`, 'The village decides in the dark.'), roleLine(), village(view.seats, { asleep }), dock(h('p', { class: 'wait' }, `${view.have} of ${view.need} are done.`))];

  const hidden = roomMode();
  const { options, action } = mine;
  const acted = action && choice.mode === undefined;
  const option = options.find((o) => o.mode === (choice.mode ?? action?.mode)) ?? options[0];
  const text = MODES[option.mode];
  const target = acted ? action.target : choice.target;
  const guess = acted ? action.guess : choice.guess;
  const who = target ? plainName(target) : null;
  const pickMode = (mode) => { choice = { mode, target: choice.target }; draw(); };
  const send = (a) => { net.send({ t: 'act', ...a }); choice = {}; draw(); };
  const uses = mine.uses !== null && option.mode !== 'kill' && option.mode !== 'hunch' ? `${mine.uses} ${mine.uses === 1 ? 'use' : 'uses'} left.` : null;
  const team = view.seats.filter((s) => s.card && s.alive && s.id !== view.you).map((s) => s.name);
  const picks = (view.matePicks ?? []).map((p) => `${plainName(p.id)}: ${MODES[p.mode].label.toLowerCase()} ${nameOf(p.target)}.`);

  // In the same room every screen looks alike: two plans, any portrait, and the meaning under your finger.
  const plans = hidden ? ['Plan A', 'Plan B'] : options.map((o) => MODES[o.mode].label);
  const planOf = (i) => options[i] ?? options[0];
  const at = Math.max(0, options.indexOf(option));
  const chooser = hidden || options.length > 1 ? h('div', { class: 'segment plans', role: 'group', 'aria-label': 'Your plan' }, plans.map((label, i) => h('button', {
    type: 'button', 'data-k': `plan-${i}`, 'aria-pressed': String((hidden ? choice.plan ?? at : at) === i),
    onclick: () => { pickMode(planOf(i).mode); if (hidden) { choice.plan = i; draw(); } } }, label))) : null;
  const ask = hidden ? secret(h('div', { class: 'ask' },
    h('b', {}, `You are the ${ROLES[mine.role].name}.`),
    options.map((o, i) => h('span', {}, `${options.length > 1 ? `Plan ${'AB'[i]}: ` : ''}${MODES[o.mode].ask} ${o.targets ? '' : 'Tap anyone to confirm.'}`)),
    uses ? h('span', {}, uses) : null, team.length ? h('span', {}, `Your team: ${team.join(', ')}. ${picks.join(' ')}`) : null), 'Hold to see what to do') : null;

  const needsTarget = Boolean(option.targets) || hidden;
  const ready = (!needsTarget || target) && (option.mode !== 'strike' || guess);
  const confirm = () => {
    if (option.targets && !option.targets.includes(target)) { toast(`You can’t pick ${who} for this.`); return; }
    send({ mode: option.mode, target: option.targets ? target : null, guess });
  };
  const sentence = !option.targets ? text.verb : option.mode === 'strike' && guess ? `Strike ${who} as the ${ROLES[guess].name}` : `${text.verb} ${who}`;
  return [
    heading(hidden ? `Night ${view.night}` : text.ask, hidden ? 'Pick a plan and a player.' : [text.hint, uses].filter(Boolean).join(' ') || `Night ${view.night}`),
    ask, chooser,
    village(view.seats, {
      selected: target,
      onpick: needsTarget ? (id) => { choice = { ...choice, mode: option.mode, target: id, guess: null }; draw(); } : undefined,
      off: (s) => (hidden ? s.id === view.you : !option.targets?.includes(s.id)),
      asleep,
      caption: (s) => [!hidden && mine.bombs.includes(s.id) && s.alive ? 'Dynamite' : null, !hidden && mine.candle === s.id && s.alive ? 'Your candle' : null].filter(Boolean).join(', ') || null,
    }),
    acted ? dock(waiting(action.mode === 'stay' ? 'You’re doing nothing tonight. Waiting' : `${hidden ? 'Done' : sentence}. Waiting`), h('p', { class: 'small' }, 'You can still change your mind.'))
      : dock(option.mode === 'strike' && target && !guess
        ? button('Name their role', () => pickGuess((r) => { choice = { ...choice, guess: r }; draw(); }), { class: 'btn main', 'data-k': 'confirm' })
        : button(!ready ? 'Pick a player' : hidden ? `Confirm ${who}` : sentence, confirm, { class: 'btn main', disabled: !ready, 'data-k': 'confirm' }),
      button('Do nothing tonight', () => send({ mode: 'stay' }), { class: 'btn quiet', 'data-k': 'stay' })),
  ];
}

function news() {
  const { dead, pointing } = view.news;
  const names = dead.map((id) => (id === view.you ? 'You' : plainName(id)));
  const title = !dead.length ? 'Nobody died' : dead.length === 1 ? `${names[0]} ${names[0] === 'You' ? 'are' : 'is'} dead` : `${list(names)} are dead`;
  return [
    heading(title,
      view.settings.showRoles ? dead.map((id) => { const s = person(id); return s.card ? `${s.name} was ${aRole(s.card)}.` : `Nobody can tell what ${s.name} was.`; }) : [],
      pointing.map(({ by, to }) => `${plainName(by)} is pointing at ${to === view.you ? 'you' : plainName(to)}.`)),
    roleLine(), notes(view.night),
    village(view.seats),
    view.me?.alive ? dock(view.me.ready ? waiting() : button('Continue', () => net.send({ t: 'ready' }), { class: 'btn main' })) : null];
}

function myRoleButton() {
  if (!view.me) return null;
  return button('My role and notes', () => {
    const c = myCard();
    const nights = [...new Set(view.me.log.map((n) => n.night))];
    openSheet('My role and notes', secret(h('div', {},
      h('div', { class: 'role-row' }, h('span', { art: sign(c) }), h('div', {}, h('b', {}, cardName(c)), h('p', {}, ROLES[view.me.role].blurb))),
      nights.length ? nights.map((n) => [h('h3', {}, `Night ${n}`), h('ul', { class: 'notes' }, view.me.log.filter((x) => x.night === n).map((x) => h('li', {}, noteText(x, nameOf))))]) : h('p', { class: 'dim' }, 'What you learn at night is written down here.')), 'Hold to read'));
  }, { class: 'btn quiet' });
}

function day() {
  return [
    view.electing ? heading('The village meets', 'Who should be mayor? Their vote will count as one and a half.') : heading('Talk it over', 'Who is lying, and who is just wrong?'),
    roleLine(), view.electing ? null : notes(view.night),
    village(view.seats),
    dock(view.me?.alive ? (view.me.ready ? h('p', { class: 'wait' }, `Ready to vote: ${view.have} of ${view.need} needed.`)
      : button(`Ready to vote (${view.have} of ${view.need})`, () => net.send({ t: 'ready' }), { class: 'btn main', 'data-k': 'ready' })) : null, myRoleButton())];
}

function vote() {
  const mine = view.me;
  const mayor = view.voteKind === 'mayor';
  const provoked = (s) => (view.provoked[s.id] && s.alive ? `Starts with ${view.provoked[s.id]} votes` : null);
  const title = mayor ? 'Who becomes mayor?' : 'Who has to go?';
  const rule = mayor ? 'The most votes wins. A tie means no mayor.' : `It takes ${view.votesNeeded} votes.`;
  if (!mine?.alive) return [heading(title, rule), roleLine(), village(view.seats, { caption: provoked }), dock(h('p', { class: 'wait' }, `${view.have} of ${view.need} have voted.`))];
  const target = mine.voted ? mine.vote : choice.target;
  const send = (t) => net.send({ t: 'vote', target: t });
  return [
    heading(title, `${rule} You can’t take your vote back.`),
    village(view.seats, { selected: target, onpick: mine.voted ? undefined : (id) => { choice = { target: id }; draw(); }, off: (s) => !mayor && s.id === view.you,
      caption: (s) => [provoked(s), s.done && s.alive ? 'Voted' : null].filter(Boolean).join(', ') || null }),
    mine.voted ? dock(waiting(target ? `You voted for ${target === view.you ? 'yourself' : plainName(target)}. Waiting` : 'You voted for nobody. Waiting'))
      : dock(button(target ? `Vote for ${target === view.you ? 'yourself' : plainName(target)}` : 'Pick a player', () => send(target), { class: 'btn main', disabled: !target, 'data-k': 'confirm' }),
        button('Vote for nobody', () => send(null), { class: 'btn quiet' })),
  ];
}

function ballots(s) {
  const voters = Object.entries(view.verdict?.votes ?? {}).filter(([, t]) => t === s.id).map(([v]) => person(v));
  return voters.length ? h('span', { class: 'ballots', 'aria-label': `Votes from ${list(voters.map((v) => v.name))}` }, voters.map((v) => h('span', { title: v.name, art: portrait(v.face) }))) : null;
}

function verdict() {
  const { kind, out, mayor, votes, need, provoked = {} } = view.verdict;
  const seat = out && person(out);
  const nobody = Object.values(votes).filter((t) => t === null).length;
  const caption = (s) => (provoked[s.id] && (s.alive || s.id === out) ? `Started with ${provoked[s.id]}` : null);
  return [
    kind === 'mayor' ? heading(mayor ? `${mayor === view.you ? 'You are' : `${plainName(mayor)} is`} the mayor` : 'No mayor', mayor ? 'Their vote counts as one and a half.' : 'The vote was tied.')
      : heading(out ? `${out === view.you ? 'You were' : `${seat.name} was`} sent away` : 'Nobody was sent away',
        out ? (view.settings.showRoles ? (seat.card ? `${seat.name} was ${aRole(seat.card)}.` : `Nobody can tell what ${seat.name} was.`) : null) : `Nobody reached ${need} votes.`,
        nobody ? `${nobody} voted for nobody.` : null),
    roleLine(),
    village(view.seats, { extra: ballots, caption }),
    view.me?.alive ? dock(view.me.ready ? waiting() : button('Continue', () => net.send({ t: 'ready' }), { class: 'btn main' })) : null];
}

function ending() {
  const [title, sub] = WIN[view.winner];
  const won = view.winners.includes(view.you);
  const mine = view.seats.find((s) => s.id === view.you);
  return [
    heading(title, sub, view.me ? `${won ? 'You won.' : 'You lost.'}${mine?.believed ? ' You were insane the whole time.' : ''}` : null),
    h('ul', { class: 'results' }, [...view.seats].sort((a, b) => view.winners.includes(b.id) - view.winners.includes(a.id)).map((s) => h('li', { class: view.winners.includes(s.id) ? 'won' : '' },
      h('span', { class: 'mini', art: portrait(s.face) }),
      h('span', { class: 'who' }, h('b', {}, s.name), h('small', {}, s.believed ? `Insane, believed they were the ${ROLES[s.believed].name}` : cardName(s.card))),
      h('span', { class: 'fate' }, view.winners.includes(s.id) ? 'Won' : s.left ? 'Left' : s.alive ? 'Alive' : 'Dead'),
      h('span', { art: sign(s.card) })))),
    dock(isHost() ? button('Back to the lobby', () => net.send({ t: 'lobby' }), { class: 'btn main' }) : h('p', { class: 'wait' }, `Waiting for ${plainName(view.host)} to go back to the lobby.`))];
}

// ---- Chat ----
const chatList = h('ol', {});
const chatInput = h('input', { class: 'field', maxlength: 200, autocomplete: 'off', placeholder: 'Write to the village', 'aria-label': 'Message', enterkeyhint: 'send' });
const chatNote = h('p', { class: 'chat-note' });
const chatForm = h('form', { onsubmit: (e) => {
  e.preventDefault();
  if (chatInput.value.trim()) net.send({ t: 'chat', text: chatInput.value });
  chatInput.value = '';
} }, chatInput, h('button', { type: 'submit', class: 'btn' }, 'Send'));
chatBox.append(h('div', { class: 'chat-head' }, h('h2', {}, 'Chat'),
  h('button', { type: 'button', class: 'round', 'aria-label': 'Close chat', art: icon('close'), onclick: () => { chatOpen = false; draw(); } })), chatList, chatNote, chatForm);
const chatScroll = () => { chatList.scrollTop = chatList.scrollHeight; };
const wide = matchMedia('(min-width: 1000px)');
wide.addEventListener('change', () => draw());

function addLine(m) {
  lines.push(m);
  if (lines.length > 200) lines.shift();
  if (!chatOpen && !wide.matches && m.from !== view?.you) { unread += 1; drawBar(); }
  drawChat();
  chatScroll();
}

let drawnLines = [];
function drawChat() {
  const show = Boolean(view) && !roomMode();
  chatBox.hidden = !show || (!wide.matches && !chatOpen);
  document.body.classList.toggle('with-chat', show && wide.matches);
  if (!show) { chatOpen = false; unread = 0; return; }
  if (drawnLines.length !== lines.length || drawnLines.at(-1) !== lines.at(-1)) {
    drawnLines = [...lines];
    chatList.replaceChildren(...lines.map((l) => h('li', { class: l.channel }, h('span', { class: 'mini', art: portrait(l.face) }), h('div', {}, h('b', {}, l.name), h('p', {}, l.text)))));
  }
  const alive = view.me?.alive;
  const playing = !['lobby', 'end'].includes(view.phase);
  chatNote.textContent = !playing ? (lines.length ? '' : 'Say hello while you wait.')
    : !view.canChat ? 'The village is asleep. Chat opens in the morning.'
      : !alive ? 'Only the dead can read you.'
        : view.phase === 'night' ? 'Only your team can read this.' : '';
  chatInput.disabled = !view.canChat;
  chatForm.classList.toggle('off', !view.canChat);
}

// ---- The clock: a number, and a line across the top that runs out ----
function tick() {
  const left = deadline && view ? Math.max(0, deadline - Date.now()) : 0;
  let t = $('#clock');
  const wanted = Boolean(deadline) && view && !['lobby', 'end'].includes(view.phase);
  $('#time').style.transform = `scaleX(${wanted ? Math.min(1, left / view.total) : 0})`;
  if (!wanted) { t?.remove(); return; }
  if (!t) { t = h('span', { id: 'clock', role: 'timer' }); bar.querySelector('.grow')?.append(t); }
  const s = Math.ceil(left / 1000);
  t.textContent = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
  t.classList.toggle('hurry', s <= 10);
}
setInterval(tick, 250);
setInterval(() => {
  if (!voice.joined || !view) return;
  const lost = voice.unreachable().filter((id) => !tick.told?.has(id));
  if (lost.length) {
    (tick.told ??= new Set()).add(...lost);
    toast(`Voice can’t reach ${lost.map(plainName).join(', ')}. Their network or yours may block it. Text chat still works.`);
  }
}, 5000);

window.hushwick = { get view() { return view; }, voice };
draw(true);
