// Sternfracht – Töne. Alles wird im Augenblick erzeugt (Web Audio), es gibt keine Klangdateien.
// SF.ton('name') spielt einen Klang; unbekannte Namen und '' sind stumm. Leise, kurz, und nie zweimal dicht hintereinander.
(function (SF) {
'use strict';
let ac = null, raus = null, rausch = null;
const zuletzt = {};

// Browser erlauben Ton erst nach der ersten Berührung
SF.tonAn = function () {
  if (SF.ui && !SF.ui.optionen.ton) return;
  try {
    if (!ac) {
      const K = window.AudioContext || window.webkitAudioContext; if (!K) return;
      ac = new K(); raus = ac.createGain(); raus.gain.value = 0.5; const d = ac.createDynamicsCompressor(); raus.connect(d); d.connect(ac.destination);
      rausch = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const q = rausch.getChannelData(0); for (let i = 0; i < q.length; i++) q[i] = Math.random() * 2 - 1;
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
  } catch (e) { ac = null; }
};
SF.tonAus = function () { if (ac && ac.state === 'running') ac.suspend(); };

// Ein Ton: Höhe (oder [von, bis]), Beginn, Länge, Lautstärke, Wellenform
function note(f, t, l, laut, form, tief) {
  const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + t; o.type = form || 'sine';
  if (Array.isArray(f)) { o.frequency.setValueAtTime(f[0], a); o.frequency.exponentialRampToValueAtTime(f[1], a + l); } else o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(laut, a + Math.min(0.012, l / 4)); g.gain.exponentialRampToValueAtTime(0.0001, a + l);
  let k = o; if (tief) { const b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = tief; o.connect(b); k = b; }
  k.connect(g); g.connect(raus); o.start(a); o.stop(a + l + 0.05);
}
function rauschen(t, l, laut, von, bis) {
  const q = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), a = ac.currentTime + t; q.buffer = rausch; q.loop = true; b.type = 'lowpass'; b.frequency.setValueAtTime(von, a); b.frequency.exponentialRampToValueAtTime(bis, a + l);
  g.gain.setValueAtTime(laut, a); g.gain.exponentialRampToValueAtTime(0.0001, a + l); q.connect(b); b.connect(g); g.connect(raus); q.start(a, Math.random() * 0.5); q.stop(a + l + 0.05);
}
const folge = (l, schritt, laenge, laut, form) => l.forEach((f, i) => note(f, i * schritt, laenge, laut, form));

// [Mindestabstand in Sekunden, Klang]
const KLANG = {
  tick:    [0.05, () => note(1500, 0, 0.035, 0.05)],
  ok:      [0.1, () => { note(659, 0, 0.11, 0.1, 'triangle'); note(988, 0.07, 0.2, 0.1, 'triangle'); }],
  nein:    [0.15, () => note([210, 140], 0, 0.18, 0.13, 'triangle')],
  muenze:  [2.2, () => { note(1568, 0, 0.09, 0.03); note(2093, 0.06, 0.16, 0.03); }],
  kasse:   [0.5, () => { note(1318, 0, 0.1, 0.08); note(1760, 0.08, 0.12, 0.08); note(2637, 0.16, 0.32, 0.06); }],
  glocke:  [1, () => { note(880, 0, 0.7, 0.07); note(1760, 0, 0.35, 0.025); }],
  fertig:  [0.6, () => folge([523, 659, 784], 0.09, 0.28, 0.08, 'triangle')],
  stein:   [0.6, () => { folge([523, 659, 784, 1047], 0.11, 0.5, 0.09, 'triangle'); note(1568, 0.44, 0.9, 0.04); }],
  alarm:   [6, () => { for (let i = 0; i < 2; i++) { note(784, i * 0.34, 0.15, 0.12, 'triangle'); note(587, i * 0.34 + 0.16, 0.15, 0.12, 'triangle'); } }],
  verlust: [1, () => { rauschen(0, 1.1, 0.22, 900, 70); note([196, 82], 0.05, 0.9, 0.12, 'triangle'); }],
  krieg:   [3, () => { for (const f of [110, 131, 165]) note(f, 0, 1.3, 0.07, 'sawtooth', 620); note(220, 0.45, 0.9, 0.05, 'sawtooth', 700); }],
  knall:   [0.12, () => { rauschen(0, 0.7, 0.13, 700, 60); note([120, 45], 0, 0.45, 0.13); }],
  schuss:  [0.09, () => note([1150, 260], 0, 0.09, 0.014, 'sawtooth', 2400)]
};
SF.ton = function (name) {
  if (!name || !ac || ac.state !== 'running' || !KLANG[name] || !SF.ui.optionen.ton) return;
  if (ac.currentTime - (zuletzt[name] || -99) < KLANG[name][0]) return;
  zuletzt[name] = ac.currentTime;
  try { KLANG[name][1](); } catch (e) { /* dann eben still */ }
};
})(globalThis.SF = globalThis.SF || {});
