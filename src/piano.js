'use strict';

(() => {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const JP_NAMES = ['ド', 'ド#', 'レ', 'レ#', 'ミ', 'ファ', 'ファ#', 'ソ', 'ソ#', 'ラ', 'ラ#', 'シ'];
  // 2オクターブ + 1鍵 (C〜C)。スマホ幅では 1オクターブ + 1鍵
  const narrow = window.matchMedia('(max-width: 700px)');
  let KEY_COUNT = narrow.matches ? 13 : 25;

  // PCキーボード (物理キー位置) → 先頭の C からの半音数
  const KEY_MAP = {
    KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
    KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
    KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18, Backslash: 19,
  };
  const KEY_LABEL = {};
  for (const [code, i] of Object.entries(KEY_MAP)) {
    KEY_LABEL[i] = { Semicolon: ';', Quote: "'", BracketRight: ']', Backslash: '\\' }[code] || code.slice(3);
  }

  const $ = (id) => document.getElementById(id);
  const kb = $('keyboard');
  const state = {
    octave: 4,
    wave: 'piano',
    volume: 0.7,
    sustain: false,
  };

  // ---------- Audio ----------
  let ctx = null;
  let master = null;
  const voices = new Map(); // midi -> voice
  const sustained = new Set();

  function ensureAudio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master = ctx.createGain();
      master.gain.value = state.volume;
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  const freqOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  function partials(wave) {
    switch (wave) {
      case 'piano': return [[1, 'triangle', 0.6], [2, 'sine', 0.25], [3, 'sine', 0.08], [4, 'sine', 0.04]];
      case 'organ': return [[0.5, 'sine', 0.3], [1, 'sine', 0.5], [2, 'sine', 0.3], [3, 'sine', 0.15], [4, 'sine', 0.1]];
      default: return [[1, wave, wave === 'sine' ? 0.6 : 0.22]];
    }
  }

  function startVoice(midi) {
    ensureAudio();
    stopVoice(midi, true);
    const t = ctx.currentTime;
    const f = freqOf(midi);
    const env = ctx.createGain();
    const out = ctx.createBiquadFilter();
    out.type = 'lowpass';
    out.frequency.value = Math.min(18000, f * 14);
    env.connect(out).connect(master);

    const oscs = partials(state.wave).map(([mul, type, amp]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mul;
      g.gain.value = amp;
      o.connect(g).connect(env);
      o.start(t);
      return o;
    });

    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.005);
    if (state.wave === 'piano') {
      // 減衰していくピアノらしいエンベロープ (低音ほど長く響く)
      const decay = 1.2 + Math.max(0, (84 - midi) / 24) * 2.5;
      env.gain.setTargetAtTime(0.0001, t + 0.01, decay / 4);
      out.frequency.setTargetAtTime(f * 4, t + 0.01, 0.4);
    } else {
      env.gain.setTargetAtTime(0.75, t + 0.01, 0.08);
    }
    voices.set(midi, { env, oscs });
  }

  function stopVoice(midi, immediate = false) {
    const v = voices.get(midi);
    if (!v) return;
    voices.delete(midi);
    sustained.delete(midi);
    const t = ctx.currentTime;
    const rel = immediate ? 0.015 : (state.wave === 'piano' ? 0.12 : 0.08);
    v.env.gain.cancelScheduledValues(t);
    v.env.gain.setValueAtTime(v.env.gain.value, t);
    v.env.gain.setTargetAtTime(0, t, rel);
    v.oscs.forEach((o) => o.stop(t + rel * 8));
  }

  function release(midi) {
    if (state.sustain) sustained.add(midi);
    else stopVoice(midi);
  }

  function setSustain(on) {
    state.sustain = on;
    $('sustain').checked = on;
    if (!on) [...sustained].forEach((m) => { if (!held.has(m)) stopVoice(m); });
  }

  // ---------- Keyboard UI ----------
  const keyEls = []; // index (0..KEY_COUNT-1) -> element
  const held = new Map(); // midi -> count of sources holding it

  const baseMidi = () => (state.octave + 1) * 12; // C(octave)

  function build() {
    kb.innerHTML = '';
    keyEls.length = 0;
    let whites = 0;
    for (let i = 0; i < KEY_COUNT; i++) {
      const pc = i % 12;
      const isBlack = NOTE_NAMES[pc].includes('#');
      const el = document.createElement('div');
      el.className = 'key ' + (isBlack ? 'black' : 'white');
      if (isBlack) el.style.left = `calc(var(--wk) * ${whites})`;
      else whites++;
      el.dataset.index = i;
      el.innerHTML = `<span class="note"></span><span class="bind">${KEY_LABEL[i] || ''}</span>`;
      kb.appendChild(el);
      keyEls.push(el);
    }
    relabel();
  }

  function relabel() {
    keyEls.forEach((el, i) => {
      const pc = i % 12;
      const oct = state.octave + Math.floor(i / 12);
      el.querySelector('.note').textContent = pc === 0 ? `C${oct}` : (NOTE_NAMES[pc].includes('#') ? '' : NOTE_NAMES[pc]);
    });
    $('octVal').textContent = state.octave;
  }

  function press(i) {
    const midi = baseMidi() + i;
    const n = held.get(midi) || 0;
    held.set(midi, n + 1);
    if (n === 0) {
      startVoice(midi);
      keyEls[i] && keyEls[i].classList.add('down');
      const pc = midi % 12;
      $('now').textContent = `${NOTE_NAMES[pc]}${Math.floor(midi / 12) - 1}  ${JP_NAMES[pc]}`;
    }
    return midi;
  }

  function unpress(midi) {
    const n = (held.get(midi) || 0) - 1;
    if (n > 0) { held.set(midi, n); return; }
    held.delete(midi);
    release(midi);
    const i = midi - baseMidi();
    if (keyEls[i]) keyEls[i].classList.remove('down');
  }

  // ---------- Pointer (mouse / touch / pen, multi-touch) ----------
  const pointers = new Map(); // pointerId -> midi

  function keyIndexAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const key = el && el.closest('.key');
    return key && kb.contains(key) ? Number(key.dataset.index) : null;
  }

  kb.addEventListener('pointerdown', (e) => {
    const i = keyIndexAt(e.clientX, e.clientY);
    if (i === null) return;
    e.preventDefault();
    kb.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, press(i));
  });

  kb.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const i = keyIndexAt(e.clientX, e.clientY);
    const cur = pointers.get(e.pointerId);
    if (i === null || baseMidi() + i === cur) return;
    unpress(cur);
    pointers.set(e.pointerId, press(i)); // グリッサンド
  });

  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    unpress(pointers.get(e.pointerId));
    pointers.delete(e.pointerId);
  };
  kb.addEventListener('pointerup', endPointer);
  kb.addEventListener('pointercancel', endPointer);
  kb.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- Computer keyboard ----------
  const keysDown = new Map(); // code -> midi

  window.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('select, input[type="range"]') && e.code !== 'Space') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) setSustain(true); return; }
    if (e.code === 'KeyZ') { e.preventDefault(); shiftOctave(-1); return; }
    if (e.code === 'KeyX') { e.preventDefault(); shiftOctave(1); return; }
    const i = KEY_MAP[e.code];
    if (i === undefined) return;
    e.preventDefault();
    if (e.repeat || keysDown.has(e.code)) return;
    keysDown.set(e.code, press(i));
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { setSustain(false); return; }
    if (!keysDown.has(e.code)) return;
    unpress(keysDown.get(e.code));
    keysDown.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keysDown.forEach((m) => unpress(m));
    keysDown.clear();
    setSustain(false);
  });

  // ---------- Controls ----------
  function shiftOctave(d, force = false) {
    const next = Math.min(6, Math.max(1, state.octave + d));
    if (next === state.octave && !force) return;
    // 押さえている音を解放してから移動
    keysDown.forEach((m) => unpress(m));
    keysDown.clear();
    pointers.forEach((m) => unpress(m));
    pointers.clear();
    keyEls.forEach((el) => el.classList.remove('down'));
    state.octave = next;
    relabel();
  }

  $('octDown').addEventListener('click', () => shiftOctave(-1));
  $('octUp').addEventListener('click', () => shiftOctave(1));
  $('wave').addEventListener('change', (e) => { state.wave = e.target.value; e.target.blur(); });
  $('vol').addEventListener('input', (e) => {
    state.volume = Number(e.target.value);
    if (master) master.gain.setTargetAtTime(state.volume, ctx.currentTime, 0.02);
  });
  $('sustain').addEventListener('change', (e) => setSustain(e.target.checked));
  $('labels').addEventListener('change', (e) => kb.classList.toggle('no-labels', !e.target.checked));

  narrow.addEventListener('change', () => {
    KEY_COUNT = narrow.matches ? 13 : 25;
    shiftOctave(0, true);
    build();
  });

  build();
})();
