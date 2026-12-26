// Sternfracht – Galaxie-Generator: aus einem Startwort entsteht eine komplette, lauffähige Welt.
// Reihenfolge: Lage der Systeme → Tore → Aufgaben → Geometrie → Firmen → Stationen nach Bedarf → Schiffe.
// Der Bestand an Fabriken wird aus dem Verbrauch der Habitate, Werften und Stützpunkte zurückgerechnet,
// damit jede Zufallsgalaxie von Anfang an wirtschaftlich tragfähig ist.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN;

const abstandW = (a, b) => Math.abs(SF.normWinkel(a - b));

// ---------- 1. Lage ----------
function lagen(r, n) {
  const MIN = 14600, RAD = 29500;
  for (let versuch = 0; ; versuch++) {
    const p = [];
    for (let i = 0; i < n; i++) { const w = r.z() * 2 * Math.PI, d = RAD * Math.sqrt(r.z()); p.push({ x: Math.cos(w) * d, y: Math.sin(w) * d }); }
    let eng = 0;
    for (let runde = 0; runde < 260; runde++) {
      eng = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = p[j].x - p[i].x, dy = p[j].y - p[i].y, d = Math.hypot(dx, dy) || 1;
        if (d < MIN) { const f = (MIN - d) / d * 0.5; p[i].x -= dx * f; p[i].y -= dy * f; p[j].x += dx * f; p[j].y += dy * f; eng++; }
      }
      for (const q of p) { const d = Math.hypot(q.x, q.y); if (d > RAD) { q.x *= RAD / d; q.y *= RAD / d; } }
      if (!eng) break;
    }
    if (!eng || versuch > 30) return p.map(q => ({ x: Math.round(q.x), y: Math.round(q.y) }));
  }
}

// ---------- 2. Verbindungen (Tore) ----------
function verbindungen(r, p) {
  const n = p.length, paare = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const d = SF.abstand(p[i], p[j]);
    // kein drittes System darf im Weg liegen, sonst liefe die Linie auf der Karte durch es hindurch
    let frei = true;
    for (let k = 0; k < n && frei; k++) if (k !== i && k !== j && SF.streckenAbstand(p[k].x, p[k].y, p[i].x, p[i].y, p[j].x, p[j].y) < 7200) frei = false;
    paare.push({ a: i, b: j, d, frei });
  }
  paare.sort((x, y) => (x.frei === y.frei ? x.d - y.d : x.frei ? -1 : 1));
  const teil = p.map((_, i) => i), wurzel = i => { while (teil[i] !== i) i = teil[i]; return i; };
  const kanten = [], grad = new Array(n).fill(0);
  const winkel = (a, b) => Math.atan2(p[b].y - p[a].y, p[b].x - p[a].x);
  const engAn = (a, b) => kanten.some(k => (k.a === a || k.b === a) && abstandW(winkel(a, k.a === a ? k.b : k.a), winkel(a, b)) < 0.72);
  const nimm = q => { kanten.push({ a: q.a, b: q.b }); grad[q.a]++; grad[q.b]++; teil[wurzel(q.a)] = wurzel(q.b); q.weg = true; };
  for (const q of paare) if (wurzel(q.a) !== wurzel(q.b) && grad[q.a] < 4 && grad[q.b] < 4) nimm(q);
  for (const q of paare) if (wurzel(q.a) !== wurzel(q.b)) nimm(q);
  // ein paar Querverbindungen, bevorzugt dort, wo der bisherige Weg weit ist
  const spruenge = () => {
    const nb = p.map(() => []); for (const k of kanten) { nb[k.a].push(k.b); nb[k.b].push(k.a); }
    return p.map((_, s) => { const d = new Array(n).fill(99); d[s] = 0; const l = [s]; while (l.length) { const a = l.shift(); for (const b of nb[a]) if (d[b] > d[a] + 1) { d[b] = d[a] + 1; l.push(b); } } return d; });
  };
  const extra = r.ganz(4, 5);
  for (let e = 0; e < extra; e++) {
    const s = spruenge();
    const kand = paare.filter(q => !q.weg && q.frei && q.d < 24000 && grad[q.a] < 4 && grad[q.b] < 4 && s[q.a][q.b] > 2 && !engAn(q.a, q.b) && !engAn(q.b, q.a)
      && !kanten.some(k => kreuzt(p, q, k)));
    const q = r.gewichtet(kand, k => s[k.a][k.b] * s[k.a][k.b] * 20000 / k.d);
    if (!q) break;
    nimm(q);
  }
  return { kanten, spruenge: spruenge(), grad };
}
function kreuzt(p, q, k) {
  if (q.a === k.a || q.a === k.b || q.b === k.a || q.b === k.b) return false;
  const s = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  return s(p[q.a], p[q.b], p[k.a]) !== s(p[q.a], p[q.b], p[k.b]) && s(p[k.a], p[k.b], p[q.a]) !== s(p[k.a], p[k.b], p[q.b]);
}

// ---------- 3. Aufgaben verteilen ----------
function aufgaben(r, netz) {
  const { spruenge: s, grad } = netz, n = grad.length, art = new Array(n).fill(null);
  // drei Hauptstädte, möglichst weit auseinander und nicht in der Sackgasse
  let best = null, wert = -1;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) {
    const m = Math.min(s[a][b], s[b][c], s[a][c]);
    const x = m * 10 + s[a][b] + s[b][c] + s[a][c] + [a, b, c].reduce((q, i) => q + (grad[i] >= 2 ? 3 : 0), 0) + r.z() * 6;
    if (x > wert) { wert = x; best = [a, b, c]; }
  }
  for (const i of best) art[i] = 'kern';
  const rest = () => art.map((a, i) => a ? -1 : i).filter(i => i >= 0);
  const nahe = i => s[i].reduce((q, d) => q + (d ? 1 / d : 0), 0);
  const hub = rest().sort((a, b) => (grad[b] * 2 + nahe(b)) - (grad[a] * 2 + nahe(a)))[0];
  art[hub] = 'hub';
  // Wildnis an den Rand: wenige Tore, weit weg von den Hauptstädten
  const abseits = rest().sort((a, b) => (grad[a] * 2 - Math.min(...best.map(h => s[a][h]))) - (grad[b] * 2 - Math.min(...best.map(h => s[b][h]))));
  const wild = r.mische(['truemmer', 'loch']);
  art[abseits[0]] = wild[0]; art[abseits[1]] = wild[1];
  const beutel = r.mische(r.aus([['guertel', 'guertel', 'eis', 'eis', 'nebel', 'hell'], ['guertel', 'guertel', 'eis', 'nebel', 'nebel', 'hell'], ['guertel', 'eis', 'eis', 'nebel', 'nebel', 'hell']]));
  for (const i of rest()) art[i] = beutel.pop() || r.aus(['guertel', 'eis']);
  return { art, haupt: best, hub };
}

// ---------- 4. Geometrie eines Systems ----------
const STERNE = {
  gelb: { r: 430, licht: 1.0, name: 'Gelber Stern' }, orange: { r: 400, licht: 0.95, name: 'Oranger Stern' }, rot: { r: 350, licht: 0.8, name: 'Roter Zwerg' },
  weiss: { r: 360, licht: 1.05, name: 'Weißer Stern' }, blau: { r: 420, licht: 1.1, name: 'Blauer Stern' }, riese: { r: 700, licht: 1.5, name: 'Blauer Riese' }, loch: { r: 260, licht: 0.35, name: 'Schwarzes Loch' }
};
SF.STERNE = STERNE;

function torWinkel(winkel) {
  // zu dicht beieinander liegende Tore auseinanderschieben
  const w = winkel.slice();
  for (let i = 0; i < 40; i++) for (let a = 0; a < w.length; a++) for (let b = a + 1; b < w.length; b++) {
    const d = SF.normWinkel(w[b] - w[a]);
    if (Math.abs(d) < 0.75) { const f = (0.75 - Math.abs(d)) / 2 * (d < 0 ? -1 : 1); w[a] -= f; w[b] += f; }
  }
  return w;
}

function baueBahn(r, form, tore) {
  const knoten = [], kanten = [];
  const pol = (w, d) => ({ x: Math.round(Math.cos(w) * d), y: Math.round(Math.sin(w) * d) });
  const auf = tore.map(t => t.w).sort((a, b) => a - b);
  const kurve = (i, j) => {
    const A = knoten[i], B = knoten[j], wa = Math.atan2(A.y, A.x), dw = SF.normWinkel(Math.atan2(B.y, B.x) - wa);
    const d = (Math.hypot(A.x, A.y) + Math.hypot(B.x, B.y)) / 2 * (1 + Math.abs(dw) * 0.12), m = pol(wa + dw / 2, d);
    kanten.push({ a: i, b: j, cx: m.x, cy: m.y });
  };
  if (form === 'ring') {
    const RB = r.ganz(2600, 2850), w = auf.slice();
    // Lücken über 110° mit weiteren Auffahrten füllen
    for (let i = 0; i < 8; i++) {
      w.sort((a, b) => a - b);
      let gross = 0, wo = 0;
      for (let k = 0; k < w.length; k++) { const d = (k + 1 < w.length ? w[k + 1] : w[0] + 2 * Math.PI) - w[k]; if (d > gross) { gross = d; wo = k; } }
      if (gross < 1.95) break;
      w.push(SF.normWinkel(w[wo] + gross * r.von(0.42, 0.58)));
    }
    w.sort((a, b) => a - b);
    w.forEach(x => knoten.push(pol(x, RB)));
    for (let i = 0; i < w.length; i++) kanten.push({ a: i, b: (i + 1) % w.length, ring: 1 });
    for (const t of auf) {
      const i = w.reduce((b, x, k) => abstandW(x, t) < abstandW(w[b], t) ? k : b, 0), k = knoten.push(pol(t, 4080)) - 1;
      const m = pol(t + r.von(-0.05, 0.05), 3400);
      kanten.push({ a: i, b: k, cx: m.x, cy: m.y });
    }
  } else if (form === 'bogen') {
    // Kette von Tor zu Tor, die größte Lücke bleibt offen und bekommt nur eine Stichstrecke
    let gross = -1, start = 0;
    for (let k = 0; k < auf.length; k++) { const d = auf.length === 1 ? 2 * Math.PI : ((auf[(k + 1) % auf.length] - auf[k]) + 2 * Math.PI) % (2 * Math.PI); if (d > gross) { gross = d; start = (k + 1) % auf.length; } }
    let vor = -1, letzter = 0;
    for (let k = 0; k < auf.length; k++) {
      const t = auf[(start + k) % auf.length];
      const g = knoten.push(pol(t, 4080)) - 1;
      if (vor >= 0) {
        const wv = Math.atan2(knoten[vor].y, knoten[vor].x), dw = ((t - wv) + 2 * Math.PI) % (2 * Math.PI);
        if (dw > 2.6) {
          // weiter Bogen: zwei Zwischenauffahrten, damit die Kurve um den Stern herumführt
          const a = knoten.push(pol(wv + dw / 3, r.ganz(2300, 2700))) - 1, b = knoten.push(pol(wv + dw * 2 / 3, r.ganz(2300, 2700))) - 1;
          kurve(vor, a); kurve(a, b); kurve(b, g);
        } else { const m = knoten.push(pol(wv + dw / 2, r.ganz(2200, 2600))) - 1; kurve(vor, m); kurve(m, g); }
      }
      vor = g; letzter = t;
    }
    if (gross > 1.9) {
      const a = knoten.push(pol(letzter + Math.min(1.25, gross * 0.35), r.ganz(2300, 2700))) - 1; kurve(vor, a);
      if (gross > 4) { const b = knoten.push(pol(letzter + Math.min(2.7, gross * 0.62), r.ganz(2300, 2800))) - 1; kurve(a, b); }
    }
  }
  return { knoten, kanten };
}

// Freien Platz suchen: hindernisse [{x, y, r}], dazu Mindestabstand zur Mitte der Highways
function platzSuche(r, geo, hind, o) {
  const pkt = [];
  for (const k of geo.kanten) for (let i = 0; i < k.px.length; i++) pkt.push([k.px[i], k.py[i]]);
  for (let v = 0; v < 260; v++) {
    const eng = v < 120 ? 1 : v < 200 ? 0.75 : 0.5;
    const pos = o.vorschlag ? o.vorschlag(r) : null;
    const w = r.z() * 2 * Math.PI, d = r.von(o.von || 1200, o.bis || 4300);
    const x = pos ? pos.x : Math.cos(w) * d, y = pos ? pos.y : Math.sin(w) * d;
    if (Math.hypot(x, y) > (o.max || 4700)) continue;
    if (hind.some(h => Math.hypot(h.x - x, h.y - y) < (h.r + o.r) * eng)) continue;
    if (pkt.some(p => Math.hypot(p[0] - x, p[1] - y) < o.bahn * eng)) continue;
    return { x: Math.round(x), y: Math.round(y) };
  }
  return null;
}

function baueSystem(r, w, sys, tore) {
  const A = D.SYSTEMARTEN[sys.art], st = STERNE[sys.sonne.art];
  sys.bahn = baueBahn(r, A.bahn, tore);
  const geo = SF.bahnGeometrie(sys);
  const hind = [{ x: 0, y: 0, r: st.r + 350 }];
  for (const t of tore) hind.push({ x: t.tor.x, y: t.tor.y, r: 420 });
  for (const k of sys.bahn.knoten) hind.push({ x: k.x, y: k.y, r: 260 });
  if (A.guertel) sys.guertel = { r: r.ganz(3350, 3700), b: r.ganz(420, 620) };

  // Planeten
  const arten = { kern: ['terra', 'ozean', 'wueste', 'gas', 'fels'], hub: ['wueste', 'gas', 'ozean'], guertel: ['fels', 'lava'], eis: ['eis', 'eis', 'gas'], nebel: ['gas', 'fels'], hell: ['lava', 'wueste'], truemmer: ['fels', 'lava'], loch: [] }[sys.art];
  const wahl = sys.art === 'kern' ? ['terra'].concat(r.mische(arten.slice(1))) : r.mische(arten);
  const anz = r.ganz(A.planeten[0], A.planeten[1]);
  for (let i = 0; i < anz && i < wahl.length; i++) {
    const art = wahl[i], pr = art === 'gas' ? r.ganz(250, 330) : r.ganz(115, 190);
    const p = platzSuche(r, geo, hind, { r: pr + 160, bahn: pr + 230, von: 1300, bis: 4150 });
    if (!p) continue;
    sys.planeten.push({ name: sys.name + ' ' + ['I', 'II', 'III', 'IV', 'V'][sys.planeten.length], art, x: p.x, y: p.y, r: pr, saat: r.ganz(1, 1e6), ring: art === 'gas' ? r.chance(0.6) : r.chance(0.08) });
    hind.push({ x: p.x, y: p.y, r: pr + 120 });
  }

  // Rohstofffelder, abseits der Highways
  for (const [gut, menge, zahl] of A.felder) for (let i = 0; i < zahl; i++) {
    const fr = 330 + menge * 4;
    const auf = sys.guertel ? q => { const wi = q.z() * 2 * Math.PI, d = sys.guertel.r + q.von(-80, 80); return { x: Math.cos(wi) * d, y: Math.sin(wi) * d }; } : null;
    const p = platzSuche(r, geo, hind, { r: fr * 0.8, bahn: fr * 0.7 + 300, von: 1500, bis: 4250, vorschlag: auf })
      || platzSuche(r, geo, hind, { r: fr * 0.5, bahn: 380, von: 1400, bis: 4400 }) || { x: 0, y: 4300 };
    const m = Math.round(menge * 1000 * r.von(0.85, 1.2));
    const f = SF.neuesFeld(w, sys.id, gut, p.x, p.y, fr, m, r);
    hind.push({ x: f.x, y: f.y, r: f.r * 0.75 });
  }
}

const FELDNAMEN = { erz: ['Ader', 'Brocken', 'Halde', 'Riff'], eis: ['Scholle', 'Firnfeld', 'Eisbank', 'Splitterring'], gas: ['Schwaden', 'Schleier', 'Dunstbank', 'Fahne'], kristall: ['Funkelbank', 'Drusen', 'Glasgarten', 'Prismenfeld'] };
SF.neuesFeld = function (w, sysId, gut, x, y, fr, menge, r) {
  const n = w.felder.filter(f => f.sys === sysId).length;
  const f = { id: w.nid++, sys: sysId, gut, x: Math.round(x), y: Math.round(y), r: Math.round(fr), menge, max: menge, name: r.aus(FELDNAMEN[gut]) + ' ' + w.systeme[sysId].name + ' ' + 'ABCDEFGHIJ'[n % 10], saat: r.ganz(1, 1e6) };
  w.felder.push(f);
  return f;
};

// ---------- Bauplätze ----------
// Findet für eine Stationsart einen passenden, freien Ort im System. Wird auch im laufenden Spiel benutzt.
SF.findeBauplatz = function (w, sysId, typ, r, geo) {
  const sys = w.systeme[sysId];
  geo = geo || SF.bahnGeometrie(sys);
  const hind = SF.bauHindernisse(w, sysId);
  // Nester halten Abstand zu allen anderen, sonst lägen Werke dauernd in ihrer Schusslinie
  if (typ === 'nest') for (const s of w.stationen) if (s.sys === sysId) hind.push({ x: s.x, y: s.y, r: 1000 });
  if (typ !== 'nest') for (const s of w.stationen) if (s.sys === sysId && s.typ === 'nest') hind.push({ x: s.x, y: s.y, r: 850 });
  const kn = geo.knoten, planeten = sys.planeten, felder = w.felder.filter(f => f.sys === sysId);
  const um = (p, a, b) => q => { const wi = q.z() * 2 * Math.PI, d = q.von(a, b); return { x: p.x + Math.cos(wi) * d, y: p.y + Math.sin(wi) * d }; };
  const ansaetze = [];
  const nahAuffahrt = (a, b) => { if (kn.length) ansaetze.push(q => um(q.aus(kn), a, b)(q)); };
  if (typ === 'kraftwerk') ansaetze.push(q => um({ x: 0, y: 0 }, sys.sonne.r + 520, sys.sonne.r + 1300)(q));
  else if ((typ === 'habitat' || typ === 'farm') && planeten.length) ansaetze.push(q => { const p = q.aus(planeten); return um(p, p.r + 260, p.r + 620)(q); });
  else if (typ === 'nest') { if (felder.length) ansaetze.push(q => { const f = q.aus(felder); return um(f, f.r * 0.4, f.r + 500)(q); }); }
  else if (typ === 'huette' || typ === 'eiswerk' || typ === 'raffinerie' || typ === 'chips') {
    const roh = Object.keys(D.STATIONEN[typ].rein), pas = felder.filter(f => roh.includes(f.gut));
    if (pas.length && r.chance(0.6)) ansaetze.push(q => { const f = q.aus(pas); return um(f, f.r + 200, f.r + 900)(q); });
  }
  nahAuffahrt(380, 950); nahAuffahrt(380, 1500);
  ansaetze.push(null);
  for (const vorschlag of ansaetze) {
    const p = platzSuche(r, geo, hind, { r: 230, bahn: 250, von: 1300, bis: 4300, max: 4500, vorschlag });
    if (p) return p;
  }
  return null;
};
// Was einem Neubau im Weg steht (Radien so, dass Beschriftung und Verkehr Platz haben)
SF.bauHindernisse = function (w, sysId) {
  const sys = w.systeme[sysId];
  const hind = [{ x: 0, y: 0, r: sys.sonne.r + 60 }];
  for (const t of w.tore) if (t.sys === sysId) hind.push({ x: t.x, y: t.y, r: 260 });
  for (const k of sys.bahn.knoten) hind.push({ x: k.x, y: k.y, r: 120 });
  for (const p of sys.planeten) hind.push({ x: p.x, y: p.y, r: p.r + 30 });
  for (const s of w.stationen) if (s.sys === sysId) hind.push({ x: s.x, y: s.y, r: 230 });
  return hind;
};
SF.bauplatzFrei = function (w, sysId, x, y, geo) {
  if (Math.hypot(x, y) > 4600) return 'Zu weit draußen';
  for (const h of SF.bauHindernisse(w, sysId)) if (Math.hypot(h.x - x, h.y - y) < h.r + 200) return 'Zu dicht an einem anderen Objekt';
  geo = geo || SF.bahnGeometrie(w.systeme[sysId]);
  for (const k of geo.kanten) for (let i = 0; i < k.px.length; i++) if (Math.hypot(k.px[i] - x, k.py[i] - y) < 210) return 'Zu dicht am Highway';
  return null;
};

// ---------- 5. Firmen, Stationen, Schiffe ----------
const BRANCHE = { kraftwerk: ['energie'], eiswerk: ['agrar', 'montan'], huette: ['montan'], raffinerie: ['chemie', 'energie'], farm: ['agrar'], maschinen: ['technik', 'montan'], chips: ['technik'],
  pharma: ['chemie'], manufaktur: ['technik', 'handel'], waffenwerk: ['ruestung'], handel: ['handel'], werft: ['ruestung', 'handel'] };
SF.BRANCHE = BRANCHE;

SF.neueFirma = function (w, o) {
  const f = Object.assign({ id: w.firmen.length, name: '?', art: 'konzern', farbe: 0xffffff, konto: 0, heimat: 0, seit: w.zeit, tot: false, verlauf: [], stat: {} }, o);
  w.firmen.push(f);
  return f;
};

SF.neueStation = function (w, typ, firma, sysId, x, y, r, o) {
  const T = D.STATIONEN[typ];
  const benutzt = new Set(w.stationen.map(s => s.eigenname));
  const frei = D.NAMEN.stationen[typ].filter(n => !benutzt.has(n));
  let eigen = frei.length ? r.aus(frei) : r.aus(D.NAMEN.stationen[typ]) + ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII'][r.ganz(0, 5)];
  const s = Object.assign({ id: w.nid++, typ, name: eigen, eigenname: eigen, firma, sys: sysId, x, y, stufe: 1, abwehr: 0, huelle: T.huelle, schild: T.schild, lager: {}, ausl: 0.6, ein: 0, aus: 0, seit: w.zeit }, o || {});
  w.stationen.push(s);
  return s;
};

SF.neuesSchiff = function (w, typ, firma, rolle, sysId, x, y, r, o) {
  const T = D.SCHIFFE[typ];
  const topf = rolle === 'pirat' ? 'pirat' : T.rolle;
  let name = r.aus(D.NAMEN.schiffe[topf]);
  w.taufen = w.taufen || {};
  const k = w.taufen[name] = (w.taufen[name] || 0) + 1;
  if (k > 1) name += ' ' + (k < 12 ? ['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'][k] : k);
  const s = Object.assign({ id: w.nid++, typ, name, firma, rolle, sys: sysId, x, y, kurs: r.z() * 6.28, v: 0, huelle: T.huelle, schild: T.schild, ladung: {}, dock: 0, warte: 0, plan: [], ziel: null, weg: null,
    kapitaen: r.aus(D.NAMEN.vornamen) + ' ' + r.aus(D.NAMEN.nachnamen), fahrten: 0, gewinn: 0, seit: w.zeit, chronik: [] }, o || {});
  w.schiffe.push(s);
  return s;
};

// Stationsbestand aus dem Verbrauch zurückrechnen
function bestand(w, r) {
  const bed = {}, dazu = (g, n) => bed[g] = (bed[g] || 0) + n;
  for (const s of w.stationen) {
    const T = D.STATIONEN[s.typ];
    if (s.typ === 'habitat') for (const g in T.bedarf) dazu(g, T.bedarf[g] * s.einw * (w.systeme[s.sys]._m[g] || 1));
    else if (T.bedarf) for (const g in T.bedarf) dazu(g, T.bedarf[g]);
    else if (s.typ === 'werft') { dazu('metall', 13); dazu('bauteile', 5); dazu('elektronik', 2.4); dazu('waffen', 1.6); }
  }
  dazu('metall', 14); dazu('bauteile', 5);      // Baustellen
  const liste = [];
  for (const typ of ['waffenwerk', 'manufaktur', 'pharma', 'chips', 'maschinen', 'farm', 'raffinerie', 'huette', 'eiswerk', 'kraftwerk']) {
    const T = D.STATIONEN[typ], g = Object.keys(T.raus)[0], menge = bed[g] || 0;
    const licht = typ === 'kraftwerk' ? 1.05 : 1;
    const n = Math.max(2, Math.ceil(menge * 1.16 / (T.raus[g] * licht)));
    for (let i = 0; i < n; i++) liste.push(typ);
    for (const e in T.rein) dazu(e, T.rein[e] / T.raus[g] * menge);
  }
  return { liste, bed };
}

function neigung(w, sys, typ, spruenge, haupt) {
  const T = D.STATIONEN[typ], A = D.SYSTEMARTEN[sys.art], hier = w.stationen.filter(s => s.sys === sys.id), n = hier.length;
  if (n >= A.platz + 1) return -99;
  let p = 0;
  const roh = Object.keys(T.rein || {}).filter(g => D.GUETER[g].stufe === 0);
  for (const g of roh) {
    if (w.felder.some(f => f.sys === sys.id && f.gut === g)) p += 3.2;
    else if (w.felder.some(f => f.gut === g && spruenge[sys.id][f.sys] === 1)) p += 1.6;
  }
  if (typ === 'kraftwerk') p += (sys.sonne.licht * (sys._m.energie || 1) - 1) * 6 + 0.8;
  if (typ === 'farm') p += (sys.planeten.length ? 1 : 0) + ((sys._m.nahrung || 1) - 1) * 5 + (sys.art === 'kern' || sys.art === 'eis' ? 0.8 : 0);
  if (typ === 'maschinen' || typ === 'manufaktur') p += sys.art === 'kern' ? 1.2 : sys.art === 'hub' ? 1.6 : 0;
  if (typ === 'chips' || typ === 'pharma') p += ((sys._m.tueftler || 1) - 1) * 6;
  if (A.wild) p -= 5;
  p -= hier.filter(s => s.typ === typ).length * 1.8;
  p -= Math.pow(n / A.platz, 2) * 2.6;
  p -= Math.min(...haupt.map(h => spruenge[sys.id][h])) * 0.35;
  return p;
}
SF.neigung = neigung;

// ---------- Alles zusammen ----------
SF.baueGalaxie = function (saat, opt) {
  opt = opt || {};
  const r = new SF.Zufall(SF.hash('sternfracht/' + saat));
  const w = { version: D.VERSION, saat: String(saat), haerte: opt.haerte || 'normal', zeit: 0, nid: 1, rng: 0, systeme: [], tore: [], felder: [], stationen: [], schiffe: [], firmen: [], behaelter: [],
    bez: {}, fehden: {}, kriege: [], meldungen: [], fluesse: {}, markt: {}, werftreihe: [], auftraege: [], verbaende: [], taufen: {}, spieler: null, regie: {}, zaehler: {} };

  const p = lagen(r, R.systeme), netz = verbindungen(r, p), auf = aufgaben(r, netz);
  const namen = r.mische(D.NAMEN.systeme);
  const merkmale = r.mische(Object.keys(D.MERKMALE)), vergeben = new Set();
  p.forEach((q, i) => {
    const art = auf.art[i], A = D.SYSTEMARTEN[art];
    const stern = r.aus(A.sonne);
    let mk = merkmale.find(m => !vergeben.has(m) && D.MERKMALE[m].fuer.includes(art)) || r.aus(Object.keys(D.MERKMALE).filter(m => D.MERKMALE[m].fuer.includes(art)));
    vergeben.add(mk);
    w.systeme.push({ id: i, name: namen[i], art, x: q.x, y: q.y, besitzer: -1, sonne: { art: stern, r: Math.round(STERNE[stern].r * r.von(0.92, 1.1)), licht: STERNE[stern].licht }, planeten: [], merkmal: mk, _m: D.MERKMALE[mk], saat: r.ganz(1, 1e6), stoerung: {} });
  });

  // Tore: je Verbindung zwei, eines auf jeder Seite
  const seiten = w.systeme.map(() => []);
  for (const k of netz.kanten) { seiten[k.a].push({ zu: k.b }); seiten[k.b].push({ zu: k.a }); }
  w.systeme.forEach((s, i) => {
    const wi = torWinkel(seiten[i].map(t => Math.atan2(p[t.zu].y - p[i].y, p[t.zu].x - p[i].x)));
    seiten[i].forEach((t, k) => {
      t.w = SF.normWinkel(wi[k]);
      t.tor = { id: w.nid++, sys: i, x: Math.round(Math.cos(t.w) * 4600), y: Math.round(Math.sin(t.w) * 4600), zu: t.zu, ziel: 0 };
      w.tore.push(t.tor);
    });
  });
  for (const t of w.tore) t.ziel = w.tore.find(q => q.sys === t.zu && q.zu === t.sys).id;
  for (const s of w.systeme) baueSystem(r, w, s, seiten[s.id]);

  // Firmen
  const staatFarben = r.mische(D.FARBEN.staat), staatNamen = r.mische(D.NAMEN.staaten);
  const staaten = auf.haupt.map((h, i) => {
    const [lang, kurz] = staatNamen[i], S = w.systeme[h].name;
    return SF.neueFirma(w, { name: lang.replace('{S}', S), kurz: kurz.replace('{S}', S), art: 'staat', farbe: staatFarben[i], konto: r.ganz(420, 620) * 1000, heimat: h });
  });
  const branchen = ['energie', 'montan', 'montan', 'agrar', 'technik', 'technik', 'chemie', 'ruestung', 'handel'];
  const kFarben = r.mische(D.FARBEN.konzern), kNamen = {};
  for (const b in D.NAMEN.konzerne) kNamen[b] = r.mische(D.NAMEN.konzerne[b]);
  const konzerne = branchen.map((b, i) => SF.neueFirma(w, { name: kNamen[b].pop(), art: 'konzern', branche: b, farbe: kFarben[i % kFarben.length], konto: r.ganz(160, 280) * 1000, heimat: r.aus(auf.haupt.concat(auf.hub)) }));
  const frei = SF.neueFirma(w, { name: 'Freie Händler', art: 'frei', farbe: D.FARBEN.frei, konto: 600000, heimat: auf.hub });
  w.freie = frei.id;
  const pNamen = r.mische(D.NAMEN.piraten);
  const piraten = [0, 1].map(i => SF.neueFirma(w, { name: pNamen[i], art: 'piraten', farbe: D.FARBEN.pirat[i], konto: 60000, heimat: 0 }));

  // Hoheitsgebiete: jede Hauptstadt nimmt sich nahe Systeme, ein paar bleiben frei
  const regulaer = w.systeme.filter(s => !D.SYSTEMARTEN[s.art].wild && s.art !== 'kern' && s.art !== 'hub').map(s => s.id);
  staaten.forEach(st => { w.systeme[st.heimat].besitzer = st.id; });
  let offen = r.ganz(4, 5);
  for (let runde = 0; runde < 3 && offen > 0; runde++) for (const st of r.mische(staaten)) {
    if (offen <= 0) break;
    const kand = regulaer.filter(i => w.systeme[i].besitzer < 0).sort((a, b) => netz.spruenge[st.heimat][a] - netz.spruenge[st.heimat][b]);
    if (kand.length && netz.spruenge[st.heimat][kand[0]] <= 2) { w.systeme[kand[0]].besitzer = st.id; offen--; }
  }

  // Verbraucher zuerst: Habitate, Werften, Stützpunkte, Handelsposten
  const setze = (typ, firma, sysId, o) => { const q = SF.findeBauplatz(w, sysId, typ, r); return q ? SF.neueStation(w, typ, firma, sysId, q.x, q.y, r, o) : null; };
  const haendler = konzerne.find(k => k.branche === 'handel'), ruest = konzerne.find(k => k.branche === 'ruestung');
  for (const st of staaten) {
    const h = st.heimat;
    setze('militaer', st.id, h, { abwehr: 2 }); setze('werft', st.id, h, { abwehr: 1 });
    for (let i = 0; i < 2; i++) setze('habitat', st.id, h, { einw: r.von(1.3, 2.1), abwehr: 1 });
    setze('handel', r.chance(0.5) ? st.id : haendler.id, h);
    w.systeme.filter(s => s.besitzer === st.id && s.id !== h).forEach(s => { setze('habitat', st.id, s.id, { einw: r.von(0.6, 1.1), abwehr: 1 }); setze('militaer', st.id, s.id, { abwehr: 1 }); });
  }
  setze('handel', haendler.id, auf.hub, { stufe: 2 }); setze('handel', frei.id, auf.hub); setze('werft', ruest.id, auf.hub); setze('habitat', haendler.id, auf.hub, { einw: r.von(1.0, 1.5), abwehr: 1 });
  for (const s of w.systeme) if (s.besitzer < 0 && !D.SYSTEMARTEN[s.art].wild && s.id !== auf.hub) setze('habitat', haendler.id, s.id, { einw: r.von(0.4, 0.7) });

  // Piraten nisten in der Wildnis oder im Nebel
  const verstecke = w.systeme.filter(s => D.SYSTEMARTEN[s.art].wild || s.art === 'nebel').sort((a, b) => (D.SYSTEMARTEN[b.art].wild ? 1 : 0) - (D.SYSTEMARTEN[a.art].wild ? 1 : 0));
  piraten.forEach((pi, i) => { const s = verstecke[i % verstecke.length]; pi.heimat = s.id; setze('nest', pi.id, s.id, { abwehr: 1, entdeckt: false }); });

  // Fabriken nach Bedarf
  const { liste } = bestand(w, r);
  for (const typ of liste) {
    const sys = w.systeme.map(s => ({ s, p: neigung(w, s, typ, netz.spruenge, auf.haupt) + r.von(-0.7, 0.7) })).sort((a, b) => b.p - a.p)[0].s;
    const passend = konzerne.filter(k => BRANCHE[typ].includes(k.branche));
    const eigner = (typ === 'kraftwerk' || typ === 'farm') && sys.besitzer >= 0 && r.chance(0.35) ? w.firmen[sys.besitzer]
      : passend.sort((a, b) => w.stationen.filter(s => s.firma === a.id).length - w.stationen.filter(s => s.firma === b.id).length + r.von(-1, 1))[0];
    setze(typ, eigner.id, sys.id, { stufe: 1 });
  }

  // Lager halb füllen
  for (const s of w.stationen) {
    const L = SF.lagerplan(s, w);
    for (const g in L) s.lager[g] = Math.round(L[g].kap * r.von(0.3, 0.7));
    if (s.typ === 'nest') s.lager = { nahrung: 40, waffen: 10 };
  }

  // Schiffe
  const beiStation = (typ, s, rolle, o) => SF.neuesSchiff(w, typ, s.firma, rolle, s.sys, s.x, s.y, r, Object.assign({ heimat: s.id, dock: s.id, warte: r.von(0, 60) }, o));
  for (const s of w.stationen) {
    const T = D.STATIONEN[s.typ];
    for (const t of T.traeger) beiStation(t, s, 'werk');
    for (let i = 0; i < (T.schuerfer || 0); i++) beiStation('schuerfer', s, 'schuerf');
  }
  const posten = w.stationen.filter(s => s.typ === 'handel');
  for (let i = 0; i < 26; i++) { const s = r.aus(posten); beiStation(i % 6 === 0 ? 'grossfrachter' : i % 3 === 0 ? 'kurier' : 'frachter', s, 'frei', { firma: frei.id, heimat: 0 }); }
  for (const st of staaten) {
    for (const s of w.systeme.filter(q => q.besitzer === st.id)) {
      const b = w.stationen.find(q => q.sys === s.id && q.typ === 'militaer'); if (!b) continue;
      const n = s.id === st.heimat ? 3 : 2;
      for (let i = 0; i < n; i++) beiStation(i === 0 ? 'korvette' : 'jaeger', b, 'polizei', { revier: s.id });
    }
    const b = w.stationen.find(q => q.sys === st.heimat && q.typ === 'militaer');
    if (b) for (const t of ['zerstoerer', 'korvette', 'korvette', 'jaeger', 'jaeger']) beiStation(t, b, 'flotte');
  }
  for (const pi of piraten) { const n = w.stationen.find(q => q.firma === pi.id); if (n) for (const t of ['korvette', 'jaeger', 'jaeger']) beiStation(t, n, 'pirat'); }

  // Beziehungen
  const setzBez = (a, b, v) => { w.bez[Math.min(a, b) + '_' + Math.max(a, b)] = Math.round(v); };
  staaten.forEach((a, i) => staaten.forEach((b, j) => { if (i < j) setzBez(a.id, b.id, r.von(-35, 35)); }));

  for (const g of D.GUT_LISTE) w.markt[g] = { index: 1, verlauf: [], bedarf: 0, angebot: 0 };
  w.rng = r.s >>> 0;
  return w;
};

// Welche Güter eine Station führt: { gut: { kap, rein: ja/nein, raus: ja/nein, rate } }
SF.lagerplan = function (s, w) {
  const T = D.STATIONEN[s.typ], L = {}, st = s.stufe, min = R.lagerMinuten;
  // Baustellen nehmen etwas mehr an, als sie brauchen: sonst scheitert die letzte Lieferung an der Mindestmenge
  if (s.bau) { for (const g in s.bau.material) L[g] = { kap: Math.ceil(s.bau.material[g] * 1.12) + 12, rein: true, raus: false, rate: 0 }; return L; }
  if (T.rein) for (const g in T.rein) L[g] = { kap: Math.max(120, Math.round(T.rein[g] * st * min)), rein: true, raus: false, rate: T.rein[g] * st };
  if (T.raus) for (const g in T.raus) L[g] = { kap: Math.max(150, Math.round(T.raus[g] * st * min * 1.1)), rein: false, raus: true, rate: T.raus[g] * st };
  if (T.bedarf) { const f = s.typ === 'habitat' ? Math.max(0.3, s.einw) : 1; for (const g in T.bedarf) L[g] = { kap: Math.max(60, Math.round(T.bedarf[g] * f * min * 1.6)), rein: true, raus: false, rate: T.bedarf[g] * f }; }
  if (T.lager) for (const g in T.lager) L[g] = { kap: T.lager[g] * st, rein: true, raus: false, rate: T.lager[g] / 20 };
  if (T.handel) for (const g of D.GUT_LISTE) L[g] = { kap: Math.round(T.handel * st * (D.GUETER[g].stufe >= 2 ? 0.6 : 1)), rein: true, raus: true, rate: 0 };
  if (s.typ === 'nest') for (const g of D.GUT_LISTE) L[g] = { kap: 600, rein: false, raus: true, rate: 0 };
  return L;
};
})(globalThis.SF = globalThis.SF || {});
