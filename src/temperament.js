'use strict';

(() => {
  const $ = (id) => document.getElementById(id);

  const TEMPS = ['equal', 'just', 'pythagorean'];
  const T_NAME = { equal: '平均律', just: '純正律', pythagorean: 'ピタゴラス' };
  const RATIOS = {
    equal: Array.from({ length: 12 }, (_, i) => Math.pow(2, i / 12)),
    just: [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8],
    pythagorean: [1, 256 / 243, 9 / 8, 32 / 27, 81 / 64, 4 / 3, 729 / 512, 3 / 2, 128 / 81, 27 / 16, 16 / 9, 243 / 128],
  };
  const NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const ROMAN = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
  const ROMAN7 = ['IM7', 'ii7', 'iii7', 'IVM7', 'V7', 'vi7', 'viiø7'];

  const INTERVALS = [
    { semis: 4, name: '長3度', ratio: '5:4' },
    { semis: 3, name: '短3度', ratio: '6:5' },
    { semis: 7, name: '完全5度', ratio: '3:2' },
    { semis: 5, name: '完全4度', ratio: '4:3' },
    { semis: 9, name: '長6度', ratio: '5:3' },
    { semis: 8, name: '短6度', ratio: '8:5' },
    { semis: 2, name: '長2度', ratio: '9:8' },
    { semis: 11, name: '長7度', ratio: '15:8' },
  ];
  // 進行: [度数, 7th?]
  const PROGS = [
    { name: 'I–IV–V–I', chords: [[0], [3], [4], [0]] },
    { name: 'I–vi–ii–V–I', chords: [[0], [5], [1], [4], [0]] },
    { name: 'ii–V7–I', chords: [[1], [4, 1], [0]] },
    { name: 'I–iii–vi–IV', chords: [[0], [2], [5], [3]] },
  ];

  const S = { tonic: 0, ref: 442, timbre: 'organ', dur: 2.5, tab: 'chord', deg: 0, seventh: false, interval: 0, prog: 0 };

  // ---------- 周波数 ----------
  function freqOf(midi, temp) {
    const r = RATIOS[temp];
    const toA = (9 - S.tonic + 12) % 12;
    const tonicMidi = 69 - toA;
    const d = midi - tonicMidi;
    const oct = Math.floor(d / 12);
    return (S.ref / r[toA]) * r[d - oct * 12] * Math.pow(2, oct);
  }
  const centsVsEqual = (midi, temp) => 1200 * Math.log2(freqOf(midi, temp) / freqOf(midi, 'equal'));
  const tonicMidi = () => 60 + S.tonic - (S.tonic > 6 ? 12 : 0); // 主音を C4 付近に
  const noteName = (midi) => NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);

  function chordNotes(deg, seventh) {
    const n = seventh ? 4 : 3;
    const out = [];
    for (let k = 0; k < n; k++) {
      const idx = deg + k * 2;
      out.push(tonicMidi() + MAJOR[idx % 7] + 12 * Math.floor(idx / 7));
    }
    return out;
  }

  // 今の対象: [[midi...], ...] (進行は複数)
  function target() {
    if (S.tab === 'chord') return { name: `${(S.seventh ? ROMAN7 : ROMAN)[S.deg]} 和音`, chords: [chordNotes(S.deg, S.seventh)] };
    if (S.tab === 'interval') {
      const iv = INTERVALS[S.interval];
      return { name: `${iv.name}（純正は ${iv.ratio}）`, chords: [[tonicMidi(), tonicMidi() + iv.semis]] };
    }
    const p = PROGS[S.prog];
    return { name: `進行 ${p.name}`, chords: p.chords.map(([d, s]) => chordNotes(d, !!s)) };
  }

  // ---------- うなり ----------
  // 2音の音程に近い単純な整数比 p:q (上:下) で、重なる倍音どうしの差
  const SIMPLE = { 3: [6, 5], 4: [5, 4], 5: [4, 3], 7: [3, 2], 8: [8, 5], 9: [5, 3], 0: [2, 1] };
  const IV_NAME = { 3: '短3度', 4: '長3度', 5: '完全4度', 7: '完全5度', 8: '短6度', 9: '長6度', 0: '8度' };
  function beatPairs(notes) {
    const out = [];
    for (let i = 0; i < notes.length; i++) {
      for (let j = i + 1; j < notes.length; j++) {
        const lo = notes[i], hi = notes[j];
        const d = hi - lo;
        const m = d % 12 === 0 ? 0 : d % 12;
        if (!SIMPLE[m]) continue;
        const [p, q] = SIMPLE[m];
        const oct = m === 0 ? d / 12 - 1 : Math.floor(d / 12);
        const beats = {};
        for (const t of TEMPS) {
          const fl = freqOf(lo, t), fh = freqOf(hi, t);
          beats[t] = Math.abs(q * fh - p * Math.pow(2, oct) * fl);
        }
        out.push({ label: `${noteName(lo)}–${noteName(hi)}`, iv: IV_NAME[m], beats });
      }
    }
    return out;
  }

  // ---------- 音源 ----------
  let ctx = null, master = null;
  const live = new Set();
  const waves = {};

  function ensureAudio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 3;
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(comp).connect(ctx.destination);
      // うなりが聞き取りやすい、倍音を含む持続音
      const mk = (n, f) => {
        const real = new Float32Array(n + 1), imag = new Float32Array(n + 1);
        for (let k = 1; k <= n; k++) imag[k] = f(k);
        return ctx.createPeriodicWave(real, imag);
      };
      waves.organ = mk(8, (k) => [0, 1, 0.6, 0.45, 0.3, 0.22, 0.15, 0.1, 0.08][k]);
      waves.reed = mk(16, (k) => 1 / k);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function tone(midi, temp, t, dur, gain) {
    const f = freqOf(midi, temp);
    const env = ctx.createGain();
    env.connect(master);
    const o = ctx.createOscillator();
    if (S.timbre === 'sine') o.type = 'sine';
    else if (S.timbre === 'piano') o.type = 'triangle';
    else o.setPeriodicWave(waves[S.timbre]);
    o.frequency.value = f;
    o.connect(env);
    env.gain.setValueAtTime(0, t);
    if (S.timbre === 'piano') {
      env.gain.linearRampToValueAtTime(gain * 1.4, t + 0.006);
      env.gain.setTargetAtTime(0.0001, t + 0.01, 0.9);
    } else {
      env.gain.linearRampToValueAtTime(gain, t + 0.04);
    }
    env.gain.setTargetAtTime(0, t + dur, 0.12);
    o.start(t);
    o.stop(t + dur + 0.8);
    live.add(o);
    o.onended = () => live.delete(o);
  }

  // 1つの音律で対象を鳴らす。戻り値=演奏時間(秒)
  function playTarget(temp, t0) {
    const tg = target();
    const per = tg.chords.length > 1 ? Math.min(S.dur, 1.4) : S.dur;
    tg.chords.forEach((notes, i) => {
      const g = 0.22 / Math.sqrt(notes.length);
      notes.forEach((m) => tone(m, temp, t0 + i * per, per - 0.05, g));
    });
    return tg.chords.length * per;
  }

  function stopAll() {
    if (ctx) live.forEach((o) => { try { o.stop(ctx.currentTime + 0.05); } catch (_) {} });
    live.clear();
    timers.forEach(clearTimeout);
    timers = [];
    document.querySelectorAll('.card').forEach((c) => c.classList.remove('playing'));
    seqOn = false;
    $('seq').classList.remove('on');
    $('seq').textContent = '▶ 3つを順番に聞く';
  }

  let timers = [];
  let seqOn = false;
  function mark(temp, from, len) {
    timers.push(setTimeout(() => {
      document.querySelectorAll('.card').forEach((c) => c.classList.toggle('playing', c.dataset.t === temp));
    }, from * 1000));
    timers.push(setTimeout(() => {
      const c = document.querySelector(`.card[data-t="${temp}"]`);
      if (c) c.classList.remove('playing');
    }, (from + len) * 1000));
  }

  function playOne(temp) {
    ensureAudio();
    stopAll();
    const len = playTarget(temp, ctx.currentTime + 0.03);
    mark(temp, 0, len);
  }

  function playSequence() {
    ensureAudio();
    stopAll();
    seqOn = true;
    $('seq').classList.add('on');
    $('seq').textContent = '■ 止める';
    const run = () => {
      if (!seqOn) return;
      let off = 0;
      const t0 = ctx.currentTime + 0.05;
      for (const temp of TEMPS) {
        const len = playTarget(temp, t0 + off);
        mark(temp, off, len);
        off += len + 0.45;
      }
      timers.push(setTimeout(() => {
        if (!seqOn) return;
        if ($('seqLoop').checked) run();
        else stopAll();
      }, off * 1000));
    };
    run();
  }

  // ---------- 表示 ----------
  function renderTables() {
    const tg = target();
    $('targetName').textContent = tg.name;
    const notes = [...new Set(tg.chords.flat())].sort((a, b) => a - b);

    const fmtC = (c) => (Math.abs(c) < 0.05 ? '±0' : (c > 0 ? '+' : '−') + Math.abs(c).toFixed(1));
    let h = `<thead><tr><th>音</th>${TEMPS.map((t) => `<th class="${t}">${T_NAME[t]}</th>`).join('')}</tr></thead><tbody>`;
    for (const m of notes) {
      h += `<tr><td>${noteName(m)}</td>${TEMPS.map((t) =>
        `<td>${freqOf(m, t).toFixed(2)}<span class="c">${t === 'equal' ? '' : fmtC(centsVsEqual(m, t)) + '¢'}</span></td>`).join('')}</tr>`;
    }
    $('freqTable').innerHTML = h + '</tbody>';

    // うなり (進行のときは各和音の分を順に)
    let b = `<thead><tr><th>うなり（回/秒）</th>${TEMPS.map((t) => `<th class="${t}">${T_NAME[t]}</th>`).join('')}</tr></thead><tbody>`;
    const seen = new Set();
    for (const ch of tg.chords) {
      for (const p of beatPairs(ch)) {
        if (seen.has(p.label)) continue;
        seen.add(p.label);
        b += `<tr><td>${p.label} <span class="label">${p.iv}</span></td>${TEMPS.map((t) => {
          const v = p.beats[t];
          const cls = v < 0.3 ? 'good' : v > 6 ? 'bad' : '';
          return `<td class="${cls}">${v < 0.05 ? '0' : v.toFixed(1)}</td>`;
        }).join('')}</tr>`;
      }
    }
    $('beatTable').innerHTML = b + '</tbody>';
    renderChart(new Set(notes.map((m) => ((m % 12) + 12) % 12)));
  }

  function renderChart(activePcs) {
    const narrow = window.matchMedia('(max-width: 700px)').matches;
    const W = narrow ? 380 : 640, H = narrow ? 260 : 250, L = 38, R = 12, T = 14, B = 32;
    const fs = narrow ? 12 : 12;
    let maxAbs = 0;
    for (const t of TEMPS) for (let i = 0; i < 12; i++) maxAbs = Math.max(maxAbs, Math.abs(centsVsEqual(60 + S.tonic + i, t)));
    const range = Math.max(20, Math.ceil((maxAbs + 2) / 10) * 10);
    const ticks = [];
    for (let c = -range; c <= range; c += 10) ticks.push(c);
    $('chart').setAttribute('viewBox', `0 0 ${W} ${H}`);
    const x = (i) => L + ((W - L - R) / 11) * i;
    const y = (c) => T + ((range - c) / (2 * range)) * (H - T - B);
    let s = '';
    for (const c of ticks) {
      s += `<line x1="${L}" x2="${W - R}" y1="${y(c)}" y2="${y(c)}" stroke="${c === 0 ? '#5a4d42' : '#2f2823'}" />`;
      s += `<text x="${L - 8}" y="${y(c) + 4}" text-anchor="end" font-size="${fs - 1}" fill="#a3978b">${c > 0 ? '+' : ''}${c}</text>`;
    }
    for (let i = 0; i < 12; i++) {
      const pc = (S.tonic + i) % 12;
      const on = activePcs.has(pc);
      const bw = narrow ? 22 : 32;
      if (on) s += `<rect x="${x(i) - bw / 2}" y="${T}" width="${bw}" height="${H - T - B}" rx="6" fill="rgba(217,164,65,.10)" />`;
      s += `<text x="${x(i)}" y="${H - 12}" text-anchor="middle" font-size="${fs}" fill="${on ? '#d9a441' : '#a3978b'}">${NAMES[pc]}</text>`;
    }
    const color = { equal: '#c9c0b6', just: '#6fa58a', pythagorean: '#c9785b' };
    for (const t of TEMPS) {
      const pts = [];
      for (let i = 0; i < 12; i++) {
        const midi = 60 + S.tonic + i;
        pts.push([x(i), y(centsVsEqual(midi, t))]);
      }
      if (t !== 'equal') s += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${color[t]}" stroke-width="1.5" stroke-opacity=".55" />`;
      for (const [px, py] of pts) s += `<circle cx="${px}" cy="${py}" r="${t === 'equal' ? 2.5 : (narrow ? 3.5 : 4.5)}" fill="${color[t]}" />`;
    }
    $('chart').innerHTML = s;
  }

  // ---------- UI ----------
  function renderChips() {
    const cc = $('chordChips');
    cc.innerHTML = '';
    ROMAN.forEach((rn, d) => {
      const b = document.createElement('button');
      b.className = 'chip' + (S.deg === d ? ' on' : '');
      const root = (S.tonic + MAJOR[d]) % 12;
      b.innerHTML = `<span class="rn">${(S.seventh ? ROMAN7 : ROMAN)[d]}</span><small>${NAMES[root]}</small>`;
      b.addEventListener('click', () => { S.deg = d; renderAll(); });
      cc.appendChild(b);
    });
    const ic = $('intervalChips');
    ic.innerHTML = '';
    INTERVALS.forEach((iv, i) => {
      const b = document.createElement('button');
      b.className = 'chip' + (S.interval === i ? ' on' : '');
      b.innerHTML = `${iv.name}<small>${iv.ratio}</small>`;
      b.addEventListener('click', () => { S.interval = i; renderAll(); });
      ic.appendChild(b);
    });
    const pc = $('progChips');
    pc.innerHTML = '';
    PROGS.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'chip' + (S.prog === i ? ' on' : '');
      b.textContent = p.name;
      b.addEventListener('click', () => { S.prog = i; renderAll(); });
      pc.appendChild(b);
    });
  }

  function renderAll() {
    stopAll();
    renderChips();
    renderTables();
  }

  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
    S.tab = tab.dataset.tab;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === tab));
    ['chord', 'interval', 'prog'].forEach((k) => { $(`tab-${k}`).hidden = k !== S.tab; });
    renderAll();
  }));
  document.querySelectorAll('.card').forEach((card) => card.addEventListener('click', () => playOne(card.dataset.t)));
  $('seq').addEventListener('click', () => (seqOn ? stopAll() : playSequence()));

  const tonicSel = $('tonic');
  NAMES.forEach((n, i) => tonicSel.add(new Option(n, i)));
  tonicSel.addEventListener('change', (e) => { S.tonic = Number(e.target.value); renderAll(); });
  const setRef = (hz) => {
    S.ref = Math.min(462, Math.max(422, Math.round(hz)));
    $('ref').value = S.ref;
    $('refVal').textContent = `A4 = ${S.ref} Hz`;
    renderTables();
  };
  $('ref').addEventListener('input', (e) => setRef(Number(e.target.value)));
  $('refDown').addEventListener('click', () => setRef(S.ref - 1));
  $('refUp').addEventListener('click', () => setRef(S.ref + 1));
  $('timbre').addEventListener('change', (e) => { S.timbre = e.target.value; e.target.blur(); });
  $('dur').addEventListener('change', (e) => { S.dur = Number(e.target.value); e.target.blur(); });
  $('seventh').addEventListener('change', (e) => { S.seventh = e.target.checked; renderAll(); });

  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  window.matchMedia('(max-width: 700px)').addEventListener('change', renderTables);
  window.__temp = { freqOf, beatPairs, target, S };
  renderAll();
})();
