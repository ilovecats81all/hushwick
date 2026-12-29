// Short chimes when the time of day changes, made in the browser. No sound files.
const TUNES = {
  night: [[392, 0], [311, 0.18], [233, 0.36]],
  news: [[392, 0], [494, 0.13], [587, 0.26], [784, 0.39]],
  vote: [[440, 0], [440, 0.16], [587, 0.32]],
  verdict: [[330, 0], [247, 0.22]],
  end: [[392, 0], [523, 0.14], [659, 0.28], [784, 0.42], [1047, 0.56]],
};
let ctx = null;
let on = true;
try { on = localStorage.getItem('hushwick-sound') !== 'off'; } catch { /* private window */ }

export const soundOn = () => on;
export function toggleSound() {
  on = !on;
  try { localStorage.setItem('hushwick-sound', on ? 'on' : 'off'); } catch { /* private window */ }
  if (on) play('vote');
}
// Browsers only allow sound after a tap.
window.addEventListener('pointerdown', () => {
  try { ctx ??= new (window.AudioContext ?? window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch { /* no audio */ }
});
export function play(name) {
  if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(name === 'vote' ? [60, 60, 60] : 60);
  if (!on || !ctx || ctx.state !== 'running' || !TUNES[name]) return;
  for (const [freq, at] of TUNES[name]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime + at;
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  }
}
