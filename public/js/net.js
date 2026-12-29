// The connection to the server. It reconnects by itself and takes the same seat again.
const KEY = 'hushwick-seat';
const read = (store) => { try { return JSON.parse(store.getItem(KEY)); } catch { return null; } };
const write = (store, v) => { try { v ? store.setItem(KEY, JSON.stringify(v)) : store.removeItem(KEY); } catch { /* private window */ } };

// This tab's seat, which survives a reload, and the last seat of this browser, for a closed tab.
export const tabSeat = () => read(sessionStorage);
export const lastSeat = () => {
  const s = read(localStorage);
  return s && Date.now() - s.at < 60 * 60 * 1000 ? s : null;
};

export function connect(on) {
  let ws = null;
  let seat = tabSeat();
  let tries = 0;
  let retry = null;
  let heard = 0;
  const waiting = [];

  const remember = (s) => { seat = s; write(sessionStorage, s); if (s) write(localStorage, { ...s, at: Date.now() }); };
  const forget = () => { seat = null; write(sessionStorage, null); write(localStorage, null); };

  function open() {
    clearTimeout(retry);
    if (ws && ws.readyState < 2) return;
    const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = mine;
    mine.onopen = () => {
      tries = 0;
      heard = Date.now();
      if (seat) mine.send(JSON.stringify({ t: 'resume', code: seat.code, token: seat.token }));
      while (waiting.length) mine.send(waiting.shift());
      on({ t: 'online' });
    };
    mine.onmessage = (e) => {
      heard = Date.now();
      const m = JSON.parse(e.data);
      if (m.t === 'joined') remember({ code: m.code, token: m.token });
      if (m.t === 'gone' || m.t === 'kicked') forget();
      if (m.t === 'replaced') { seat = null; write(sessionStorage, null); }
      on(m);
    };
    mine.onclose = () => {
      if (ws !== mine) return;
      on({ t: 'offline' });
      tries += 1;
      retry = setTimeout(open, Math.min(8000, 400 * 2 ** tries));
    };
  }

  setInterval(() => {
    if (ws?.readyState !== 1) return;
    // A phone that slept can hold a dead connection. Replace it when the server goes quiet.
    if (Date.now() - heard > 35_000) {
      const old = ws;
      ws = null;
      old.onclose = null;
      old.close();
      on({ t: 'offline' });
      open();
    } else ws.send('{"t":"ping"}');
  }, 10_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws?.readyState !== 1) open(); });
  window.addEventListener('online', open);
  open();

  return {
    send(m) {
      const text = JSON.stringify(m);
      if (ws?.readyState === 1) ws.send(text);
      else if (m.t === 'create' || m.t === 'join') { waiting.length = 0; waiting.push(text); open(); }
    },
    rejoin(s) { remember({ code: s.code, token: s.token }); this.sendNow({ t: 'resume', code: s.code, token: s.token }); },
    sendNow(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else open(); },
    leave() { this.send({ t: 'leave' }); forget(); },
  };
}
