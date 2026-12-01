const AUDIO = (() => {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let pinkBuf = null;
  let crowdGain = null;
  let crowdWooGain = null;
  let crowdSource = null;
  let defenseTimer = 0;
  let muted = false;
  let cameraRef = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : CONFIG.settings.volume;
    master.connect(ctx.destination);

    // White noise buffer (1s)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nw = noiseBuf.getChannelData(0);
    for (let i = 0; i < nw.length; i++) nw[i] = Math.random() * 2 - 1;

    // Pink noise buffer (3s)
    const len = ctx.sampleRate * 3;
    pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const pk = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pk[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }

    // Continuous crowd bed
    crowdSource = ctx.createBufferSource();
    crowdSource.buffer = pinkBuf;
    crowdSource.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.09;
    crowdSource.connect(lp);
    lp.connect(crowdGain);
    crowdGain.connect(master);
    crowdSource.start();

    // Cheer layer (bandpass "woo" layer)
    const wooSrc = ctx.createBufferSource();
    wooSrc.buffer = pinkBuf;
    wooSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 1.6;
    crowdWooGain = ctx.createGain();
    crowdWooGain.gain.value = 0.0;
    wooSrc.connect(bp);
    bp.connect(crowdWooGain);
    crowdWooGain.connect(master);
    wooSrc.start();
  }

  function unlock() {
    muted = false;
    ensureContext();
    setVolume(CONFIG.settings.volume);
  }

  function setMuted(m) {
    muted = m;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : CONFIG.settings.volume, ctx.currentTime, 0.03);
  }

  function setVolume(v) {
    if (master && ctx && !muted) master.gain.setTargetAtTime(v, ctx.currentTime, 0.04);
  }

  function setCamera(cam) {
    cameraRef = cam;
  }

  function panNode(worldX) {
    if (!ctx || !master) return master;
    if (typeof worldX !== 'number' || !cameraRef || !ctx.createStereoPanner) return master;
    const pan = ctx.createStereoPanner();
    const dx = worldX - cameraRef.position.x;
    pan.pan.value = UTILS.clamp(dx / 15, -0.75, 0.75);
    pan.connect(master);
    return pan;
  }

  function dribble(x = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const dst = panNode(x);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.085);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(dst);
    osc.start(t);
    osc.stop(t + 0.095);

    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.09, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(dst);
    n.start(t);
    n.stop(t + 0.045);
  }

  function squeak(x = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const dst = panNode(x);
    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 10;
    const f0 = 2200 + Math.random() * 900;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f0 * 1.45, t + 0.075);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    n.connect(bp);
    bp.connect(g);
    g.connect(dst);
    n.start(t);
    n.stop(t + 0.085);
  }

  function swish(x = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const dst = panNode(x);
    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, t);
    hp.frequency.exponentialRampToValueAtTime(1100, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    n.connect(hp);
    hp.connect(g);
    g.connect(dst);
    n.start(t);
    n.stop(t + 0.26);
  }

  function rimClank(x = 0, strength = 1) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const dst = panNode(x);
    const freqs = [520, 1230, 2110];
    const amp = UTILS.clamp(strength, 0.25, 1.2) * 0.14;
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freqs[i] * (0.96 + Math.random() * 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16 - i * 0.025);
      osc.connect(g);
      g.connect(dst);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  function backboardHit(x = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const dst = panNode(x);
    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    n.connect(lp);
    lp.connect(g);
    g.connect(dst);
    n.start(t);
    n.stop(t + 0.13);
  }

  function whistle() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2820, t);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 36;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.setValueAtTime(0.16, t + 0.24);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.35);
    lfo.stop(t + 0.35);
  }

  function buzzer() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 220;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.setValueAtTime(0.24, t + 1.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 1.28);
  }

  const crowd = {
    swell(intensity = 0.8, duration = 1.6) {
      if (!ctx || muted || !crowdGain || !crowdWooGain) return;
      const t = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
      crowdGain.gain.linearRampToValueAtTime(0.09 + 0.28 * intensity, t + 0.18);
      crowdGain.gain.linearRampToValueAtTime(0.09, t + duration);

      crowdWooGain.gain.cancelScheduledValues(t);
      crowdWooGain.gain.setValueAtTime(crowdWooGain.gain.value, t);
      crowdWooGain.gain.linearRampToValueAtTime(0.26 * intensity, t + 0.15);
      crowdWooGain.gain.linearRampToValueAtTime(0.0, t + duration);
    },
    defenseChant() {
      if (!ctx || muted || !master) return;
      const t = ctx.currentTime;
      // Two low rhythmic "DE-FENSE!" bass pulses
      for (let i = 0; i < 2; i++) {
        const s = t + i * 0.28;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(i === 0 ? 110 : 98, s);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, s);
        g.gain.linearRampToValueAtTime(0.11, s + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, s + 0.22);
        osc.connect(g);
        g.connect(master);
        osc.start(s);
        osc.stop(s + 0.24);
      }
    },
  };

  function update(dt, homeDefending) {
    if (!ctx || muted) return;
    if (homeDefending) {
      defenseTimer += dt;
      if (defenseTimer >= 3.2) {
        defenseTimer = 0;
        crowd.defenseChant();
      }
    } else {
      defenseTimer = 1.6;
    }
  }

  return {
    unlock, setMuted, setVolume, setCamera,
    dribble, squeak, swish, rimClank, backboardHit, whistle, buzzer,
    crowd, update,
  };
})();
