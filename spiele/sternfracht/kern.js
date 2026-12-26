// Sternfracht – Handwerkszeug: Zufall mit speicherbarem Zustand, Geometrie der Highways, Wegsuche.
// Keine Grafik, kein DOM: läuft auch in Node (Tests, Dauerläufe).
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN;

// ---------- Zufall ----------
SF.hash = function (text) {
  let h = 2166136261;
  text = String(text);
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

// Mulberry32. Der Zustand ist eine einzige Zahl (s) und wandert mit in den Spielstand.
SF.Zufall = class {
  constructor(s) { this.s = s >>> 0; }
  z() {
    let t = this.s = (this.s + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  von(a, b) { return a + (b - a) * this.z(); }
  ganz(a, b) { return a + Math.floor(this.z() * (b - a + 1)); }
  aus(liste) { return liste[Math.floor(this.z() * liste.length)]; }
  chance(p) { return this.z() < p; }
  mische(liste) {
    const l = liste.slice();
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(this.z() * (i + 1)); const t = l[i]; l[i] = l[j]; l[j] = t; }
    return l;
  }
  // Element mit Wahrscheinlichkeit nach Gewicht; Gewichte ≤ 0 kommen nie dran
  gewichtet(liste, gewicht) {
    let summe = 0;
    const g = liste.map(e => { const x = Math.max(0, gewicht(e)); summe += x; return x; });
    if (summe <= 0) return null;
    let z = this.z() * summe;
    for (let i = 0; i < liste.length; i++) { z -= g[i]; if (z <= 0) return liste[i]; }
    return liste[liste.length - 1];
  }
};

// ---------- Kleinkram ----------
SF.klemme = (x, a, b) => x < a ? a : x > b ? b : x;
SF.abstand = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
SF.normWinkel = function (w) {
  while (w > Math.PI) w -= 2 * Math.PI;
  while (w < -Math.PI) w += 2 * Math.PI;
  return w;
};
// Abstand eines Punkts zur Strecke a–b
SF.streckenAbstand = function (px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? SF.klemme(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

// ---------- Highways ----------
// Ein System speichert nur Knoten (Auffahrten) und Kanten: {a, b, ring} (Kreisbogen um den Stern) oder {a, b, cx, cy} (Bézier).
// Hier entsteht daraus die Geometrie zum Abfahren und Zeichnen.
const TEILE = 20;
SF.bahnGeometrie = function (sys) {
  const kn = sys.bahn.knoten;
  const kanten = sys.bahn.kanten.map(k => {
    const A = kn[k.a], B = kn[k.b], px = new Float64Array(TEILE + 1), py = new Float64Array(TEILE + 1), s = new Float64Array(TEILE + 1);
    if (k.ring) {
      const wa = Math.atan2(A.y, A.x), dw = SF.normWinkel(Math.atan2(B.y, B.x) - wa), ra = Math.hypot(A.x, A.y), rb = Math.hypot(B.x, B.y);
      for (let i = 0; i <= TEILE; i++) { const t = i / TEILE, w = wa + dw * t, r = ra + (rb - ra) * t; px[i] = Math.cos(w) * r; py[i] = Math.sin(w) * r; }
    } else {
      for (let i = 0; i <= TEILE; i++) {
        const t = i / TEILE, u = 1 - t;
        px[i] = u * u * A.x + 2 * u * t * k.cx + t * t * B.x;
        py[i] = u * u * A.y + 2 * u * t * k.cy + t * t * B.y;
      }
    }
    for (let i = 1; i <= TEILE; i++) s[i] = s[i - 1] + Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1]);
    return { a: k.a, b: k.b, px, py, s, len: s[TEILE] };
  });
  return { knoten: kn, kanten, zeit: null, nach: null };
};

// Punkt auf einer Kante: strecke in Einheiten ab Start, richtung 1 (a→b) oder -1. Rechtsverkehr: Spur leicht versetzt.
SF.SPUR = 34;
SF.bahnPunkt = function (kante, strecke, richtung, aus, spur) {
  let d = richtung > 0 ? strecke : kante.len - strecke;
  d = SF.klemme(d, 0, kante.len);
  const s = kante.s;
  let i = Math.min(TEILE - 1, Math.floor(d / kante.len * TEILE));
  while (i > 0 && s[i] > d) i--;
  while (i < TEILE - 1 && s[i + 1] < d) i++;
  const t = (d - s[i]) / (s[i + 1] - s[i] || 1);
  const x0 = kante.px[i], y0 = kante.py[i], x1 = kante.px[i + 1], y1 = kante.py[i + 1];
  let w = Math.atan2(y1 - y0, x1 - x0);
  if (richtung < 0) w += Math.PI;
  const v = spur === undefined ? SF.SPUR : spur;
  aus.x = x0 + (x1 - x0) * t - Math.sin(w) * v;
  aus.y = y0 + (y1 - y0) * t + Math.cos(w) * v;
  aus.kurs = w;
  return aus;
};

// Kürzeste Fahrzeiten zwischen allen Auffahrten eines Systems (Floyd-Warshall). Gestörte Kanten zählen als gesperrt.
SF.bahnZeiten = function (geo, gestoert) {
  const n = geo.knoten.length;
  const zeit = [], nach = [];
  for (let i = 0; i < n; i++) { zeit.push(new Float64Array(n).fill(Infinity)); nach.push(new Int16Array(n).fill(-1)); zeit[i][i] = 0; }
  geo.kanten.forEach((k, idx) => {
    if (gestoert && gestoert[idx]) return;
    const t = k.len / R.vBahn;
    if (t < zeit[k.a][k.b]) { zeit[k.a][k.b] = zeit[k.b][k.a] = t; nach[k.a][k.b] = nach[k.b][k.a] = idx; }
  });
  // nach[i][j]: erste Kante auf dem Weg von i nach j
  for (let m = 0; m < n; m++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const t = zeit[i][m] + zeit[m][j];
    if (t < zeit[i][j] - 1e-9) { zeit[i][j] = t; nach[i][j] = nach[i][m]; }
  }
  geo.zeit = zeit; geo.nach = nach;
};

// ---------- Wege im System ----------
// Umweg um den Stern, wenn die Luftlinie durch ihn hindurchginge
function umDenStern(sys, x, y, zx, zy) {
  const rs = sys.sonne.r + 160;
  if (Math.hypot(zx, zy) < rs + 60 || Math.hypot(x, y) < rs) return null;
  if (SF.streckenAbstand(0, 0, x, y, zx, zy) > rs) return null;
  const wa = Math.atan2(y, x), dw = SF.normWinkel(Math.atan2(zy, zx) - wa), w = wa + dw / 2;
  return [Math.cos(w) * (rs + 220), Math.sin(w) * (rs + 220)];
}

// Zeit für die beste Verbindung zwischen zwei Punkten, frei fliegend oder über den Highway
SF.zeitImSystem = function (geo, x, y, zx, zy, v) {
  let best = Math.hypot(zx - x, zy - y) / v;
  const kn = geo.knoten, n = kn.length;
  for (let i = 0; i < n; i++) {
    const ti = Math.hypot(kn[i].x - x, kn[i].y - y) / v + 1;
    if (ti >= best) continue;
    const zi = geo.zeit[i];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const t = ti + zi[j] + Math.hypot(kn[j].x - zx, kn[j].y - zy) / v;
      if (t < best) best = t;
    }
  }
  return best;
};

// Der Weg selbst als Liste von Abschnitten: ['p', x, y] frei fliegen, ['b', Kante, Richtung] Highway
SF.wegImSystem = function (sys, geo, x, y, zx, zy, v) {
  let best = Math.hypot(zx - x, zy - y) / v, bi = -1, bj = -1;
  const kn = geo.knoten, n = kn.length;
  for (let i = 0; i < n; i++) {
    const ti = Math.hypot(kn[i].x - x, kn[i].y - y) / v + 1;
    if (ti >= best) continue;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const t = ti + geo.zeit[i][j] + Math.hypot(kn[j].x - zx, kn[j].y - zy) / v;
      if (t < best) { best = t; bi = i; bj = j; }
    }
  }
  const weg = [];
  let ax = x, ay = y;
  if (bi >= 0) {
    const u = umDenStern(sys, x, y, kn[bi].x, kn[bi].y);
    if (u) weg.push(['p', u[0], u[1]]);
    weg.push(['p', kn[bi].x, kn[bi].y]);
    let k = bi;
    for (let schutz = 0; k !== bj && schutz < 40; schutz++) {
      const kante = geo.nach[k][bj], e = geo.kanten[kante], r = e.a === k ? 1 : -1;
      weg.push(['b', kante, r]);
      k = r > 0 ? e.b : e.a;
    }
    ax = kn[bj].x; ay = kn[bj].y;
  }
  const u = umDenStern(sys, ax, ay, zx, zy);
  if (u) weg.push(['p', u[0], u[1]]);
  weg.push(['p', zx, zy]);
  return weg;
};

// ---------- Wege zwischen Systemen ----------
// Für jedes Tor und jedes Zielsystem: Zeit bis zur Ankunft dort und an welchem Tor man ankommt.
// gefahr[sys] ≥ 0 verlängert die gefühlte Zeit in unsicheren Systemen, damit Händler sie meiden.
SF.torMatrix = function (w, geos, gefahr, v) {
  const tore = w.tore, nS = w.systeme.length;
  const zeit = tore.map(() => new Float64Array(nS).fill(Infinity));
  const ankunft = tore.map(() => new Int16Array(nS).fill(-1));
  const torIdx = new Map(tore.map((t, i) => [t.id, i]));
  const imSys = w.systeme.map(() => []);
  tore.forEach((t, i) => imSys[t.sys].push(i));
  const quer = new Map();
  for (const liste of imSys) for (const a of liste) for (const b of liste) if (a !== b) {
    const s = tore[a].sys;
    quer.set(a * 1000 + b, SF.zeitImSystem(geos[s], tore[a].x, tore[a].y, tore[b].x, tore[b].y, v) * (1 + (gefahr ? gefahr[s] : 0)));
  }
  // Bellman-Ford über die Tore; bei zwölf Systemen reichen wenige Runden
  for (let i = 0; i < tore.length; i++) { const p = torIdx.get(tore[i].ziel); zeit[i][tore[p].sys] = R.sprung; ankunft[i][tore[p].sys] = p; }
  for (let runde = 0; runde < nS; runde++) {
    let neu = false;
    for (let i = 0; i < tore.length; i++) {
      const p = torIdx.get(tore[i].ziel);
      for (const h of imSys[tore[p].sys]) {
        if (h === p) continue;
        const q = quer.get(p * 1000 + h);
        for (let z = 0; z < nS; z++) {
          const t = R.sprung + q + zeit[h][z];
          if (t < zeit[i][z] - 1e-9) { zeit[i][z] = t; ankunft[i][z] = ankunft[h][z]; neu = true; }
        }
      }
    }
    if (!neu) break;
  }
  return { zeit, ankunft, imSys };
};

// Sprünge zwischen allen Systemen (Breitensuche)
SF.sprungMatrix = function (w) {
  const n = w.systeme.length, nachbar = w.systeme.map(() => []);
  const sysVon = new Map(w.tore.map(t => [t.id, t.sys]));
  for (const t of w.tore) nachbar[t.sys].push(sysVon.get(t.ziel));
  return w.systeme.map((_, s) => {
    const d = new Array(n).fill(99); d[s] = 0;
    const reihe = [s];
    while (reihe.length) { const a = reihe.shift(); for (const b of nachbar[a]) if (d[b] > d[a] + 1) { d[b] = d[a] + 1; reihe.push(b); } }
    return d;
  });
};
})(globalThis.SF = globalThis.SF || {});
