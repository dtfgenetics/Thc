(() => {
  'use strict';

  const PREF_KEY = 'burnBudsUxV3';
  const REDUCED_MOTION = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const FORMATION_META = {
    'mother-row': { name: 'Mother Row', size: 5, sprite: './assets/grow-tent/formation-mother-row.webp' },
    'trellis-row': { name: 'Trellis Row', size: 4, sprite: './assets/grow-tent/formation-trellis-row.webp' },
    'tall-pheno': { name: 'Tall Pheno', size: 3, sprite: './assets/grow-tent/formation-tall-pheno.webp' },
    'bushy-pheno': { name: 'Bushy Pheno', size: 3, sprite: './assets/grow-tent/formation-bushy-pheno.webp' },
    'solo-pots': { name: 'Solo Pots', size: 2, sprite: './assets/grow-tent/formation-solo-pots.webp' },
  };

  const ICONS = {
    soundOn: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.22"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    flame: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M12 2.5c1.8 3.2 4.8 5.2 4.8 9.2A4.8 4.8 0 0 1 12 16.5a4.8 4.8 0 0 1-4.8-4.8c0-2.1 1.1-3.7 2.2-5.1.1 1.4.8 2.3 1.7 2.6-.1-2.5.1-4.6.9-6.7Z" fill="currentColor" opacity="0.92"/><path d="M12 10.6c1 1.2 2.1 2.2 2.1 3.7a2.1 2.1 0 0 1-4.2 0c0-1.5 1.1-2.5 2.1-3.7Z" fill="#fff0b8"/></svg>',
    smoke: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 17a3 3 0 0 1 0-6 4 4 0 0 1 7.6-1.3A3.5 3.5 0 0 1 18 13a2.5 2.5 0 0 1-1 4.8H5Z" fill="currentColor" fill-opacity="0.18"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.42 1.09H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2" fill="currentColor" fill-opacity="0.2"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" fill="currentColor" fill-opacity="0.2"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/></svg>',
    replay: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
    home: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/></svg>',
  };

  function readPrefs() {
    try {
      const parsed = JSON.parse(globalThis.localStorage?.getItem(PREF_KEY) || '{}');
      return { sound: parsed.sound !== false, haptics: parsed.haptics !== false };
    } catch {
      return { sound: true, haptics: true };
    }
  }

  function writePrefs(next) {
    try { globalThis.localStorage?.setItem(PREF_KEY, JSON.stringify(next)); } catch {}
  }

  /* ------------------------------------------------------------------
   * Procedural Web Audio API Engine (zero external audio files)
   * ------------------------------------------------------------------ */
  const audio = (() => {
    let ctx = null;
    let noiseBuffer = null;

    function isEnabled() {
      return readPrefs().sound;
    }

    function ensureContext() {
      if (!isEnabled()) return null;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        if (!ctx) ctx = new Ctx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (!noiseBuffer && ctx) {
          const len = Math.floor(ctx.sampleRate * 2.0);
          noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = noiseBuffer.getChannelData(0);
          for (let i = 0; i < len; i += 1) {
            data[i] = Math.random() * 2 - 1;
          }
        }
        return ctx;
      } catch {
        return null;
      }
    }

    function burstNoise({ duration = 0.2, delay = 0, filterType = 'bandpass', freqStart = 1200, freqEnd = 400, q = 1.2, gainPeak = 0.08 }) {
      const ac = ensureContext();
      if (!ac || ac.state !== 'running' || !noiseBuffer) return;
      const now = ac.currentTime + delay;
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ac.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      filter.Q.setValueAtTime(q, now);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), now + Math.min(0.03, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      src.start(now, Math.random() * 0.5, duration + 0.05);
    }

    function synthTone({ type = 'triangle', freqStart = 220, freqEnd = 110, duration = 0.16, delay = 0, gainPeak = 0.05 }) {
      const ac = ensureContext();
      if (!ac || ac.state !== 'running') return;
      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(25, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), now + Math.min(0.02, duration * 0.18));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    function playCrackleCluster(baseDelay = 0.04, count = 6, spread = 0.28, gainPeak = 0.06) {
      for (let i = 0; i < count; i += 1) {
        const d = baseDelay + Math.random() * spread;
        burstNoise({
          duration: 0.025 + Math.random() * 0.045,
          delay: d,
          filterType: 'highpass',
          freqStart: 1800 + Math.random() * 2400,
          freqEnd: 900 + Math.random() * 800,
          q: 2.2,
          gainPeak: gainPeak * (0.55 + Math.random() * 0.65),
        });
      }
    }

    function play(name) {
      if (!isEnabled()) return false;
      const ac = ensureContext();
      if (!ac) return false;
      switch (name) {
        case 'lighter':
          // Crisp metallic flint flick + tiny spark flame catch
          synthTone({ type: 'triangle', freqStart: 2400, freqEnd: 920, duration: 0.045, gainPeak: 0.04 });
          burstNoise({ duration: 0.055, filterType: 'highpass', freqStart: 3600, freqEnd: 1600, q: 3.0, gainPeak: 0.06 });
          burstNoise({ duration: 0.12, delay: 0.03, filterType: 'bandpass', freqStart: 700, freqEnd: 320, q: 1.0, gainPeak: 0.04 });
          break;
        case 'hit':
          // Punchy ignition pop + crackling bud sizzle
          synthTone({ type: 'sawtooth', freqStart: 175, freqEnd: 52, duration: 0.22, gainPeak: 0.08 });
          synthTone({ type: 'triangle', freqStart: 360, freqEnd: 95, duration: 0.12, gainPeak: 0.055 });
          burstNoise({ duration: 0.34, delay: 0.02, filterType: 'bandpass', freqStart: 2200, freqEnd: 650, q: 0.9, gainPeak: 0.09 });
          playCrackleCluster(0.05, 8, 0.34, 0.065);
          break;
        case 'miss':
          // Soft airy smoke puff / whoosh
          burstNoise({ duration: 0.28, filterType: 'lowpass', freqStart: 950, freqEnd: 240, q: 0.8, gainPeak: 0.065 });
          synthTone({ type: 'sine', freqStart: 210, freqEnd: 130, duration: 0.16, gainPeak: 0.022 });
          break;
        case 'sunk':
        case 'lost':
          // Rising ember roar + deep booming pop + extended sizzle crackle
          synthTone({ type: 'sawtooth', freqStart: 110, freqEnd: 46, duration: 0.55, gainPeak: 0.09 });
          synthTone({ type: 'triangle', freqStart: 240, freqEnd: 78, duration: 0.42, delay: 0.05, gainPeak: 0.06 });
          burstNoise({ duration: 0.72, delay: 0.02, filterType: 'bandpass', freqStart: 420, freqEnd: 1450, q: 0.65, gainPeak: 0.12 });
          burstNoise({ duration: 0.58, delay: 0.35, filterType: 'lowpass', freqStart: 1200, freqEnd: 220, q: 0.9, gainPeak: 0.08 });
          playCrackleCluster(0.06, 16, 0.75, 0.075);
          break;
        case 'win':
          // Warm triumphant emerald-gold major-9th chord swell + crisp exhale whoosh
          [
            { f: 261.63, d: 0.00, g: 0.045 },
            { f: 329.63, d: 0.08, g: 0.045 },
            { f: 392.00, d: 0.16, g: 0.050 },
            { f: 493.88, d: 0.24, g: 0.045 },
            { f: 587.33, d: 0.34, g: 0.052 },
          ].forEach((n) => {
            synthTone({ type: 'triangle', freqStart: n.f, freqEnd: n.f * 1.004, duration: 0.95, delay: n.d, gainPeak: n.g });
            synthTone({ type: 'sine', freqStart: n.f * 2, freqEnd: n.f * 2, duration: 0.65, delay: n.d + 0.04, gainPeak: n.g * 0.25 });
          });
          burstNoise({ duration: 0.75, delay: 0.18, filterType: 'bandpass', freqStart: 1800, freqEnd: 420, q: 0.9, gainPeak: 0.05 });
          playCrackleCluster(0.12, 6, 0.5, 0.03);
          break;
        case 'loss':
          // Smoky descending alarm/sizzle + ember fade-out
          [
            { f: 293.66, d: 0.00, g: 0.055 },
            { f: 261.63, d: 0.18, g: 0.05 },
            { f: 220.00, d: 0.38, g: 0.048 },
            { f: 146.83, d: 0.58, g: 0.06 },
          ].forEach((n) => {
            synthTone({ type: 'sawtooth', freqStart: n.f, freqEnd: n.f * 0.88, duration: 0.48, delay: n.d, gainPeak: n.g * 0.55 });
            synthTone({ type: 'sine', freqStart: n.f, freqEnd: n.f * 0.82, duration: 0.54, delay: n.d, gainPeak: n.g * 0.7 });
          });
          burstNoise({ duration: 1.15, delay: 0.06, filterType: 'lowpass', freqStart: 1100, freqEnd: 160, q: 0.8, gainPeak: 0.085 });
          playCrackleCluster(0.14, 14, 1.0, 0.05);
          break;
        case 'turn':
          synthTone({ type: 'sine', freqStart: 493.88, freqEnd: 587.33, duration: 0.14, gainPeak: 0.032 });
          synthTone({ type: 'triangle', freqStart: 659.25, freqEnd: 659.25, duration: 0.16, delay: 0.08, gainPeak: 0.025 });
          break;
        case 'place':
          synthTone({ type: 'triangle', freqStart: 280, freqEnd: 380, duration: 0.08, gainPeak: 0.032 });
          break;
        case 'rotate':
          synthTone({ type: 'sine', freqStart: 480, freqEnd: 620, duration: 0.07, gainPeak: 0.025 });
          break;
        case 'lock':
          synthTone({ type: 'triangle', freqStart: 320, freqEnd: 320, duration: 0.09, gainPeak: 0.035 });
          synthTone({ type: 'triangle', freqStart: 480, freqEnd: 480, duration: 0.14, delay: 0.07, gainPeak: 0.04 });
          break;
        default:
          return false;
      }
      return true;
    }

    function setMuted(muted) {
      const next = { ...readPrefs(), sound: !muted };
      writePrefs(next);
      syncSettingsCheckbox(next.sound);
      updateMuteButtons();
      if (!muted) {
        ensureContext();
        play('turn');
      }
    }

    function toggle() {
      setMuted(isEnabled());
      return isEnabled();
    }

    return { ensureContext, play, isEnabled, setMuted, toggle };
  })();

  window.BurnBudsAudio = audio;

  function syncSettingsCheckbox(soundOn) {
    const input = document.querySelector('#ptpUxDialog [data-ptp-pref="sound"]');
    if (input) input.checked = Boolean(soundOn);
  }

  /* ------------------------------------------------------------------
   * Particle Canvas FX Engine (smoke clouds, embers, flares, sparks)
   * ------------------------------------------------------------------ */
  let fxCanvas = null;
  let fxCtx = null;
  let particles = [];
  let rafId = null;
  let ambientMode = ''; // '', 'win', 'loss'
  let lastFrame = 0;

  function ensureCanvas() {
    if (fxCanvas && fxCanvas.isConnected) return fxCanvas;
    fxCanvas = document.createElement('canvas');
    fxCanvas.id = 'bbFxCanvas';
    fxCanvas.className = 'bb-fx-canvas';
    fxCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fxCanvas);
    fxCtx = fxCanvas.getContext('2d');
    resizeCanvas();
    return fxCanvas;
  }

  function resizeCanvas() {
    if (!fxCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    fxCanvas.width = Math.max(1, Math.floor(w * dpr));
    fxCanvas.height = Math.max(1, Math.floor(h * dpr));
    fxCanvas.style.width = `${w}px`;
    fxCanvas.style.height = `${h}px`;
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnParticle(p) {
    if (particles.length > 260) particles.shift();
    particles.push({
      x: p.x,
      y: p.y,
      vx: p.vx || 0,
      vy: p.vy || 0,
      size: p.size || 6,
      grow: p.grow || 0,
      life: 0,
      maxLife: p.maxLife || 1,
      alpha: p.alpha ?? 1,
      color: p.color || '#ff9a3d',
      kind: p.kind || 'ember', // 'ember', 'smoke', 'ring', 'spark'
      drag: p.drag ?? 0.985,
      sway: p.sway || 0,
      phase: Math.random() * Math.PI * 2,
    });
    startLoop();
  }

  function burstHitAt(x, y, intensity = 1) {
    if (REDUCED_MOTION()) return;
    ensureCanvas();
    const embers = Math.round(22 * intensity);
    for (let i = 0; i < embers; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (55 + Math.random() * 145) * (0.7 + intensity * 0.35);
      spawnParticle({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2.5 + Math.random() * 4.5,
        grow: -1.5,
        maxLife: 0.48 + Math.random() * 0.45,
        alpha: 0.95,
        color: Math.random() > 0.35 ? '#ff9d3b' : '#ffe17d',
        kind: 'ember',
        drag: 0.94,
      });
    }
    const puffs = Math.round(10 * intensity);
    for (let i = 0; i < puffs; i += 1) {
      spawnParticle({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 28,
        vy: -24 - Math.random() * 46,
        size: 12 + Math.random() * 16,
        grow: 32 + Math.random() * 26,
        maxLife: 0.9 + Math.random() * 0.7,
        alpha: 0.42,
        color: Math.random() > 0.4 ? '#8a918b' : '#c9c4ba',
        kind: 'smoke',
        sway: 14,
      });
    }
    spawnParticle({
      x, y,
      size: 10,
      grow: 130 * intensity,
      maxLife: 0.42,
      alpha: 0.85,
      color: '#ffba52',
      kind: 'ring',
    });
  }

  function burstMissAt(x, y) {
    if (REDUCED_MOTION()) return;
    ensureCanvas();
    spawnParticle({
      x, y,
      size: 8,
      grow: 78,
      maxLife: 0.55,
      alpha: 0.65,
      color: '#d4ddd6',
      kind: 'ring',
    });
    for (let i = 0; i < 8; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      spawnParticle({
        x: x + Math.cos(ang) * 4,
        y: y + Math.sin(ang) * 4,
        vx: Math.cos(ang) * (12 + Math.random() * 22),
        vy: -14 - Math.random() * 28,
        size: 9 + Math.random() * 10,
        grow: 20,
        maxLife: 0.75 + Math.random() * 0.45,
        alpha: 0.34,
        color: '#bcc7bf',
        kind: 'smoke',
        sway: 8,
      });
    }
  }

  function shakeGrid() {
    if (REDUCED_MOTION()) return;
    const boards = document.querySelector('.boards');
    if (!boards) return;
    boards.classList.remove('bb-grid-shake');
    void boards.offsetWidth;
    boards.classList.add('bb-grid-shake');
    setTimeout(() => boards.classList.remove('bb-grid-shake'), 380);
  }

  function cellCenter(cardSelector, row, col) {
    const cards = [...document.querySelectorAll('.board-card')];
    const card = cards.find((c) => c.querySelector('.board-title h3')?.textContent?.trim() === cardSelector);
    if (!card) return null;
    const cell = card.querySelector(`[data-fire="${row},${col}"], [data-place="${row},${col}"]`)
      || [...card.querySelectorAll('.cell')][Number(row) * 15 + Number(col)];
    if (!cell) return null;
    const rect = cell.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, cell };
  }

  function triggerHitFx(row, col, { enemy = true, sound = true } = {}) {
    if (sound) audio.play('hit');
    shakeGrid();
    const target = cellCenter(enemy ? 'Fire on Opponent' : 'Your Stash', row, col);
    if (target) {
      burstHitAt(target.x, target.y, 1.05);
      target.cell.classList.remove('bb-hit-flash');
      void target.cell.offsetWidth;
      target.cell.classList.add('bb-hit-flash');
      setTimeout(() => target.cell.classList.remove('bb-hit-flash'), 800);
    } else {
      burstHitAt(window.innerWidth * 0.5, window.innerHeight * 0.45, 0.9);
    }
  }

  function triggerMissFx(row, col, { enemy = true, sound = true } = {}) {
    if (sound) audio.play('miss');
    const target = cellCenter(enemy ? 'Fire on Opponent' : 'Your Stash', row, col);
    if (target) burstMissAt(target.x, target.y);
  }

  function triggerSunkFx(formationId, { enemy = true, sound = true } = {}) {
    if (sound) audio.play('sunk');
    shakeGrid();
    const meta = FORMATION_META[formationId];
    const label = meta?.name || 'Bud formation';
    const toastEl = document.querySelector('#toast');
    if (toastEl) {
      toastEl.textContent = enemy ? `Burned ${label}!` : `Your ${label} went up in smoke!`;
      toastEl.dataset.bbToast = enemy ? 'victory' : 'defeat';
      toastEl.classList.add('show');
      setTimeout(() => toastEl.classList.remove('show'), 3200);
    }
    const cardTitle = enemy ? 'Fire on Opponent' : 'Your Stash';
    const cards = [...document.querySelectorAll('.board-card')];
    const card = cards.find((c) => c.querySelector('.board-title h3')?.textContent?.trim() === cardTitle);
    const lostTokens = card ? [...card.querySelectorAll(`.plant-token.formation-${formationId}`)] : [];
    if (lostTokens.length) {
      lostTokens.forEach((tok, idx) => {
        setTimeout(() => {
          const r = tok.getBoundingClientRect();
          burstHitAt(r.left + r.width / 2, r.top + r.height / 2, 1.2);
        }, idx * 80);
      });
    } else {
      burstHitAt(window.innerWidth * 0.5, window.innerHeight * 0.42, 1.5);
    }
  }

  function emitAmbientParticles(dt) {
    if (!ambientMode || REDUCED_MOTION()) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (ambientMode === 'win') {
      if (Math.random() < dt * 16) {
        spawnParticle({
          x: Math.random() * w,
          y: h + 12,
          vx: (Math.random() - 0.5) * 28,
          vy: -42 - Math.random() * 88,
          size: 2.2 + Math.random() * 4.0,
          grow: -0.4,
          maxLife: 2.2 + Math.random() * 2.0,
          alpha: 0.9,
          color: Math.random() > 0.45 ? '#9ef26b' : '#ffd86b',
          kind: 'ember',
          drag: 0.996,
          sway: 24,
        });
      }
      if (Math.random() < dt * 3.5) {
        spawnParticle({
          x: Math.random() * w,
          y: h * (0.55 + Math.random() * 0.48),
          vx: (Math.random() - 0.5) * 20,
          vy: -18 - Math.random() * 26,
          size: 46 + Math.random() * 68,
          grow: 24,
          maxLife: 3.4 + Math.random() * 2.0,
          alpha: 0.14,
          color: Math.random() > 0.5 ? '#5cb860' : '#d6b65c',
          kind: 'smoke',
          sway: 16,
        });
      }
    } else if (ambientMode === 'loss') {
      if (Math.random() < dt * 18) {
        spawnParticle({
          x: Math.random() * w,
          y: h + 10,
          vx: (Math.random() - 0.5) * 34,
          vy: -36 - Math.random() * 92,
          size: 2.0 + Math.random() * 3.8,
          grow: -0.35,
          maxLife: 2.0 + Math.random() * 2.2,
          alpha: 0.92,
          color: Math.random() > 0.3 ? '#ff6f2c' : '#ffbf54',
          kind: 'ember',
          drag: 0.995,
          sway: 30,
        });
      }
      if (Math.random() < dt * 6.5) {
        spawnParticle({
          x: Math.random() * w,
          y: h * (0.5 + Math.random() * 0.55),
          vx: (Math.random() - 0.5) * 26,
          vy: -22 - Math.random() * 36,
          size: 58 + Math.random() * 88,
          grow: 32,
          maxLife: 3.2 + Math.random() * 2.4,
          alpha: 0.28,
          color: Math.random() > 0.4 ? '#3a3f3c' : '#656966',
          kind: 'smoke',
          sway: 20,
        });
      }
    }
  }

  function step(ts) {
    if (!fxCtx || !fxCanvas) { rafId = null; return; }
    const dt = Math.min(0.05, lastFrame ? (ts - lastFrame) / 1000 : 0.016);
    lastFrame = ts;
    const w = window.innerWidth;
    const h = window.innerHeight;
    fxCtx.clearRect(0, 0, w, h);
    emitAmbientParticles(dt);

    const alive = [];
    for (const p of particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      const t = p.life / p.maxLife;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx * dt + Math.sin(p.life * 2.6 + p.phase) * p.sway * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.5, p.size + p.grow * dt);
      const fade = p.kind === 'smoke'
        ? Math.sin(Math.min(1, t) * Math.PI)
        : (1 - t);
      const a = Math.max(0, Math.min(1, p.alpha * fade));
      fxCtx.save();
      fxCtx.globalAlpha = a;
      if (p.kind === 'smoke') {
        const g = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        fxCtx.fillStyle = g;
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        fxCtx.fill();
      } else if (p.kind === 'ring') {
        fxCtx.strokeStyle = p.color;
        fxCtx.lineWidth = Math.max(1, 3.5 * (1 - t));
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        fxCtx.stroke();
      } else {
        fxCtx.fillStyle = p.color;
        fxCtx.shadowColor = p.color;
        fxCtx.shadowBlur = 10;
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        fxCtx.fill();
      }
      fxCtx.restore();
      alive.push(p);
    }
    particles = alive;
    if (particles.length > 0 || ambientMode) {
      rafId = requestAnimationFrame(step);
    } else {
      rafId = null;
      lastFrame = 0;
    }
  }

  function startLoop() {
    if (rafId !== null || REDUCED_MOTION()) return;
    ensureCanvas();
    rafId = requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------
   * End-of-Match Win / Loss Full Grow-Tent Overlays
   * ------------------------------------------------------------------ */
  let resultOverlay = null;
  let lastShownFinishedKey = '';

  function ensureResultOverlay() {
    if (resultOverlay && resultOverlay.isConnected) return resultOverlay;
    resultOverlay = document.createElement('div');
    resultOverlay.id = 'bbResultOverlay';
    resultOverlay.className = 'bb-result-overlay';
    resultOverlay.setAttribute('role', 'dialog');
    resultOverlay.setAttribute('aria-modal', 'true');
    resultOverlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(resultOverlay);
    resultOverlay.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-bb-result-action]');
      if (!btn) return;
      const action = btn.dataset.bbResultAction;
      if (action === 'dismiss') {
        hideResultOverlay();
      } else if (action === 'lobby') {
        hideResultOverlay();
        const lobbyBtn = document.querySelector('[data-action="lobby"]');
        if (lobbyBtn) lobbyBtn.click();
      } else if (action === 'rematch') {
        hideResultOverlay();
        const rematchBtn = document.querySelector('[data-ptp-action="rematch"]');
        if (rematchBtn && !rematchBtn.disabled) {
          rematchBtn.click();
        } else {
          const lobbyBtn = document.querySelector('[data-action="lobby"]');
          if (lobbyBtn) lobbyBtn.click();
        }
      }
    });
    return resultOverlay;
  }

  function computeMatchStats(snapshot) {
    const mineShots = Array.isArray(snapshot?.me?.shots) ? snapshot.me.shots : [];
    const shots = Number(snapshot?.me?.stats?.shots ?? mineShots.length);
    const hits = Number(snapshot?.me?.stats?.hits ?? mineShots.filter((s) => s?.hit).length);
    const accuracy = shots ? Math.round((hits / shots) * 100) : 0;
    const burned = Array.isArray(snapshot?.opponent?.fleet) ? snapshot.opponent.fleet.length : 0;
    return { shots, hits, accuracy, burned };
  }

  function showResultOverlay(kind, statsOverride = null, { sound = true } = {}) {
    const win = kind === 'win';
    const el = ensureResultOverlay();
    const s = statsOverride || computeMatchStats(typeof state !== 'undefined' ? state : null);
    const headline = win ? 'You smoked all the buds!' : 'Your tent went up in smoke!';
    const eyebrow = win ? 'Victory · Grow Tent Cleared' : 'Defeat · Stash Consumed';
    const sub = win
      ? 'Every hidden formation in your opponent’s grow tent has been torched to ash.'
      : 'Your opponent found and burned every last formation inside your grow tent.';
    const emblem = win ? './assets/grow-tent/emblem-victory.webp' : './assets/grow-tent/emblem-defeat.webp';
    const primaryLabel = win ? 'Play Again' : 'Rematch';

    el.className = `bb-result-overlay ${win ? 'is-win' : 'is-loss'} is-open`;
    el.setAttribute('aria-hidden', 'false');
    el.setAttribute('aria-labelledby', 'bbResultTitle');
    el.innerHTML = `
      <div class="bb-result-smoke" aria-hidden="true">
        <span class="bb-smoke-cloud c1"></span>
        <span class="bb-smoke-cloud c2"></span>
        <span class="bb-smoke-cloud c3"></span>
        <span class="bb-smoke-cloud c4"></span>
      </div>
      <div class="bb-result-card">
        <div class="bb-result-emblem-wrap">
          <img src="${emblem}" alt="" class="bb-result-emblem" />
        </div>
        <div class="bb-result-eyebrow">${eyebrow}</div>
        <h2 id="bbResultTitle" class="bb-result-title">${headline}</h2>
        <p class="bb-result-sub">${sub}</p>
        <div class="bb-result-stats" aria-label="Match summary">
          <div><strong>${s.shots}</strong><span>Shots</span></div>
          <div><strong>${s.hits}</strong><span>Hits</span></div>
          <div><strong>${s.accuracy}%</strong><span>Accuracy</span></div>
          <div><strong>${s.burned}/5</strong><span>Burned</span></div>
        </div>
        <div class="bb-result-actions">
          <button type="button" class="btn primary bb-result-btn" data-bb-result-action="rematch">${ICONS.replay}<span>${primaryLabel}</span></button>
          <button type="button" class="btn ghost bb-result-btn" data-bb-result-action="lobby">${ICONS.home}<span>Back to Lobby</span></button>
        </div>
        <button type="button" class="bb-result-dismiss" data-bb-result-action="dismiss" aria-label="Close overlay and inspect boards">Inspect Boards</button>
      </div>`;

    ambientMode = win ? 'win' : 'loss';
    startLoop();
    if (sound) audio.play(win ? 'win' : 'loss');
  }

  function hideResultOverlay() {
    if (resultOverlay) {
      resultOverlay.classList.remove('is-open');
      resultOverlay.setAttribute('aria-hidden', 'true');
    }
    ambientMode = '';
  }

  /* ------------------------------------------------------------------
   * Header Unification, Mute Toggle, Send Icon & Sprite Upgrades
   * ------------------------------------------------------------------ */
  function updateMuteButtons() {
    const enabled = audio.isEnabled();
    document.querySelectorAll('[data-bb-sound-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(enabled));
      btn.setAttribute('aria-label', enabled ? 'Mute sound effects' : 'Enable sound effects');
      btn.setAttribute('title', enabled ? 'Sound On — Click to mute' : 'Sound Off — Click to unmute');
      btn.classList.toggle('is-muted', !enabled);
      btn.innerHTML = `${enabled ? ICONS.soundOn : ICONS.soundOff}<span class="bb-sound-label">${enabled ? 'Sound' : 'Muted'}</span>`;
    });
  }

  function injectHeaderControls() {
    const nav = document.querySelector('.sitebar .navlinks');
    if (nav) {
      if (!nav.querySelector('[data-bb-sound-toggle]')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'navlink bb-sound-toggle';
        btn.dataset.bbSoundToggle = '1';
        btn.addEventListener('click', () => audio.toggle());
        const tools = nav.querySelector('.ptp-nav-tools');
        if (tools) tools.insertBefore(btn, tools.firstChild);
        else nav.appendChild(btn);
      }
      const settingsBtn = nav.querySelector('[data-ptp-action="settings"]');
      if (settingsBtn && !settingsBtn.dataset.bbIconized) {
        settingsBtn.dataset.bbIconized = '1';
        settingsBtn.innerHTML = `${ICONS.settings}<span class="bb-settings-label">Settings</span>`;
        settingsBtn.setAttribute('aria-label', 'Game Settings');
      }
      updateMuteButtons();
    }

    // Mark body state cleanly for single-header CSS unification
    const inGame = Boolean(document.querySelector('.battle-top'));
    document.body.classList.toggle('bb-in-game', inGame);
    if (inGame && !document.body.classList.contains('burn-my-turn') && !document.body.classList.contains('burn-opponent-turn')) {
      document.body.classList.add('bb-in-battle-shell');
    } else if (!inGame) {
      document.body.classList.remove('bb-in-battle-shell');
    }
  }

  function upgradeChatSendButton() {
    const sendBtn = document.querySelector('#chatForm button[type="submit"], #chatForm .btn.primary');
    if (!sendBtn || sendBtn.dataset.bbSendUpgraded === '1') return;
    sendBtn.dataset.bbSendUpgraded = '1';
    sendBtn.type = 'submit';
    sendBtn.classList.add('bb-chat-send-btn');
    sendBtn.setAttribute('aria-label', 'Send message');
    sendBtn.setAttribute('title', 'Send message');
    sendBtn.innerHTML = `${ICONS.send}<span>Send</span>`;
  }

  function upgradeFormationCards() {
    document.querySelectorAll('.formation-card[data-formation]').forEach((card) => {
      const id = card.dataset.formation;
      const meta = FORMATION_META[id];
      const visual = card.querySelector('.formation-visual');
      if (!meta || !visual || visual.dataset.bbSprite === '1') return;
      visual.dataset.bbSprite = '1';
      visual.innerHTML = `<img src="${meta.sprite}" alt="${meta.name} formation (${meta.size} cells)" class="bb-formation-sprite" loading="lazy" />`;
    });
  }

  function upgradeBoardResultIcons() {
    document.querySelectorAll('.result-banner').forEach((banner) => {
      const icon = banner.querySelector('.result-icon');
      if (icon && !icon.dataset.bbSvg) {
        icon.dataset.bbSvg = '1';
        icon.innerHTML = banner.classList.contains('win') ? ICONS.trophy : ICONS.smoke;
      }
      const strong = banner.querySelector('strong');
      if (strong && !strong.dataset.bbWorded) {
        strong.dataset.bbWorded = '1';
        if (banner.classList.contains('win')) strong.textContent = 'You smoked all the buds!';
        else if (banner.classList.contains('loss')) strong.textContent = 'Your tent went up in smoke!';
      }
    });
  }

  function upgradeLegendIcons() {
    document.querySelectorAll('.fleet-chip .mini-leaf').forEach((el) => {
      if (el.dataset.bbLegendDot === '1') return;
      el.dataset.bbLegendDot = '1';
      el.classList.add('bb-chip-dot');
    });
  }

  function syncEnhancements() {
    injectHeaderControls();
    upgradeChatSendButton();
    upgradeFormationCards();
    upgradeBoardResultIcons();
    upgradeLegendIcons();
    checkGameEvents();
  }

  /* ------------------------------------------------------------------
   * Watch authoritative state updates for hit/miss/sunk/win/loss FX
   * ------------------------------------------------------------------ */
  let lastFxEventId = '';

  function checkGameEvents() {
    if (typeof state === 'undefined' || !state) return;
    const ev = state.lastEvent;
    if (ev?.id && ev.id !== lastFxEventId) {
      lastFxEventId = ev.id;
      const mine = ev.byPlayerId === state.me?.id;
      if (ev.type === 'scout') {
        if (ev.hit) triggerHitFx(ev.row, ev.col, { enemy: mine });
        else triggerMissFx(ev.row, ev.col, { enemy: mine });
      } else if (ev.type === 'formation-lost') {
        triggerSunkFx(ev.formationId, { enemy: mine });
      } else if (ev.type === 'game-finished') {
        const won = state.winnerId === state.me?.id;
        lastShownFinishedKey = `${state.code}:${state.round || 1}`;
        setTimeout(() => showResultOverlay(won ? 'win' : 'loss', computeMatchStats(state)), 450);
      }
    }
    if (state.status === 'finished') {
      const key = `${state.code}:${state.round || 1}`;
      if (key !== lastShownFinishedKey && !resultOverlay?.classList.contains('is-open')) {
        lastShownFinishedKey = key;
        const won = state.winnerId === state.me?.id;
        showResultOverlay(won ? 'win' : 'loss', computeMatchStats(state), { sound: false });
      }
    }
  }

  /* ------------------------------------------------------------------
   * Non-intrusive QA / Preview Helper (never calls server)
   * ------------------------------------------------------------------ */
  function buildDemoState(status = 'playing', winner = null) {
    const myFleet = [
      { id: 'mother-row', cells: [{ row: 1, col: 2 }, { row: 1, col: 3 }, { row: 1, col: 4 }, { row: 1, col: 5 }, { row: 1, col: 6 }] },
      { id: 'trellis-row', cells: [{ row: 4, col: 8 }, { row: 5, col: 8 }, { row: 6, col: 8 }, { row: 7, col: 8 }] },
      { id: 'tall-pheno', cells: [{ row: 8, col: 2 }, { row: 9, col: 2 }, { row: 10, col: 2 }] },
      { id: 'bushy-pheno', cells: [{ row: 11, col: 6 }, { row: 11, col: 7 }, { row: 11, col: 8 }] },
      { id: 'solo-pots', cells: [{ row: 3, col: 12 }, { row: 4, col: 12 }] },
    ];
    const myHits = [
      { row: 1, col: 4, hit: true },
      { row: 3, col: 12, hit: true },
      { row: 4, col: 12, hit: true },
    ];
    const myMisses = [
      { row: 0, col: 0, hit: false },
      { row: 6, col: 3, hit: false },
      { row: 9, col: 10, hit: false },
      { row: 13, col: 5, hit: false },
    ];
    const oppBurned = [
      { id: 'solo-pots', cells: [{ row: 2, col: 9 }, { row: 2, col: 10 }] },
    ];
    const oppShots = [
      { row: 2, col: 9, hit: true },
      { row: 2, col: 10, hit: true },
      { row: 5, col: 4, hit: true },
      { row: 5, col: 5, hit: true },
      { row: 5, col: 6, hit: true },
      { row: 8, col: 11, hit: false },
      { row: 1, col: 2, hit: false },
      { row: 7, col: 7, hit: false },
      { row: 11, col: 3, hit: false },
      { row: 12, col: 12, hit: false },
      { row: 3, col: 1, hit: false },
    ];
    const now = Date.now();
    return {
      code: 'DTF420',
      status,
      round: 1,
      updatedAt: now,
      turnPlayerId: 'demo-me',
      winnerId: winner,
      me: {
        id: 'demo-me',
        name: 'GrowerOne',
        ready: true,
        fleet: myFleet,
        shots: oppShots,
        shotsReceived: [...myHits, ...myMisses],
        stats: { shots: oppShots.length, hits: oppShots.filter((s) => s.hit).length },
      },
      opponent: {
        id: 'demo-opp',
        name: 'KushRival',
        ready: true,
        fleet: oppBurned,
        shots: [...myHits, ...myMisses],
        shotsReceived: oppShots,
        stats: { shots: myHits.length + myMisses.length, hits: myHits.length },
      },
      lastEvent: { id: 'demo-ev-1', type: 'scout', byPlayerId: 'demo-me', row: 5, col: 6, hit: true },
      events: [
        { id: 'd1', type: 'scout', byPlayerId: 'demo-me', row: 2, col: 9, hit: true, at: now - 160000 },
        { id: 'd2', type: 'scout', byPlayerId: 'demo-me', row: 2, col: 10, hit: true, at: now - 120000 },
        { id: 'd3', type: 'formation-lost', byPlayerId: 'demo-me', formationId: 'solo-pots', at: now - 115000 },
        { id: 'd4', type: 'scout', byPlayerId: 'demo-opp', row: 1, col: 4, hit: true, at: now - 70000 },
        { id: 'd5', type: 'scout', byPlayerId: 'demo-me', row: 5, col: 6, hit: true, at: now - 12000 },
      ],
      chat: [
        { kind: 'system', text: 'Both stashes are locked. Battle started!', at: now - 220000 },
        { name: 'KushRival', text: 'Good luck! Nice grow tent.', at: now - 190000 },
        { name: 'GrowerOne', text: 'Found your Solo Pots!', at: now - 105000 },
      ],
    };
  }

  function loadDemoBattle({ mode = 'hit' } = {}) {
    if (typeof stopPoll === 'function') stopPoll();
    const isWin = mode === 'win';
    const isLoss = mode === 'loss';
    const demo = buildDemoState(isWin || isLoss ? 'finished' : 'playing', isWin ? 'demo-me' : isLoss ? 'demo-opp' : null);
    if (typeof identity !== 'undefined') {
      identity.playerId = demo.me.id;
      identity.name = demo.me.name;
      identity.code = demo.code;
    }
    if (typeof state !== 'undefined') state = demo;
    if (typeof lastEventId !== 'undefined') lastEventId = demo.lastEvent.id;
    lastFxEventId = demo.lastEvent.id;
    if (typeof mobileBoard !== 'undefined') mobileBoard = 'enemy';
    if (typeof routeSummary !== 'undefined' && routeSummary) routeSummary.hidden = true;
    if (typeof renderGame === 'function') renderGame();
    syncEnhancements();
    setTimeout(() => {
      syncEnhancements();
      if (isWin) {
        lastShownFinishedKey = `${demo.code}:1`;
        showResultOverlay('win', { shots: 24, hits: 17, accuracy: 71, burned: 5 }, { sound: false });
      } else if (isLoss) {
        lastShownFinishedKey = `${demo.code}:1`;
        showResultOverlay('loss', { shots: 19, hits: 11, accuracy: 58, burned: 3 }, { sound: false });
      } else {
        triggerHitFx(5, 6, { enemy: true, sound: false });
      }
    }, 180);
  }

  window.__BURN_BUDS_FX__ = Object.freeze({
    audio,
    playSfx: (name) => audio.play(name),
    triggerHit: (row = 5, col = 6, enemy = true) => triggerHitFx(row, col, { enemy }),
    triggerMiss: (row = 8, col = 11, enemy = true) => triggerMissFx(row, col, { enemy }),
    triggerSunk: (id = 'mother-row', enemy = true) => triggerSunkFx(id, { enemy }),
    showWin: (stats) => showResultOverlay('win', stats || { shots: 24, hits: 17, accuracy: 71, burned: 5 }, { sound: false }),
    showLoss: (stats) => showResultOverlay('loss', stats || { shots: 19, hits: 11, accuracy: 58, burned: 3 }, { sound: false }),
    hideResult: hideResultOverlay,
    loadDemoBattle,
  });

  // Unlock Web Audio cleanly on first interaction and play lighter flick on fire clicks
  document.addEventListener('pointerdown', () => audio.ensureContext(), { capture: true, once: true });
  document.addEventListener('keydown', () => audio.ensureContext(), { capture: true, once: true });
  document.addEventListener('click', (event) => {
    const fireCell = event.target.closest?.('.cell.can-fire[data-fire]');
    if (fireCell && typeof state !== 'undefined' && state?.status === 'playing' && state.turnPlayerId === state.me?.id) {
      audio.play('lighter');
    }
  });
  window.addEventListener('resize', resizeCanvas);

  // Sync with shared BurnBudsSync runtime
  if (window.BurnBudsSync) window.BurnBudsSync.subscribe(() => requestAnimationFrame(syncEnhancements), { immediate: false });

  // Support non-intrusive ?preview=hit|win|loss|battle
  const previewParam = new URLSearchParams(location.search).get('preview')?.toLowerCase() || '';
  if (['hit', 'win', 'loss', 'battle'].includes(previewParam)) {
    setTimeout(() => loadDemoBattle({ mode: previewParam === 'battle' ? 'hit' : previewParam }), 320);
  }

  requestAnimationFrame(syncEnhancements);
})();
