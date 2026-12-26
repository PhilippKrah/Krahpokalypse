// Sternfracht – alles Gemalte: Himmel, Sterne, Planeten, Gesteinsfelder, Stationen, Schiffe. Keine Bilddateien, alles entsteht beim Start.
// Weiches (Leuchten, Nebel, Planeten) sind Texturen aus kleinen Canvas-Bildern, Hartes (Rümpfe, Stationen) sind Vektoren
// und deshalb auf jeder Zoomstufe scharf.
(function (SF) {
'use strict';
const D = SF.daten, klemme = SF.klemme;
const T = SF.tex = {};

SF.mische = function (a, b, t) {
  const r = (a >> 16) + ((b >> 16) - (a >> 16)) * t, g = (a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t, c = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(c);
};
const grau = h => { const v = Math.round(255 * h); return (Math.round(v * 0.86) << 16) | (Math.round(v * 0.94) << 8) | v; };      // leicht bläuliches Metall

function textur(b, h, mal, mip) {
  const c = document.createElement('canvas'); c.width = b; c.height = h;
  mal(c.getContext('2d'), b, h);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: c, autoGenerateMipmaps: mip !== false, scaleMode: 'linear', mipmapFilter: 'linear' }) });
}
const verlauf = (c, r, stufen) => { const g = c.createRadialGradient(r, r, 0, r, r, r); for (const [p, a] of stufen) g.addColorStop(p, `rgba(255,255,255,${a})`); return g; };

// ---------- Rauschen ----------
// Kachelbares Wertrauschen, einmal berechnet; Planeten und Nebel lesen nur daraus
const N = 256;
let rausch = null;
function baueRauschen() {
  const r = new SF.Zufall(4711), f = new Float32Array(N * N);
  for (let okt = 0, zelle = 64, st = 0.5; okt < 6; okt++, zelle /= 2, st *= 0.55) {
    const n = N / zelle, g = new Float32Array(n * n); for (let i = 0; i < n * n; i++) g[i] = r.z();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = x / zelle, gy = y / zelle, x0 = Math.floor(gx), y0 = Math.floor(gy);
      let tx = gx - x0, ty = gy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % n) * n + x0 % n], b = g[(y0 % n) * n + (x0 + 1) % n], c = g[((y0 + 1) % n) * n + x0 % n], d = g[((y0 + 1) % n) * n + (x0 + 1) % n];
      f[y * N + x] += (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty) * st;
    }
  }
  let min = 9, max = -9; for (const v of f) { if (v < min) min = v; if (v > max) max = v; }
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - min) / (max - min);
  rausch = f;
}
// Bilinear, damit auch vergrößerte Planeten keine Klötzchen zeigen
function lies(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, a = x0 & 255, b = (x0 + 1) & 255, c = (y0 & 255) * N, d = ((y0 + 1) & 255) * N;
  const p = rausch[c + a], q = rausch[c + b], r = rausch[d + a], s = rausch[d + b];
  return p + (q - p) * tx + (r - p) * ty + (p - q - r + s) * tx * ty;
}

// ---------- Planeten ----------
const RAMPEN = {
  terra:  { stufen: [[0, 0x0b2a5e], [0.47, 0x1a5aa3], [0.505, 0x3f9ac0], [0.52, 0xc9b98a], [0.55, 0x5f9a4e], [0.68, 0x3b7a3f], [0.8, 0x7c7257], [0.92, 0xe8edf2]], f: 1.5, wolken: 0.62, pol: 0.86, luft: 0x7fc0ff },
  ozean:  { stufen: [[0, 0x07315f], [0.55, 0x1668a8], [0.72, 0x2f9fc8], [0.8, 0x7fd6d0], [0.86, 0x4f9a63], [1, 0x8fb56a]], f: 1.2, wolken: 0.55, pol: 0.93, luft: 0x7fe0ff },
  wueste: { stufen: [[0, 0x7a4526], [0.35, 0xa9663a], [0.55, 0xcf9155], [0.72, 0xe5b878], [0.9, 0xf6dfae]], f: 1.4, wolken: 0, luft: 0xffc48a },
  fels:   { stufen: [[0, 0x2e2c30], [0.4, 0x54504f], [0.6, 0x7a7470], [0.8, 0xa19a92], [1, 0xcac3b8]], f: 1.8, wolken: 0, krater: 9, luft: 0xb8c0cc },
  lava:   { stufen: [[0, 0x140c0f], [0.4, 0x2b1a1c], [0.7, 0x4a2c2a], [1, 0x6a4038]], f: 1.6, wolken: 0, glut: true, luft: 0xff7a3c },
  eis:    { stufen: [[0, 0x6fa6cc], [0.35, 0xa3cde4], [0.6, 0xd4ecf7], [0.8, 0xf4fbff], [1, 0xffffff]], f: 1.5, wolken: 0, risse: true, luft: 0xc8ecff },
  gas:    { baender: [[0xc79a62, 0xe6c893, 0xa9713f, 0xf2dfb8], [0x6f86c9, 0xa8bce8, 0x4d62a8, 0xd2def7], [0xb87a9e, 0xe3b0c4, 0x8b4f7c, 0xf3d5df], [0x5fa89a, 0x9fd6c6, 0x3b7c74, 0xd3efe4]], luft: 0xffe3b8 }
};
function rampe(st, v) {
  for (let i = 1; i < st.length; i++) if (v <= st[i][0]) return SF.mische(st[i - 1][1], st[i][1], klemme((v - st[i - 1][0]) / (st[i][0] - st[i - 1][0]), 0, 1));
  return st[st.length - 1][1];
}
SF.planetTextur = function (p) {
  const S = 288, R = RAMPEN[p.art], r = new SF.Zufall(p.saat), ox = r.z() * 256, oy = r.z() * 256, wx = r.z() * 256, wy = r.z() * 256;
  const band = R.baender && r.aus(R.baender), bf = r.von(7, 12), sturm = [r.von(-0.4, 0.4), r.von(0.1, 0.45) * (r.chance(0.5) ? 1 : -1)];
  const krater = []; for (let i = 0; i < (R.krater || 0); i++) krater.push([r.von(-0.8, 0.8), r.von(-0.8, 0.8), r.von(0.05, 0.16)]);
  return textur(S, S, c => {
    const bild = c.createImageData(S, S), d = bild.data, mitte = S / 2, rad = S / 2 - 1.5;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const nx = (x + 0.5 - mitte) / rad, ny = (y + 0.5 - mitte) / rad, q = nx * nx + ny * ny;
      if (q > 1.03) continue;
      const l = Math.sqrt(Math.min(1, q)), k = l > 0.001 ? Math.asin(l) / l : 1, u = nx * k, v = ny * k;       // Wölbung
      let f;
      if (band) {
        const w = lies(ox + u * 60, oy + v * 90) - 0.5, t = v * bf + w * 1.6, i = Math.floor(t), a = band[((i % 4) + 4) % 4], b = band[(((i + 1) % 4) + 4) % 4];
        f = SF.mische(a, b, klemme((t - i - 0.35) * 3, 0, 1)); f = SF.mische(f, 0xffffff, klemme((lies(wx + u * 130, wy + v * 320) - 0.62) * 1.4, 0, 0.35));
        const s = Math.hypot((u - sturm[0]) * 0.55, v - sturm[1]); if (s < 0.14) f = SF.mische(band[2], f, klemme(s * 9 - 0.25, 0, 1));
      } else {
        const h = lies(ox + u * 64 * R.f, oy + v * 64 * R.f) * 0.72 + lies(wx + u * 190 * R.f, wy + v * 190 * R.f) * 0.28;
        f = rampe(R.stufen, klemme((h - 0.2) * 1.55, 0, 1));
        if (R.glut) { const g = 1 - Math.abs(lies(wx + u * 82, wy + v * 82) - 0.5) * 16; if (g > 0) f = SF.mische(f, g > 0.6 ? 0xffd27a : 0xff5a1e, klemme(g * 1.2, 0, 1)); }
        if (R.risse) { const g = 1 - Math.abs(lies(wx + u * 70, wy + v * 70) - 0.5) * 22; if (g > 0) f = SF.mische(f, 0x4f86b0, g * 0.7); }
        for (const K of krater) { const s = Math.hypot(u - K[0], v - K[1]) / K[2]; if (s < 1) f = SF.mische(f, s > 0.78 ? 0xd8d2c8 : 0x26242a, s > 0.78 ? 0.45 : 0.42); }
        if (R.pol && Math.abs(ny) + (h - 0.5) * 0.25 > R.pol) f = SF.mische(f, 0xf4f9ff, 0.9);
        if (R.wolken) { const g = lies(ox + 90 + u * 88, wy + v * 150) * 0.65 + lies(wx + u * 210, oy + v * 260) * 0.35; if (g > R.wolken - 0.1) f = SF.mische(f, 0xffffff, klemme((g - R.wolken + 0.1) * 5, 0, 0.88)); }
      }
      const i = (y * S + x) * 4;
      d[i] = f >> 16; d[i + 1] = f >> 8 & 255; d[i + 2] = f & 255; d[i + 3] = 255 * klemme((1 - l) * rad + 0.5, 0, 1);
    }
    c.putImageData(bild, 0, 0);
  });
};
SF.planetLuft = art => RAMPEN[art].luft;

// ---------- Grundtexturen ----------
SF.ladeTexturen = function () {
  if (T.punkt) return;
  baueRauschen();
  T.punkt = textur(64, 64, c => { c.fillStyle = verlauf(c, 32, [[0, 1], [0.35, 0.9], [0.6, 0.32], [1, 0]]); c.fillRect(0, 0, 64, 64); });
  T.glut = textur(256, 256, c => { c.fillStyle = verlauf(c, 128, [[0, 1], [0.08, 0.72], [0.2, 0.36], [0.4, 0.13], [0.7, 0.03], [1, 0]]); c.fillRect(0, 0, 256, 256); });
  T.scheibe = textur(256, 256, c => { c.fillStyle = verlauf(c, 128, [[0, 0.55], [0.7, 0.8], [0.93, 1], [0.97, 0.55], [1, 0]]); c.fillRect(0, 0, 256, 256); });
  T.kern = textur(256, 256, c => { c.fillStyle = verlauf(c, 128, [[0, 1], [0.9, 1], [0.96, 0.85], [1, 0]]); c.fillRect(0, 0, 256, 256); });
  T.sonne = textur(256, 256, c => { c.fillStyle = verlauf(c, 128, [[0, 1], [0.55, 0.92], [0.78, 0.6], [0.92, 0.22], [1, 0]]); c.fillRect(0, 0, 256, 256); });
  // Strahlenkranz: Helligkeit schwankt mit dem Winkel, zwei gegenläufig gedrehte Lagen ergeben Leben
  T.korona = textur(256, 256, c => {
    const bild = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const dx = x - 127.5, dy = y - 127.5, r = Math.hypot(dx, dy) / 127.5, w = Math.atan2(dy, dx), i = (y * 256 + x) * 4;
      const n = lies(60 + Math.cos(w) * 42 + r * 5, 90 + Math.sin(w) * 42) * 0.6 + lies(150 + Math.cos(w) * 118, 20 + Math.sin(w) * 118 + r * 9) * 0.4;
      bild.data[i] = bild.data[i + 1] = bild.data[i + 2] = 255; bild.data[i + 3] = 255 * klemme(Math.pow(klemme(1 - r, 0, 1), 1.7) * (n * 2.3 - 0.35) * 1.5, 0, 1);
    }
    c.putImageData(bild, 0, 0);
  });
  T.ringweich = textur(128, 128, c => { c.fillStyle = verlauf(c, 64, [[0, 0], [0.62, 0], [0.82, 1], [0.9, 0.7], [1, 0]]); c.fillRect(0, 0, 128, 128); });
  T.strahl = textur(16, 32, (c, b, h) => { const g = c.createLinearGradient(0, 0, 0, h); for (const [p, a] of [[0, 0], [0.32, 0.28], [0.47, 1], [0.53, 1], [0.68, 0.28], [1, 0]]) g.addColorStop(p, `rgba(255,255,255,${a})`); c.fillStyle = g; c.fillRect(0, 0, b, h); });
  T.spur = textur(128, 16, (c, b, h) => {
    const bild = c.createImageData(b, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) { const t = x / b, q = Math.abs(y + 0.5 - h / 2) / (h / 2), i = (y * b + x) * 4; bild.data[i] = bild.data[i + 1] = bild.data[i + 2] = 255; bild.data[i + 3] = 255 * t * t * klemme(1 - q / (0.25 + 0.7 * t), 0, 1); }
    c.putImageData(bild, 0, 0);
  });
  T.puls = textur(64, 16, (c, b, h) => { const g = c.createLinearGradient(0, 0, b, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(b / 2, h / 2, b / 2, h * 0.24, 0, 0, 7); c.fill(); });
  T.wolke = textur(256, 256, c => {
    const bild = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const r = Math.hypot(x - 127.5, y - 127.5) / 127.5, v = lies(x * 0.8 + 11, y * 0.8 + 70) * 0.75 + lies(x * 2.1, y * 2.1) * 0.25, i = (y * 256 + x) * 4;
      bild.data[i] = bild.data[i + 1] = bild.data[i + 2] = 255; bild.data[i + 3] = 255 * klemme((v - 0.36) * 2.1, 0, 1) * Math.pow(klemme(1 - r, 0, 1), 0.8);
    }
    c.putImageData(bild, 0, 0);
  });
  // Licht von links; dreht sich je Planet zur Sonne
  T.schatten = textur(256, 256, c => {
    const bild = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const nx = (x - 127.5) / 126, ny = (y - 127.5) / 126, q = nx * nx + ny * ny, i = (y * 256 + x) * 4;
      if (q > 1.02) continue;
      const nz = Math.sqrt(Math.max(0, 1 - q)), l = -nx * 0.86 + nz * 0.5;
      bild.data[i] = 2; bild.data[i + 1] = 4; bild.data[i + 2] = 12; bild.data[i + 3] = 255 * klemme(0.93 - klemme(l * 1.5 + 0.12, 0, 1) * 0.93, 0, 0.93) * klemme((1.01 - Math.sqrt(q)) * 128, 0, 1);
    }
    c.putImageData(bild, 0, 0);
  });
  const sterne = (n, gmin, gmax, saat) => textur(512, 512, c => {
    const r = new SF.Zufall(saat);
    for (let i = 0; i < n; i++) {
      const x = r.von(4, 508), y = r.von(4, 508), g = r.von(gmin, gmax) * (r.chance(0.06) ? 1.7 : 1), f = r.aus(['255,255,255', '200,220,255', '255,235,205', '180,205,255']), a = r.von(0.35, 1);
      const v = c.createRadialGradient(x, y, 0, x, y, g * 2.6); v.addColorStop(0, `rgba(${f},${a})`); v.addColorStop(0.3, `rgba(${f},${a * 0.55})`); v.addColorStop(1, `rgba(${f},0)`);
      c.fillStyle = v; c.fillRect(x - g * 3, y - g * 3, g * 6, g * 6);
    }
  }, false);
  T.sterne = [sterne(190, 0.35, 0.75, 1), sterne(80, 0.6, 1.1, 2), sterne(22, 1, 1.7, 3)];
  T.dunst = textur(512, 512, c => {
    const bild = c.createImageData(512, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const v = lies(x / 2, y / 2), q = lies(x / 2 + 90, y / 2 + 150), i = (y * 512 + x) * 4; bild.data[i] = 70 + 90 * q; bild.data[i + 1] = 84 + 30 * v; bild.data[i + 2] = 170; bild.data[i + 3] = 255 * klemme((v - 0.42) * 1.1, 0, 1); }
    c.putImageData(bild, 0, 0);
  }, false);
  // Marken der Schiffe aus der Ferne, Bug rechts. Dunkler Rand, eigene mit hellem.
  const marke = (pfad, eigen) => textur(64, 64, c => { c.translate(4, 4); c.scale(56 / 24, 56 / 24); const p = new Path2D(pfad); c.lineJoin = 'round'; if (eigen) { c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.8)'; c.stroke(p); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(p); } else { c.lineWidth = 2.4; c.strokeStyle = 'rgba(2,5,12,.85)'; c.stroke(p); } c.fillStyle = '#fff'; c.fill(p); });
  T.marke = {}; T.markeEigen = {};
  for (const [rolle, sym] of [['fracht', 'dreieck'], ['bergbau', 'raute'], ['kampf', 'keil']]) { T.marke[rolle] = marke(SF.symbole[sym].f, false); T.markeEigen[rolle] = marke(SF.symbole[sym].f, true); }
  // Plaketten der Stationen: dunkle Fläche, heller Rand (wird eingefärbt), Form je Aufgabe
  const form = { kreis: (c) => c.arc(48, 48, 40, 0, 7), raute: c => { c.moveTo(48, 3); c.lineTo(93, 48); c.lineTo(48, 93); c.lineTo(3, 48); }, eck: c => c.roundRect(9, 9, 78, 78, 14), sechs: c => { for (let i = 0; i < 6; i++) c.lineTo(48 + Math.cos(i * 1.0472) * 45, 48 + Math.sin(i * 1.0472) * 45); }, haus: c => { c.moveTo(48, 4); c.lineTo(91, 38); c.lineTo(82, 90); c.lineTo(14, 90); c.lineTo(5, 38); } };
  T.form = {}; T.formVoll = {};
  for (const f in form) for (const voll of [0, 1]) (voll ? T.formVoll : T.form)[f] = textur(96, 96, c => { c.beginPath(); form[f](c); c.closePath(); c.fillStyle = voll ? 'rgba(255,255,255,.95)' : '#182338'; c.fill(); c.lineJoin = 'round'; c.lineWidth = voll ? 4 : 7; c.strokeStyle = '#fff'; c.stroke(); });
  T.zeichen = {};
  for (const n of Object.keys(SF.symbole)) T.zeichen[n] = null;
  T.kiste = textur(48, 48, c => { c.fillStyle = '#fff'; c.strokeStyle = 'rgba(2,5,12,.9)'; c.lineWidth = 4; c.beginPath(); c.roundRect(10, 10, 28, 28, 5); c.stroke(); c.fill(); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(10, 21, 28, 6); c.fillRect(21, 10, 6, 28); });
  T.torfern = textur(64, 64, c => { c.strokeStyle = 'rgba(2,5,12,.8)'; c.lineWidth = 11; c.beginPath(); c.arc(32, 32, 22, 0, 7); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(32, 32, 22, 0, 7); c.stroke(); c.fillStyle = verlauf(c, 32, [[0, 0.75], [0.4, 0.2], [0.6, 0]]); c.fillRect(0, 0, 64, 64); });
  T.loch = textur(512, 512, c => {
    // Schwarzes Loch: glühende Scheibe, davor der Schatten, darüber der gebeugte Lichtring
    const m = 256, kipp = 0.26;
    const scheibe = (vorn) => { c.save(); c.beginPath(); c.rect(0, vorn ? m : 0, 512, m); c.clip(); c.translate(m, m); c.scale(1, kipp); for (let r = 250; r > 74; r -= 1.5) { const t = (250 - r) / 176, f = SF.hex(SF.mische(SF.mische(0x5a1408, 0xff7a1e, klemme(t * 1.6, 0, 1)), 0xfff1cf, klemme(t * 1.9 - 0.9, 0, 1))); c.strokeStyle = f; c.globalAlpha = Math.pow(Math.min(1, t * 1.5), 1.3) * (0.55 + 0.45 * lies(r * 3.1, 40)); c.lineWidth = 2.2; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } c.restore(); };
    scheibe(false);
    c.globalAlpha = 1; let g = c.createRadialGradient(m, m, 56, m, m, 122); g.addColorStop(0, 'rgba(255,236,200,1)'); g.addColorStop(0.18, 'rgba(255,190,110,.9)'); g.addColorStop(0.5, 'rgba(255,110,40,.35)'); g.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(m, m, 122, 0, 7); c.fill();
    c.fillStyle = '#000'; c.beginPath(); c.arc(m, m, 66, 0, 7); c.fill();
    scheibe(true);
  });
};
// Symbole erst malen, wenn sie gebraucht werden
SF.zeichenTextur = function (name) {
  return T.zeichen[name] || (T.zeichen[name] = textur(64, 64, c => SF.maleSymbol(c, name, 32, 32, 56, '#fff')));
};

// ---------- Rümpfe als Vektoren ----------
const pfadPunkte = d => d.split('Z').filter(t => t.trim()).map(t => t.replace(/M/, '').trim().split(/\s+/).map(Number));
const rumpfCache = {};
SF.rumpfForm = function (typ) {
  if (rumpfCache[typ]) return rumpfCache[typ];
  const e = { huelle: new PIXI.GraphicsContext(), farbe: new PIXI.GraphicsContext(), ladung: null };
  for (const [h, d] of SF.rumpf[typ]) {
    const last = (typ === 'frachter' || typ === 'grossfrachter') && h > 0.7 && h < 0.9;
    const c = last ? (e.ladung = e.ladung || new PIXI.GraphicsContext()) : h > 0.9 ? e.farbe : e.huelle;
    for (const p of pfadPunkte(d)) c.poly(p, true).fill({ color: last || h > 0.9 ? 0xffffff : grau(0.16 + h * 0.62) }).stroke({ width: 1.6, color: last || h > 0.9 ? 0x9aa4b4 : 0x0a111d, alpha: last || h > 0.9 ? 0.6 : 0.9, join: 'round' });
  }
  return rumpfCache[typ] = e;
};

// ---------- Stationen als Vektoren ----------
const H = { d: 0x1c2638, m: 0x35445e, h: 0x5b6f90, l: 0x8fa5c6, w: 0xd6e3f6, rand: 0x0a111d };
const rand = { width: 2.4, color: H.rand, alpha: 0.9, join: 'round' };
const kasten = (c, x, y, b, h, f, r) => (r ? c.roundRect(x, y, b, h, r) : c.rect(x, y, b, h)).fill({ color: f }).stroke(rand);
const rohr = (c, x1, y1, x2, y2, b, f) => { c.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: b + 4, color: H.rand, alpha: 0.9 }); c.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: b, color: f }); };
const kugel = (c, x, y, r, f) => { c.circle(x, y, r).fill({ color: f }).stroke(rand); c.circle(x - r * 0.26, y - r * 0.3, r * 0.55).fill({ color: SF.mische(f, 0xffffff, 0.35), alpha: 0.55 }); c.circle(x - r * 0.36, y - r * 0.42, r * 0.22).fill({ color: 0xffffff, alpha: 0.6 }); };
const vieleck = (c, x, y, r, n, w, f, s) => { const p = []; for (let i = 0; i < n; i++) p.push(x + Math.cos(w + i / n * 6.2832) * r, y + Math.sin(w + i / n * 6.2832) * r); c.poly(p, true); if (f !== null) c.fill({ color: f }); c.stroke(s || rand); };
const kreisen = (n, r, w, f) => { for (let i = 0; i < n; i++) { const a = w + i / n * 6.2832; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };
// c: Bauteile in Metall, f: Flächen in Firmenfarbe (weiß gemalt, wird eingefärbt), l: blinkende Lichter [x, y, Farbe]
const BAU = {
  kraftwerk(c, f, l) {
    kreisen(4, 1, 0, (x, y) => { rohr(c, x * 20, y * 20, x * 112, y * 112, 7, H.h); });
    kreisen(4, 1, 0, (x, y) => {
      const b = x ? 54 : 84, h = x ? 84 : 54, px = x * 78 - b / 2, py = y * 78 - h / 2;
      kasten(c, px, py, b, h, 0x16305a, 3);
      for (let i = 1; i < 4; i++) x ? c.moveTo(px, py + h * i / 4).lineTo(px + b, py + h * i / 4) : c.moveTo(px + b * i / 4, py).lineTo(px + b * i / 4, py + h);
      x ? c.moveTo(px + b / 2, py).lineTo(px + b / 2, py + h) : c.moveTo(px, py + h / 2).lineTo(px + b, py + h / 2);
      c.stroke({ width: 2, color: 0x4f94ea, alpha: 0.75 });
      f.rect(x ? px + (x > 0 ? b : -6) : px, x ? py : py + (y > 0 ? h : -6), x ? 6 : b, x ? h : 6).fill({ color: 0xffffff });
    });
    vieleck(c, 0, 0, 32, 8, 0.39, H.m); kugel(c, 0, 0, 19, 0xffc83f); l.push([112, 0, 0xffd54a], [-112, 0, 0xffd54a]);
  },
  eiswerk(c, f, l) {
    kreisen(3, 58, -1.571, (x, y) => rohr(c, 0, 0, x, y, 15, H.h));
    kreisen(3, 58, -1.571, (x, y) => { kugel(c, x, y, 35, 0x6fb8e2); f.circle(x, y, 35).stroke({ width: 6, color: 0xffffff }); });
    kreisen(3, 66, 1.571, (x, y) => { rohr(c, 0, 0, x, y, 6, H.m); kasten(c, x - 11, y - 11, 22, 22, H.h, 3); });
    vieleck(c, 0, 0, 30, 6, 0, H.m); vieleck(c, 0, 0, 16, 6, 0, H.l); l.push([0, 66, 0x9fe8ff]);
  },
  huette(c, f, l) {
    kasten(c, -84, 8, 168, 46, H.m, 4); kasten(c, -62, -40, 92, 50, H.d, 3); kasten(c, 38, -24, 40, 34, H.h, 3);
    for (const x of [-50, -22, 6]) { kasten(c, x, -84, 15, 46, H.h); c.rect(x - 2, -86, 19, 7).fill({ color: 0xff8a3c }); }
    c.circle(-4, 30, 21).fill({ color: 0xff6a1e }).stroke(rand); c.circle(-4, 30, 13).fill({ color: 0xffb648 }); c.circle(-4, 30, 6).fill({ color: 0xfff0c0 });
    f.rect(-84, 47, 168, 7).fill({ color: 0xffffff }); f.rect(-78, 15, 32, 9).fill({ color: 0xffffff }); f.rect(38, -24, 40, 6).fill({ color: 0xffffff }); l.push([-43, -88, 0xff8a3c], [13, -88, 0xff8a3c]);
  },
  raffinerie(c, f, l) {
    kasten(c, -13, -88, 26, 170, H.m, 5);
    for (const [x, y] of [[-52, -38], [52, -38], [-52, 38], [52, 38]]) { rohr(c, 0, y, x, y, 9, H.h); kugel(c, x, y, 30, 0xb98a5e); f.rect(x - 30, y - 4, 60, 8).fill({ color: 0xffffff }); }
    rohr(c, -52, -38, -52, 38, 6, H.l); rohr(c, 52, -38, 52, 38, 6, H.l); kasten(c, -19, -16, 38, 32, H.h, 4);
    c.poly([-7, -88, 0, -116, 7, -88], true).fill({ color: 0xffa040 }); l.push([0, -104, 0xff9a3c], [0, 86, 0xffd08a]);
  },
  farm(c, f, l) {
    c.circle(0, 0, 60).stroke({ width: 18, color: H.rand }); c.circle(0, 0, 60).stroke({ width: 13, color: H.h }); f.circle(0, 0, 60).stroke({ width: 4, color: 0xffffff });
    kreisen(3, 60, -1.571, (x, y) => { c.circle(x, y, 38).fill({ color: 0x1d4a2c }).stroke(rand); for (let i = -2; i <= 2; i++) c.moveTo(x - Math.sqrt(1300 - i * i * 169), y + i * 13).lineTo(x + Math.sqrt(1300 - i * i * 169), y + i * 13); c.stroke({ width: 5, color: 0x6fc44e, alpha: 0.85 }); c.circle(x - 10, y - 12, 16).fill({ color: 0xffffff, alpha: 0.16 }); c.circle(x, y, 38).stroke({ width: 3, color: 0xbfe8d0, alpha: 0.8 }); });
    kugel(c, 0, 0, 20, H.l); l.push([0, 60, 0x9dff8a]);
  },
  maschinen(c, f, l) {
    const p = []; for (let i = 0; i < 48; i++) { const a = (i + 0.5) / 48 * 6.2832, r = i % 4 < 2 ? 88 : 70; p.push(Math.cos(a) * r, Math.sin(a) * r); }
    c.poly(p, true).fill({ color: H.m }).stroke(rand); c.circle(0, 0, 50).fill({ color: H.d }).stroke(rand); f.circle(0, 0, 58).stroke({ width: 6, color: 0xffffff });
    kreisen(6, 34, 0, (x, y) => kasten(c, x - 9, y - 9, 18, 18, H.h, 3)); kugel(c, 0, 0, 17, 0xd0a24c); l.push([0, -78, 0xffc35a], [0, 78, 0xffc35a]);
  },
  chips(c, f, l) {
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) { kasten(c, i * 24 - 5, s * 74 - 14, 10, 28, H.l); kasten(c, s * 74 - 14, i * 24 - 5, 28, 10, H.l); }
    kasten(c, -66, -66, 132, 132, H.d, 12); f.roundRect(-58, -58, 116, 116, 9).stroke({ width: 5, color: 0xffffff });
    for (const [a, b, d, e] of [[-44, -44, -22, -22], [44, -44, 22, -22], [-44, 44, -22, 22], [44, 44, 22, 22], [0, -48, 0, -24], [0, 48, 0, 24], [-48, 0, -24, 0], [48, 0, 24, 0]]) c.moveTo(a, b).lineTo(d, e);
    c.stroke({ width: 4, color: 0x40e0b8 }); kasten(c, -25, -25, 50, 50, 0x1b5a52, 5); vieleck(c, 0, 0, 14, 4, 0, 0x8dfbe0); l.push([-50, -50, 0x40e0b8], [50, 50, 0x40e0b8]);
  },
  pharma(c, f, l) {
    kasten(c, -86, -26, 172, 52, H.w, 24); kasten(c, -26, -86, 52, 172, H.w, 24); c.roundRect(-20, -80, 40, 160, 18).fill({ color: 0xeef5ff });
    kreisen(4, 62, 0, (x, y) => { c.circle(x, y, 15).fill({ color: 0xff6f91 }).stroke(rand); c.circle(x - 4, y - 5, 5).fill({ color: 0xffffff, alpha: 0.7 }); });
    f.circle(0, 0, 32).stroke({ width: 7, color: 0xffffff }); kugel(c, 0, 0, 22, H.h); l.push([0, -92, 0xff8aa8], [0, 92, 0xff8aa8]);
  },
  manufaktur(c, f, l) {
    kasten(c, -98, -8, 196, 16, H.h, 6);
    [[-86, 34, 0x9a7bd0], [-46, 44, 0xd6a05a], [4, 32, 0x5f9fd0], [42, 48, 0xc7709a]].forEach(([x, b, k], i) => { kasten(c, x, -52 + (i % 2) * 8, b, 40, H.m, 4); kasten(c, x + 5, -46 + (i % 2) * 8, b - 10, 14, k, 2); kasten(c, x, 12, b, 40 - (i % 2) * 8, H.m, 4); kasten(c, x + 5, 30 - (i % 2) * 4, b - 10, 12, k, 2); f.rect(x, -52 + (i % 2) * 8, b, 5).fill({ color: 0xffffff }); f.rect(x, 47 - (i % 2) * 8, b, 5).fill({ color: 0xffffff }); });
    l.push([-98, 0, 0xf2b5ff], [98, 0, 0xf2b5ff]);
  },
  waffenwerk(c, f, l) {
    c.poly([94, 0, 26, 30, -70, 74, -86, 52, -62, 0, -86, -52, -70, -74, 26, -30], true).fill({ color: H.m }).stroke(rand); c.poly([70, 0, 14, 18, -44, 34, -40, 0, -44, -34, 14, -18], true).fill({ color: H.d }).stroke(rand);
    f.poly([-70, 74, 26, 30, 20, 21, -72, 62], true).fill({ color: 0xffffff }); f.poly([-70, -74, 26, -30, 20, -21, -72, -62], true).fill({ color: 0xffffff });
    kreisen(3, 1, 0, (x, y, a, i) => kasten(c, -34 + i * 24, -8, 16, 16, 0xff5a4a, 2)); rohr(c, 60, 0, 116, 0, 7, H.l); l.push([-80, 58, 0xff5a4a], [-80, -58, 0xff5a4a]);
  },
  handel(c, f, l) {
    kreisen(8, 1, 0.39, (x, y, a) => { rohr(c, x * 58, y * 58, x * 104, y * 104, 8, H.h); const p = []; for (const [u, v] of [[86, 9], [106, 9], [106, 25], [86, 25]]) p.push(Math.cos(a) * u - Math.sin(a) * v, Math.sin(a) * u + Math.cos(a) * v); c.poly(p, true).fill({ color: [0xd08a4a, 0x4a9ad0, 0x7ab85a, 0xc7608a][Math.round(a * 1.27) % 4] || 0xd0b04a }).stroke(rand); });
    c.circle(0, 0, 58).stroke({ width: 30, color: H.rand }); c.circle(0, 0, 58).stroke({ width: 25, color: H.m }); f.circle(0, 0, 58).stroke({ width: 7, color: 0xffffff });
    kreisen(4, 1, 0, (x, y) => rohr(c, x * 18, y * 18, x * 48, y * 48, 10, H.h)); kugel(c, 0, 0, 24, H.l); kreisen(8, 104, 0.39, (x, y, a, i) => { if (i % 2) l.push([x, y, 0xffe08a]); });
  },
  werft(c, f, l) {
    kasten(c, -112, -78, 30, 156, H.m, 5); kasten(c, -112, -78, 214, 26, H.m, 5); kasten(c, -112, 52, 214, 26, H.m, 5);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const x = -70 + i * 25; c.moveTo(x, s * 54).lineTo(x + 12, s * 76).lineTo(x + 25, s * 54); } c.stroke({ width: 3, color: H.l, alpha: 0.8 });
    rohr(c, 20, -54, 20, 54, 9, H.h); kasten(c, 6, -14, 28, 28, 0xffb43c, 3); rohr(c, 64, -54, 64, 54, 6, H.h);
    f.rect(-112, -78, 214, 6).fill({ color: 0xffffff }); f.rect(-112, 72, 214, 6).fill({ color: 0xffffff }); f.rect(-106, -40, 16, 80).fill({ color: 0xffffff });
    l.push([102, -65, 0xffd54a], [102, 65, 0xffd54a], [-97, 0, 0xffd54a]);
  },
  militaer(c, f, l) {
    kreisen(6, 86, 0, (x, y, a) => rohr(c, x, y, x + Math.cos(a) * 32, y + Math.sin(a) * 32, 7, H.l));
    vieleck(c, 0, 0, 92, 6, 0, H.m); vieleck(f, 0, 0, 74, 6, 0, null, { width: 9, color: 0xffffff, join: 'round' }); vieleck(c, 0, 0, 60, 6, 0, H.d); vieleck(c, 0, 0, 40, 6, 0.5236, H.h);
    kreisen(6, 86, 0, (x, y) => kugel(c, x, y, 15, H.h)); kugel(c, 0, 0, 22, H.l); f.poly([0, -13, 11, -8, 11, 3, 0, 14, -11, 3, -11, -8], true).fill({ color: 0xffffff }); l.push([86, 0, 0xff5a4a], [-86, 0, 0xff5a4a]);
  },
  habitat(c, f, l) {
    kreisen(6, 1, 0, (x, y) => rohr(c, x * 14, y * 14, x * 80, y * 80, 8, H.h));
    c.circle(0, 0, 82).stroke({ width: 27, color: H.rand }); c.circle(0, 0, 82).stroke({ width: 22, color: H.m }); f.circle(0, 0, 94).stroke({ width: 5, color: 0xffffff });
    kreisen(30, 82, 0, (x, y, a, i) => { c.circle(x, y, 3.4).fill({ color: i % 5 === 3 ? 0x6f8fb8 : 0xffe2a0 }); });
    c.circle(0, 0, 44).stroke({ width: 16, color: H.rand }); c.circle(0, 0, 44).stroke({ width: 12, color: 0x3f8f5a }); kreisen(12, 44, 0.2, (x, y) => { c.circle(x, y, 2.6).fill({ color: 0xffe2a0 }); });
    kugel(c, 0, 0, 23, H.w); l.push([0, -98, 0xffffff], [0, 98, 0xffffff]);
  },
  nest(c, f, l) {
    const r = new SF.Zufall(99), p = []; for (let i = 0; i < 17; i++) { const a = i / 17 * 6.2832, d = r.von(70, 98); p.push(Math.cos(a) * d, Math.sin(a) * d); }
    c.poly(p, true).fill({ color: 0x4a4038 }).stroke(rand); for (const [x, y, d] of [[-34, -30, 17], [30, 36, 21], [46, -28, 12], [-44, 30, 11]]) { c.circle(x, y, d).fill({ color: 0x2f2822 }); c.circle(x + 2, y + 3, d * 0.8).fill({ color: 0x3a322b }); }
    kasten(c, -22, -20, 44, 34, H.m, 3); kasten(c, -64, -12, 34, 22, H.h, 3); kasten(c, 24, -6, 46, 20, H.h, 3); rohr(c, 0, -20, 0, -84, 6, H.l); rohr(c, 47, 14, 47, 70, 6, H.l);
    f.rect(-22, -20, 44, 6).fill({ color: 0xffffff }); f.poly([0, -84, 28, -74, 0, -62], true).fill({ color: 0xffffff }); l.push([-47, 0, 0xff3b4e], [60, 4, 0xff3b4e]);
  }
};
const bauCache = {};
SF.stationsForm = function (typ) {
  if (bauCache[typ]) return bauCache[typ];
  const e = { huelle: new PIXI.GraphicsContext(), farbe: new PIXI.GraphicsContext(), licht: [] };
  BAU[typ](e.huelle, e.farbe, e.licht);
  return bauCache[typ] = e;
};
SF.stationsUmriss = { kraftwerk: 'kreis', eiswerk: 'kreis', huette: 'kreis', raffinerie: 'kreis', farm: 'kreis', maschinen: 'kreis', chips: 'kreis', pharma: 'kreis', manufaktur: 'kreis', waffenwerk: 'kreis', handel: 'raute', werft: 'eck', militaer: 'sechs', habitat: 'haus', nest: 'sechs' };

let torForm = null;
SF.torForm = function () {
  if (torForm) return torForm;
  const c = torForm = new PIXI.GraphicsContext();
  c.circle(0, 0, 150).stroke({ width: 34, color: H.rand }); c.circle(0, 0, 150).stroke({ width: 27, color: H.m }); c.circle(0, 0, 137).stroke({ width: 4, color: 0x7fe6ff, alpha: 0.9 });
  kreisen(8, 150, 0.39, (x, y, a) => { const p = []; for (const [u, v] of [[-20, -26], [24, -17], [24, 17], [-20, 26]]) p.push(x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v); c.poly(p, true).fill({ color: H.h }).stroke(rand); c.circle(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 5).fill({ color: 0x9ff2ff }); });
  return c;
};

// ---------- Gesteinsfelder ----------
// Rückgabe: Behälter mit drei Schüben, die mit sinkendem Vorrat verschwinden
SF.feldForm = function (feld) {
  const b = new PIXI.Container(), r = new SF.Zufall(feld.saat), f = D.GUETER[feld.gut].farbe, R = feld.r;
  b.schuebe = [];
  if (feld.gut === 'gas') {
    for (let i = 0; i < 9; i++) {
      const s = new PIXI.Sprite(T.wolke), w = r.z() * 6.28, d = Math.sqrt(r.z()) * R * 0.62; s.anchor.set(0.5); s.position.set(Math.cos(w) * d, Math.sin(w) * d); s.rotation = r.z() * 6.28; s.scale.set(R * r.von(0.9, 1.9) / 256 * 1.4);
      s.tint = SF.mische(f, i % 3 ? 0x7a3fd0 : 0xffb0e8, 0.35); s.blendMode = 'add'; s.alpha = 0.5; b.addChild(s); (b.schuebe[Math.floor(i / 3)] = b.schuebe[Math.floor(i / 3)] || []).push(s);
    }
    return b;
  }
  const hof = new PIXI.Sprite(T.punkt); hof.anchor.set(0.5); hof.scale.set(R * 2.3 / 64); hof.tint = f; hof.alpha = 0.13; hof.blendMode = 'add'; b.addChild(hof);
  for (let schub = 0; schub < 3; schub++) {
    const g = new PIXI.Graphics();
    for (let i = 0; i < 17; i++) {
      const w = r.z() * 6.2832, d = Math.pow(r.z(), 0.7) * R * 0.95, x = Math.cos(w) * d, y = Math.sin(w) * d, gr = r.von(9, 26) * (r.chance(0.16) ? 2 : 1), p = [];
      if (feld.gut === 'kristall') {
        const a = r.z() * 3.14, c = Math.cos(a), s = Math.sin(a), pkt = (u, v) => p.push(x + c * u - s * v, y + s * u + c * v);
        pkt(gr * 1.7, 0); pkt(gr * 0.3, gr * 0.48); pkt(-gr * 1.2, 0); pkt(gr * 0.3, -gr * 0.48);
        g.poly(p, true).fill({ color: SF.mische(f, 0x0b4a52, r.von(0.1, 0.5)) }); g.poly([p[0], p[1], p[2], p[3], p[4], p[5]], true).fill({ color: 0xffffff, alpha: 0.32 });
      } else {
        const n = r.ganz(6, 8), ver = r.z() * 6; for (let k = 0; k < n; k++) { const a = ver + k / n * 6.2832, q = gr * r.von(0.72, 1.12); p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
        const dunkel = feld.gut === 'eis' ? 0x4f86a8 : 0x33261f;
        g.poly(p, true).fill({ color: SF.mische(dunkel, f, r.von(0.35, 0.75)) }).stroke({ width: 1.6, color: 0x05080f, alpha: 0.7, join: 'round' }); g.circle(x - gr * 0.2, y - gr * 0.24, gr * 0.42).fill({ color: SF.mische(f, 0xffffff, 0.4), alpha: 0.34 });
      }
    }
    b.addChild(g); b.schuebe.push([g]);
  }
  return b;
};
SF.guertelForm = function (sys) {
  const g = new PIXI.Graphics(), r = new SF.Zufall(sys.saat + 5), { r: R, b: B } = sys.guertel;
  g.circle(0, 0, R).stroke({ width: B * 2, color: 0x8a6a4e, alpha: 0.055 }); g.circle(0, 0, R).stroke({ width: B, color: 0x8a6a4e, alpha: 0.06 });
  for (let i = 0; i < 420; i++) {
    const w = r.z() * 6.2832, d = R + (r.z() + r.z() - 1) * B, gr = r.von(6, 17) * (r.chance(0.08) ? 2 : 1), x = Math.cos(w) * d, y = Math.sin(w) * d, p = [], ver = r.z() * 6;
    for (let k = 0; k < 5; k++) { const a = ver + k / 5 * 6.2832, q = gr * r.von(0.7, 1.15); p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.poly(p, true).fill({ color: SF.mische(0x3a2f28, 0x9a7d62, r.z()), alpha: 0.85 });
  }
  return g;
};
})(globalThis.SF = globalThis.SF || {});
