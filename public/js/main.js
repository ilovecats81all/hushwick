// The screens. The server sends a full picture of the game; this file draws it.
import { ROLES, OPTIONAL_ROLES, VEG, MIN_PLAYERS, MAX_PLAYERS, maxImpostors } from './roles.js';
import { house, portrait, sign, icon } from './art.js';
import { NIGHT_PROMPTS, WIN, noteText } from './text.js';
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
  veg: VEG.includes(store.get('veg')) ? store.get('veg') : VEG[Math.floor(Math.random() * VEG.length)],
};
const invited = /^\/([a-z]{4})\/?$/i.exec(location.pathname)?.[1]?.toUpperCase() ?? '';

let view = null;       // the last state from the server
let deadline = 0;
let online = false;
let choice;            // the house I tapped, before confirming. null means nobody, undefined nothing yet.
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
    choice = undefined;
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

const SKIES = { lobby: 'evening', reveal: 'evening', night: 'night', news: 'dawn', day: 'day', vote: 'dusk', verdict: 'dusk' };

function draw(entering = false) {
  if (fingerDown && Date.now() - fingerDown < 10_000 && !entering) { owed = true; return; }
  owed = false;
  const active = document.activeElement;
  const key = active?.dataset?.k;
  const caret = active?.selectionStart;
  const sky = !view ? 'evening' : view.phase === 'end'
    ? { innocent: 'day', impostor: 'night', fool: 'dawn' }[view.winner] : SKIES[view.phase];
  document.body.dataset.sky = sky;
  document.body.dataset.phase = view?.phase ?? 'home';
  document.body.classList.toggle('timed', Boolean(deadline) && Boolean(view));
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
    bar.replaceChildren(h('span', { class: 'grow' }), howButton(), soundButton());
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

function showRules() {
  const roles = view?.possible ?? Object.keys(ROLES);
  const team = (t, title) => {
    const inTeam = roles.filter((r) => ROLES[r].team === t);
    return inTeam.length ? [h('h3', {}, title), h('ul', { class: 'roles' }, inTeam.map((r) => h('li', {},
      h('span', { class: 'sign', art: sign(r) }), h('div', {}, h('b', {}, ROLES[r].name), h('p', {}, ROLES[r].blurb)))))] : [];
  };
  openSheet('How to play',
    h('div', { class: 'row' }, button(soundOn() ? 'Turn sounds off' : 'Turn sounds on', () => { toggleSound(); draw(); showRules(); }, { class: 'btn' }),
      view && isHost() && view.phase !== 'lobby' ? button(roomMode() ? 'Turn voice and chat on' : 'Turn voice and chat off', () => {
        net.send({ t: 'settings', set: { mode: roomMode() ? 'online' : 'room' } });
        sheet.close();
      }, { class: 'btn' }) : null),
    h('p', {}, 'Everyone gets a secret role. The impostors know each other. Nobody else knows anything.'),
    h('p', {}, 'At night, everyone taps a house. In the morning you hear who died, then you talk, then you vote someone out. The most votes goes. A tie saves everyone.'),
    h('p', {}, 'The innocents win when every impostor is out. The impostors win when they make up half of the living.'),
    h('p', {}, h('b', {}, 'Watch out: '), 'one innocent may be insane. They think they have a power, but it does nothing and what they learn is made up. It could be you.'),
    view?.possible ? h('p', { class: 'dim' }, 'These roles can be in this game:') : null,
    team('innocent', 'Innocents'), team('impostor', 'Impostors'), team('neutral', 'On their own'));
}

// ---- Home ----
function home() {
  const old = lastSeat();
  const name = h('input', { id: 'name', class: 'field', maxlength: 14, autocomplete: 'nickname', placeholder: 'Your name', value: me.name, 'data-k': 'name',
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
    if (typedCode.length !== 4) { homeError = 'The lobby code has four letters.'; draw(); $('#code').focus(); return; }
    net.send({ t: 'join', code: typedCode, name: me.name, veg: me.veg });
  };
  const create = (e) => { e?.preventDefault(); if (need()) net.send({ t: 'create', name: me.name, veg: me.veg }); };
  const step = (d) => () => { me.veg = VEG[(VEG.indexOf(me.veg) + d + VEG.length) % VEG.length]; store.set('veg', me.veg); draw(); };

  const left = VEG[(VEG.indexOf(me.veg) + VEG.length - 1) % VEG.length];
  const right = VEG[(VEG.indexOf(me.veg) + 1) % VEG.length];
  return h('section', { class: 'home' },
    h('h1', { class: 'title' }, 'Hushwick'),
    h('p', { class: 'lead' }, 'Somebody in this village is lying. Somebody else is wrong and doesn’t know it.'),
    h('div', { class: 'picker', role: 'group', 'aria-label': 'Pick your villager' },
      h('button', { type: 'button', class: 'side', 'aria-label': 'Previous villager', 'data-k': 'prev', onclick: step(-1), art: house({ veg: left, lit: false, mood: 'sleep', shape: 1 }) }),
      h('div', { class: 'mine', art: house({ veg: me.veg, shape: 0 }) }),
      h('button', { type: 'button', class: 'side', 'aria-label': 'Next villager', 'data-k': 'next', onclick: step(1), art: house({ veg: right, lit: false, mood: 'sleep', shape: 2 }) })),
    h('form', { class: 'panel', onsubmit: invited || typedCode ? join : create },
      h('label', { for: 'name' }, 'Your name'), name,
      h('p', { class: 'error', role: 'alert' }, homeError),
      invited
        ? [button(`Join lobby ${typedCode || invited}`, join, { class: 'btn main', type: 'submit', 'data-k': 'join' }), h('details', {}, h('summary', {}, 'Use another code, or open your own'), h('div', { class: 'join' }, code), button('Open a new lobby', create, { class: 'btn quiet' }))]
        : [button('Open a lobby', create, { class: 'btn main' }), h('div', { class: 'join' }, code, button('Join with code', join, { class: 'btn' }))],
      old ? button(`Go back to lobby ${old.code}`, () => net.rejoin(old), { class: 'btn quiet' }) : null,
      online ? null : h('p', { class: 'dim' }, 'Waking the village up. After a quiet spell this can take a minute.')),
  );
}

// ---- Village ----
function village(seats, { onpick, selected, extra, lights = () => true, mood = () => 'awake', off = () => false }) {
  const n = seats.length;
  return h('div', { class: 'village', style: `--n:${n}`, 'data-n': n <= 4 ? 'few' : n <= 9 ? 'some' : 'many' }, seats.map((s, i) => {
    const m = view.members.find((x) => x.id === s.id);
    const dead = s.alive === false;
    const pickable = onpick && !dead && !off(s);
    const tags = [
      s.id === view.host && ['lobby', 'end'].includes(view.phase) ? 'host' : null,
      s.left ? 'left' : null,
      m && !m.online ? 'offline' : null,
      s.silenced && !dead ? 'no voice' : null,
    ].filter(Boolean);
    const showRole = s.role && (!roomMode() || dead || view.phase === 'end');
    const spoken = [s.name, s.id === view.you ? 'you' : null, dead ? 'dead' : null, showRole ? ROLES[s.role].name : null, ...tags].filter(Boolean).join(', ');
    return h(onpick ? 'button' : 'div', {
      type: onpick ? 'button' : null, 'data-k': `seat-${s.id}`, 'data-seat': s.id,
      class: ['house', dead && 'dead', s.id === view.you && 'me', selected === s.id && 'picked', pickable && 'can', m && !m.online && 'away'].filter(Boolean).join(' '),
      'aria-label': onpick ? spoken : null,
      'aria-pressed': onpick ? String(selected === s.id) : null,
      'aria-disabled': onpick && !pickable ? 'true' : null,
      onclick: onpick ? () => (pickable ? onpick(s.id) : toast(dead ? `${s.name} is dead.` : 'You can’t pick this house right now.')) : null,
    },
    h('span', { class: 'art', art: house({ veg: s.veg, shape: i, dead, lit: !dead && lights(s), mood: dead ? 'dead' : mood(s) }) }),
    showRole ? h('span', { class: 'badge', title: ROLES[s.role].name, art: sign(s.role) }) : null,
    h('span', { class: 'plate' }, s.name),
    tags.length ? h('span', { class: 'tags' }, tags.join(', ')) : null,
    extra?.(s));
  }));
}

// ---- Lobby ----
function lobby() {
  const { members, settings: s } = view;
  const host = isHost();
  const set = (patch) => net.send({ t: 'settings', set: patch });
  const missing = MIN_PLAYERS - members.length;
  const inVoice = members.filter((m) => m.voice).length;

  const segment = (label, options, value, onpick) => h('div', { class: 'setting' }, h('span', { class: 'label' }, label),
    h('div', { class: 'segment', role: 'group', 'aria-label': label }, options.map(([v, text]) => h('button', {
      type: 'button', 'data-k': `${label}-${v}`, 'aria-pressed': String(v === value), disabled: !host, onclick: () => onpick(v) }, text))));
  const toggle = (label, hint, value, onpick) => h('label', { class: 'setting switch' },
    h('span', { class: 'label' }, label, hint ? h('small', {}, hint) : null),
    h('input', { type: 'checkbox', role: 'switch', checked: value, disabled: !host, 'data-k': label, onchange: (e) => onpick(e.target.checked) }));
  const clock = (v) => (v < 60 ? `${v}s` : v % 60 ? `${Math.floor(v / 60)}:${v % 60}` : `${v / 60} min`);
  const times = (list) => list.map((v) => [v, clock(v)]);

  const tiles = village(members, {
    mood: (m) => (m.online ? 'awake' : 'sleep'), lights: (m) => m.online,
    extra: (m) => (host && m.id !== view.you ? h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${m.name}`, title: `Remove ${m.name}`, 'data-k': `x-${m.id}`, art: icon('close'), onclick: () => net.send({ t: 'kick', id: m.id }) }) : null),
  });
  for (let i = members.length; i < MIN_PLAYERS; i++) {
    tiles.append(h('div', { class: 'house vacant' }, h('span', { class: 'art', art: house({ empty: true, shape: i }) }), h('span', { class: 'plate' }, 'Empty')));
  }
  if (members.length < MIN_PLAYERS) tiles.dataset.n = 'few';

  return h('section', { class: 'lobby' },
    h('div', { class: 'invite' },
      h('div', { class: 'code', 'aria-label': `Lobby code ${view.code.split('').join(' ')}` }, view.code.split('').map((c) => h('span', {}, c))),
      h('div', { class: 'row' }, button('Share the link', share, { class: 'btn' }), button('Show QR code', showQr, { class: 'btn' }))),
    tiles,
    h('div', { class: 'row lobby-tools' },
      button('Change my villager', nextVeg, { class: 'btn quiet' }),
      host && members.length < MAX_PLAYERS ? button('Add a bot', () => net.send({ t: 'bot' }), { class: 'btn quiet' }) : null),
    h('div', { class: 'panel settings' },
      host ? null : h('p', { class: 'dim' }, `${plainName(view.host)} is the host and picks the settings.`),
      segment('Where are you playing?', [['online', 'Online'], ['room', 'Same room']], s.mode, (v) => set({ mode: v })),
      h('p', { class: 'hint' }, s.mode === 'online'
        ? `Voice and text chat are on.${inVoice ? ` ${inVoice} in voice now.` : ' Tap “Join voice” at the top to talk.'}`
        : 'For home or the pub. Voice and chat are off, and your role stays hidden until you press and hold.'),
      segment('Impostors', Array.from({ length: Math.max(maxImpostors(Math.max(4, members.length)), 1) }, (_, i) => [i + 1, String(i + 1)]), s.impostors, (v) => set({ impostors: v })),
      h('details', { open: lobby.open, ontoggle: (e) => { lobby.open = e.target.open; } }, h('summary', { 'data-k': 'more' }, 'Roles and times'),
        h('p', { class: 'hint' }, 'If there are more roles than players, the game draws from the ones that are on.'),
        h('div', { class: 'role-toggles' }, OPTIONAL_ROLES.map((r) => {
          const on = s.roles.includes(r);
          return h('button', { type: 'button', class: 'role-toggle', 'aria-pressed': String(on), disabled: !host, title: ROLES[r].blurb, 'data-k': `role-${r}`,
            onclick: () => set({ roles: on ? s.roles.filter((x) => x !== r) : [...s.roles, r] }) },
          h('span', { class: 'sign', art: sign(r) }), ROLES[r].name);
        })),
        toggle('Quiet first night', 'Nobody dies before the first talk.', s.quietFirst, (v) => set({ quietFirst: v })),
        toggle('Show the roles of the dead', null, s.showRoles, (v) => set({ showRoles: v })),
        segment('Night', times([30, 45, 60, 90]), s.night, (v) => set({ night: v })),
        segment('Discussion', times([60, 120, 180, 300]), s.day, (v) => set({ day: v })),
        segment('Vote', times([20, 30, 45, 60]), s.vote, (v) => set({ vote: v })))),
    h('div', { class: 'dock' }, host
      ? button(missing > 0 ? `${missing} more ${missing === 1 ? 'player' : 'players'} needed` : 'Start the game', () => net.send({ t: 'start' }), { class: 'btn main', disabled: missing > 0, 'data-k': 'start' })
      : h('p', { class: 'wait' }, missing > 0 ? `${missing} more ${missing === 1 ? 'player' : 'players'} needed.` : `Waiting for ${plainName(view.host)} to start.`)));
}

function nextVeg() {
  const used = new Set(view.members.map((m) => m.veg));
  const mine = view.members.find((m) => m.id === view.you).veg;
  for (let i = 1; i < VEG.length; i++) {
    const v = VEG[(VEG.indexOf(mine) + i) % VEG.length];
    if (!used.has(v)) { me.veg = v; store.set('veg', v); net.send({ t: 'look', veg: v }); return; }
  }
  toast('All the other villagers are taken.');
}

const link = () => `${location.origin}/${view.code}`;
async function share() {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Hushwick', text: `Join my Hushwick lobby. The code is ${view.code}.`, url: link() }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link()); toast('Link copied. Paste it to your friends.'); } catch { openSheet('Your lobby link', h('p', { class: 'link' }, link())); }
}
function showQr() {
  const qr = qrcode(0, 'M');
  qr.addData(link());
  qr.make();
  openSheet('Scan to join', h('div', { class: 'qr', art: qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true }) }), h('p', { class: 'link' }, link()));
}

// ---- A round ----
const heading = (title, sub) => h('div', { class: 'heading' }, h('h1', {}, title), sub ? h('p', {}, sub) : null);
const dock = (...kids) => h('div', { class: 'dock' }, ...kids);

function roleLine() {
  if (!view.me) return h('p', { class: 'whoami' }, 'You’re watching. You can play in the next game.');
  if (!view.me.alive) return h('p', { class: 'whoami' }, roomMode() ? 'You’re dead. Keep what you know to yourself.' : 'You’re dead. Only the dead can hear or read you.');
  return null;
}

function notes(night) {
  const list = (view.me?.log ?? []).filter((n) => n.night === night);
  // In the same room everyone gets this box, so having one gives nothing away.
  if (!list.length && !(roomMode() && view.me)) return null;
  if (!list.length) return secret(h('ul', { class: 'notes' }, h('li', {}, 'You learned nothing last night.')), 'Hold to read what you learned');
  return secret(h('ul', { class: 'notes' }, list.map((n) => h('li', {}, noteText(n, nameOf)))), 'Hold to read what you learned');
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
  if (!view.me) return [heading('The roles are being dealt'), roleLine(), village(view.seats, {})];
  const r = ROLES[view.me.role];
  const mates = view.seats.filter((s) => s.role && s.id !== view.you);
  return [h('section', { class: 'reveal' },
    secret(h('div', { class: `role-card ${r.team}` },
      h('span', { class: 'sign big', art: sign(view.me.role) }),
      h('p', {}, 'You are the'), h('h1', {}, r.name), h('p', { class: 'blurb' }, r.blurb),
      mates.length ? h('p', { class: 'mates' }, `Your team: ${mates.map((m) => `${m.name} (${ROLES[m.role].name})`).join(', ')}.`) : null,
      r.team === 'impostor' && !mates.length ? h('p', { class: 'mates' }, 'You’re the only impostor.') : null), 'Hold to see your role')),
  dock(view.me.ready ? waiting() : button('I know my role', () => net.send({ t: 'ready' }), { class: 'btn main' }))];
}

const waiting = (text = 'Waiting for the others') => h('p', { class: 'wait' }, `${text} (${view.have} of ${view.need} done).`);

function night() {
  const mine = view.me;
  if (!mine?.alive) return [heading(`Night ${view.night}`, 'The village decides in the dark.'), roleLine(), village(view.seats, { lights: (s) => !s.done, mood: (s) => (s.done ? 'sleep' : 'awake') }), dock(h('p', { class: 'wait' }, 'Morning comes when every light is out.'))];
  const [question, hint] = NIGHT_PROMPTS[mine.prompt];
  const hidden = roomMode();
  const noKill = ROLES[mine.role].team === 'impostor' && mine.prompt === 'hunch';
  const picked = choice !== undefined ? choice : mine.acted ? mine.pick : undefined;
  const same = mine.acted && picked === mine.pick;
  const verbs = { hunch: 'Suspect', doctor: 'Guard', police: 'Lock up', investigator: 'Search', lookout: 'Watch', trapper: 'Set a trap at', impostor: 'Kill', silencer: 'Silence' };
  const mates = (view.matePicks ?? []).map((p) => `${plainName(p.id)} picked ${nameOf(p.target)}.`);
  const mateNames = view.seats.filter((s) => s.role && s.alive && s.id !== view.you).map((s) => s.name);
  const ask = h('div', { class: 'ask' },
    hidden ? h('b', {}, `You are the ${ROLES[mine.role].name}. ${question}`) : null,
    h('span', {}, noKill ? 'Nobody dies on the first night. Tap anyone, so your role stays secret.' : hint),
    hidden && mateNames.length ? h('span', {}, `Your team: ${mateNames.join(', ')}.`) : null,
    mates.length ? h('span', {}, mates.join(' ')) : null);
  const send = (target) => { net.send({ t: 'act', target }); choice = target; };
  const who = picked ? (picked === view.you ? 'yourself' : plainName(picked)) : null;
  return [
    heading(hidden ? 'Tap a house' : question, `Night ${view.night}`),
    secret(ask, 'Hold to see what to do'),
    village(view.seats, {
      selected: picked,
      onpick: (id) => { choice = id; draw(); },
      off: (s) => !mine.targets.includes(s.id),
      lights: (s) => !s.done, mood: (s) => (s.done ? 'sleep' : 'awake'),
      extra: (s) => (!hidden && view.matePicks?.some((p) => p.target === s.id) ? h('span', { class: 'mark' }, 'team pick') : null),
    }),
    dock(
      same ? waiting(picked ? `You picked ${who}. Waiting` : 'You’re staying home. Waiting')
        : button(!picked ? 'Pick a house first' : hidden ? `Confirm ${who}` : `${verbs[mine.prompt]} ${who}`, () => send(picked), { class: 'btn main', disabled: !picked, 'data-k': 'confirm' }),
      same && !picked ? null : same ? null : button('Stay home', () => send(null), { class: 'btn quiet' })),
  ];
}

function news() {
  const { dead, silenced } = view.news;
  const seat = dead && person(dead);
  const lostVoice = silenced.map((id) => (id === view.you ? 'You' : plainName(id)));
  return [
    heading(dead ? `${dead === view.you ? 'You were' : `${seat.name} was`} killed in the night` : 'Everybody woke up',
      [seat?.role ? `${seat.name}’s role: ${ROLES[seat.role].name}.` : null, lostVoice.length ? `${lostVoice.join(' and ')} lost ${lostVoice[0] === 'You' ? 'your' : 'their'} voice for today.` : null].filter(Boolean).join(' ')),
    roleLine(), notes(view.night),
    village(view.seats, { mood: (s) => (s.silenced ? 'hush' : 'awake') }),
    view.me?.alive ? dock(view.me.ready ? waiting() : button('Continue', () => net.send({ t: 'ready' }), { class: 'btn main' })) : null];
}

function myRoleButton() {
  return view.me ? button('My role and notes', () => {
    const r = view.me.role;
    const nights = [...new Set(view.me.log.map((n) => n.night))];
    openSheet('My role and notes', secret(h('div', {},
      h('div', { class: 'roles' }, h('div', { class: 'role-row' }, h('span', { class: 'sign', art: sign(r) }), h('div', {}, h('b', {}, ROLES[r].name), h('p', {}, ROLES[r].blurb)))),
      nights.length ? nights.map((n) => [h('h3', {}, `Night ${n}`), h('ul', { class: 'notes' }, view.me.log.filter((x) => x.night === n).map((x) => h('li', {}, noteText(x, nameOf))))]) : h('p', { class: 'dim' }, 'What you learn at night is written down here.')), 'Hold to read'));
  }, { class: 'btn quiet' }) : null;
}

function day() {
  return [
    heading('Talk it over', view.me?.silenced && view.me.alive ? 'You lost your voice. Don’t say a word. You can still vote.' : 'Who is lying, and who is just wrong?'),
    roleLine(), notes(view.night),
    village(view.seats, { mood: (s) => (s.silenced ? 'hush' : 'awake') }),
    dock(view.me?.alive ? (view.me.ready ? h('p', { class: 'wait' }, `Ready to vote: ${view.have} of ${view.need} needed.`)
      : button(`Ready to vote (${view.have} of ${view.need})`, () => net.send({ t: 'ready' }), { class: 'btn main', 'data-k': 'ready' })) : null, myRoleButton())];
}

function vote() {
  const mine = view.me;
  if (!mine?.alive) return [heading('The village votes'), roleLine(), village(view.seats, {}), dock(h('p', { class: 'wait' }, `${view.have} of ${view.need} have voted.`))];
  const picked = choice !== undefined ? choice : mine.voted ? mine.vote : undefined;
  const same = mine.voted && picked === mine.vote;
  const send = (target) => { net.send({ t: 'vote', target }); choice = target; };
  return [
    heading('Who has to go?', 'Votes are shown when everyone is done.'),
    village(view.seats, { selected: picked, onpick: (id) => { choice = id; draw(); }, off: (s) => s.id === view.you,
      mood: (s) => (s.silenced ? 'hush' : 'awake'), extra: (s) => (s.done && s.alive ? h('span', { class: 'mark' }, 'voted') : null) }),
    dock(
      same ? waiting(picked ? `You voted for ${plainName(picked)}. Waiting` : 'You voted for nobody. Waiting')
        : button(picked ? `Vote for ${plainName(picked)}` : 'Pick a house first', () => send(picked), { class: 'btn main danger', disabled: !picked, 'data-k': 'confirm' }),
      same && picked === null ? null : button('Vote for nobody', () => send(null), { class: 'btn quiet' })),
  ];
}

function ballots(s) {
  const voters = Object.entries(view.verdict?.votes ?? {}).filter(([, t]) => t === s.id).map(([v]) => person(v));
  return voters.length ? h('span', { class: 'ballots', 'aria-label': `Votes from ${voters.map((v) => v.name).join(', ')}` }, voters.map((v) => h('span', { title: v.name, art: portrait(v.veg) }))) : null;
}

function verdict() {
  const { out, votes } = view.verdict;
  const seat = out && person(out);
  const nobody = Object.entries(votes).filter(([, t]) => t === null).length;
  return [
    heading(out ? `${out === view.you ? 'You were' : `${seat.name} was`} voted out` : 'Nobody was voted out',
      [seat?.role ? `${seat.name}’s role: ${ROLES[seat.role].name}.` : null, !out ? 'The vote was tied, or most wanted nobody to go.' : null, nobody ? `${nobody} voted for nobody.` : null].filter(Boolean).join(' ')),
    roleLine(),
    village(view.seats, { extra: ballots }),
    view.me?.alive ? dock(view.me.ready ? waiting() : button('Continue', () => net.send({ t: 'ready' }), { class: 'btn main' })) : null];
}

function ending() {
  const [title, sub] = WIN[view.winner];
  const won = view.winners.includes(view.you);
  return [
    heading(title, [view.me ? (won ? 'You won.' : 'You lost.') : null, sub].filter(Boolean).join(' ')),
    h('ul', { class: 'panel results' }, view.seats.map((s) => h('li', { class: view.winners.includes(s.id) ? 'won' : '' },
      h('span', { class: 'mini', art: portrait(s.veg, s.role === 'insane' ? 'wild' : ROLES[s.role].team === 'impostor' ? 'sly' : s.alive ? 'awake' : 'dead') }),
      h('span', { class: 'who' }, h('b', {}, s.name), h('small', {}, s.believed ? `Insane, believed they were ${ROLES[s.believed].name}` : ROLES[s.role].name)),
      h('span', { class: 'fate' }, s.left ? 'Left' : s.alive ? 'Alive' : 'Dead'),
      h('span', { class: 'sign', art: sign(s.role) })))),
    dock(isHost() ? button('Back to the lobby', () => net.send({ t: 'lobby' }), { class: 'btn main' }) : h('p', { class: 'wait' }, `Waiting for ${plainName(view.host)} to go back to the lobby.`))];
}

// ---- Chat ----
const chatList = h('ol', { class: 'lines' });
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
    chatList.replaceChildren(...lines.map((l) => h('li', { class: l.channel }, h('span', { class: 'mini', art: portrait(l.veg, l.channel === 'ghost' ? 'dead' : 'awake') }), h('div', {}, h('b', {}, l.name), h('p', {}, l.text)))));
  }
  const alive = view.me?.alive;
  const playing = !['lobby', 'end'].includes(view.phase);
  chatNote.textContent = !playing ? (lines.length ? '' : 'Say hello while you wait.')
    : !view.canChat ? (alive && view.me.silenced ? 'You lost your voice today.' : 'The village is asleep. Chat opens in the morning.')
      : !alive ? 'Only the dead can read you.'
        : view.phase === 'night' ? 'Only your team can read this.' : '';
  chatInput.disabled = !view.canChat;
  chatForm.classList.toggle('off', !view.canChat);
}

// ---- The clock: the sun or moon crosses the sky as time runs out ----
function tick() {
  const left = deadline && view ? Math.max(0, deadline - Date.now()) : 0;
  const done = view?.total ? 1 - left / view.total : 0.5;
  document.body.style.setProperty('--t', deadline && view?.phase !== 'lobby' && view?.phase !== 'end' ? Math.min(1, Math.max(0, done)).toFixed(3) : '.78');
  let t = $('#clock');
  const wanted = Boolean(deadline) && view && !['lobby', 'end'].includes(view.phase);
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
