// Voice chat. Browsers talk to each other directly; the server only introduces them and
// says who may hear whom. That rule is applied twice: we don't send, and we don't play.
export function createVoice({ signal, changed }) {
  const peers = new Map(); // id -> { pc, audio, sender, stuck, queue }
  let ice = [];
  let me = null;
  let mic = null;
  let joined = false;
  let muted = false;
  let state = null;
  let meter = null;
  const talking = new Set();

  const track = () => mic?.getAudioTracks()[0] ?? null;

  function gate() {
    if (!state) return;
    const speak = new Set(state.speak);
    const hear = new Set(state.hear);
    for (const [id, p] of peers) {
      const want = joined && !muted && speak.has(id) ? track() : null;
      if (p.sender && p.sender.track !== want) p.sender.replaceTrack(want).catch(() => {});
      p.audio.muted = !hear.has(id);
    }
  }

  function drop(id) {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id);
    talking.delete(id);
    p.pc.close();
    p.audio.srcObject = null;
    p.audio.remove();
  }

  function link(id) {
    drop(id);
    const pc = new RTCPeerConnection({ iceServers: ice });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.playsInline = true;
    audio.muted = true;
    document.body.append(audio);
    const p = { pc, audio, sender: null, queue: [], since: Date.now() };
    peers.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) signal(id, { ice: e.candidate }); };
    pc.ontrack = (e) => {
      audio.srcObject = new MediaStream([e.track]);
      audio.play().catch(() => {});
      gate();
    };
    pc.onconnectionstatechange = () => {
      if (peers.get(id) !== p) return;
      changed();
      if (pc.connectionState === 'failed') {
        // The one with the smaller id calls, so both sides don't call at once.
        if (me < id) setTimeout(() => { if (peers.get(id) === p) call(id); }, 2000);
      }
    };
    return p;
  }

  async function call(id) {
    const p = link(id);
    p.sender = p.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    gate();
    await p.pc.setLocalDescription(await p.pc.createOffer());
    signal(id, { sdp: p.pc.localDescription });
  }

  async function onSignal(from, data) {
    if (!joined || !data) return;
    try {
      let p = peers.get(from);
      if (data.sdp?.type === 'offer') {
        p = link(from);
        await p.pc.setRemoteDescription(data.sdp);
        const [t] = p.pc.getTransceivers();
        t.direction = 'sendrecv';
        p.sender = t.sender;
        gate();
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        signal(from, { sdp: p.pc.localDescription });
      } else if (data.sdp?.type === 'answer') {
        if (p?.pc.signalingState !== 'have-local-offer') return;
        await p.pc.setRemoteDescription(data.sdp);
      } else if (data.ice && p) {
        if (!p.pc.remoteDescription) { p.queue.push(data.ice); return; }
        await p.pc.addIceCandidate(data.ice);
      }
      if (p?.pc.remoteDescription) while (p.queue.length) await p.pc.addIceCandidate(p.queue.shift());
    } catch (e) { console.warn('voice', e); }
  }

  /** Follow the server: who is in voice, and who may hear whom. */
  function update(view) {
    state = view;
    me = view.you;
    if (!joined) return;
    if (view.settings.mode !== 'online') { stop(); return; }
    const mine = view.members.find((m) => m.id === me);
    if (!mine?.voice) return;
    const others = new Set(view.members.filter((m) => m.voice && m.id !== me).map((m) => m.id));
    for (const id of [...peers.keys()]) if (!others.has(id)) drop(id);
    for (const id of others) if (!peers.has(id) && me < id) call(id);
    gate();
  }

  async function start() {
    if (joined) return null;
    let problem = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      problem = 'Your browser blocked the microphone, so you can only listen. Allow it in the address bar, then leave and join voice again.';
    }
    joined = true;
    muted = !mic;
    meter = setInterval(() => {
      const was = [...talking].join();
      for (const [id, p] of peers) {
        // The browser keeps the last level after sound stops, so only count new packets.
        const src = p.pc.getReceivers()[0]?.getSynchronizationSources?.()[0];
        if (src && src.timestamp !== p.stamp && src.audioLevel > 0.015) p.spoke = Date.now();
        p.stamp = src?.timestamp;
        if (!p.audio.muted && Date.now() - (p.spoke ?? 0) < 350) talking.add(id);
        else talking.delete(id);
      }
      if (was !== [...talking].join()) changed('talk');
    }, 60);
    return problem;
  }

  function stop() {
    joined = false;
    clearInterval(meter);
    for (const id of [...peers.keys()]) drop(id);
    mic?.getTracks().forEach((t) => t.stop());
    mic = null;
    talking.clear();
  }

  return {
    start, stop, update, onSignal, talking,
    setIce: (list) => { ice = list; },
    // After a dropped connection the server has forgotten that we were in voice.
    reset: () => { for (const id of [...peers.keys()]) drop(id); },
    get joined() { return joined; },
    get muted() { return muted; },
    get hasMic() { return Boolean(mic); },
    setMuted(v) { muted = v || !mic; gate(); },
    /** People in voice whom we could not reach after 15 seconds. */
    unreachable: () => [...peers].filter(([, p]) => p.pc.connectionState !== 'connected' && Date.now() - p.since > 15_000).map(([id]) => id),
    peers,
  };
}
