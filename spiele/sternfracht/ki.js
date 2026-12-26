// Sternfracht – Köpfe der Schiffe im Alltag: Werksverkehr, freie Händler, Schürfer, Polizei auf Streife.
// denke(s) wird aufgerufen, wenn ein Schiff nichts mehr zu tun hat, und legt ihm einen neuen Plan hin.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER;
const Z = SF.Sim.prototype;

Z.denke = function (s) {
  if (s.auftrag && this.denkeSpieler) return this.denkeSpieler(s);
  switch (s.rolle) {
    case 'werk': return this.denkeWerk(s, this.st.get(s.heimat));
    case 'frei': return this.denkeFrei(s);
    case 'schuerf': return this.denkeSchuerf(s, this.st.get(s.heimat));
    case 'polizei': return this.denkePolizei(s);
    case 'flotte': return this.denkeFlotte ? this.denkeFlotte(s) : this.warteAnBord(s, 10);
    case 'pirat': return this.denkePirat ? this.denkePirat(s) : this.warteAnBord(s, 10);
    default: s.warte = 4;
  }
};
// Nichts zu tun: am Dock bleiben, sonst zur nächsten Station, an der man willkommen ist
Z.warteAnBord = function (s, sek) {
  if (s.dock) { s.warte = sek; return; }
  const st = this.naechsteStation(s);
  if (st) this.setzePlan(s, [['zu', st.id], ['warte', sek]]); else s.warte = sek;
};
Z.naechsteStation = function (s, filter) {
  let best = null, bd = Infinity;
  for (const radius of [0, 1, 3, 99]) {
    for (const st of this.w.stationen) {
      if (this.spruenge[s.sys][st.sys] > radius || st.bau || !this.darfDocken(s.firma, st) || (filter && !filter(st))) continue;
      const d = this.zeitVon(s.sys, s.x, s.y, st);
      if (d < bd) { bd = d; best = st; }
    }
    if (best) return best;
  }
  return null;
};

// ---------- Restladung loswerden ----------
// Rückgabe: true, wenn ein Plan gesetzt wurde
Z.loescheLadung = function (s, daheim, radius) {
  let viel = null;
  for (const g in s.ladung) if (!viel || s.ladung[g] > s.ladung[viel]) viel = g;
  if (!viel || s.ladung[viel] < 1) { s.ladung = {}; return false; }
  const n = Math.floor(s.ladung[viel]);
  if (daheim && daheim._L[viel] && daheim._L[viel].rein) {
    const platz = daheim._L[viel].kap - (daheim.lager[viel] || 0) - (daheim._kommt[viel] || 0);
    if (platz >= Math.min(n, 10)) { this.setzePlan(s, [['zu', daheim.id], ['verk', daheim.id, viel, Math.min(n, Math.floor(platz))]]); return true; }
  }
  const b = this.besterAbnehmer(s, viel, n, radius || 4) || this.besterAbnehmer(s, viel, n, 99);
  if (b) { this.setzePlan(s, [['zu', b.st.id], ['verk', b.st.id, viel, b.n]]); return true; }
  s.unverkauft = (s.unverkauft || 0) + 1;
  if (s.unverkauft > 12) { s.unverkauft = 0; s.ladung = {}; s.ek = {}; return false; }     // will keiner haben: über Bord
  this.warteAnBord(s, 12);
  return true;
};

// ---------- Werksverkehr ----------
// Holt für die eigene Station, was fehlt, und bringt weg, was sich stapelt. Dringendes zuerst, nicht das Lukrativste –
// deshalb bekommen Fabriken auch billige Güter wie Energie zuverlässig geliefert.
Z.denkeWerk = function (s, st) {
  if (!st) { s.rolle = 'frei'; s.heimat = 0; s.warte = 1; return; }
  if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, st, 4)) return;
  const T = D.SCHIFFE[s.typ], cap = T.laderaum, L = st._L, f100 = 100 / T.v;
  const tHeim = this.zeitVon(s.sys, s.x, s.y, st, T.v);
  let best = null, bw = 0.05;
  for (const g in L) {
    const l = L[g], da = st.lager[g] || 0, kommt = st._kommt[g] || 0, geht = st._geht[g] || 0;
    if (l.rein && (!l.raus || (da + kommt) / l.kap < 0.35)) {
      const f = (da + kommt) / l.kap;
      const brauch = l.kap * 0.7 - da - kommt;
      if (f < 0.42 && brauch >= Math.min(cap * 0.3, l.kap * 0.2)) {
        const dring = Math.pow(1 - f, 1.6) * 3.2 + (da / l.kap < 0.12 ? 1 : 0);
        for (const a of this.verk[g]) {
          if (a === st || !this.darfDocken(s.firma, a)) continue;
          const vor = (a.lager[g] || 0) - (a._geht[g] || 0), n = Math.floor(Math.min(cap, brauch, vor));
          if (n < Math.min(cap, brauch) * 0.35 || n < 5) continue;
          const zeit = this.zeitVon(s.sys, s.x, s.y, a, T.v) + this.reisezeit(a, st) * f100 + 10;
          const preis = this.preisKauf(a, g, n) / G[g].preis;
          const wert = dring * (n / cap * 0.5 + 0.5) - zeit / 110 - (preis - 1) * 0.9 + (a.firma === st.firma ? 0.25 : 0) - (this.gefahr ? this.gefahr[a.sys] * 0.5 : 0);
          if (wert > bw) { bw = wert; best = [['zu', a.id], ['kauf', a.id, g, n], ['zu', st.id], ['verk', st.id, g, n]]; }
        }
      }
    }
    if (l.raus && !(l.rein && (da - geht) / l.kap < 0.6)) {
      const f = (da - geht) / l.kap, n0 = Math.min(cap, da - geht);
      if (n0 >= Math.min(cap * 0.4, l.kap * 0.25) && f > 0.6) {
        const druck = Math.pow(f, 1.5) * 2.4;
        for (const b of this.abn[g]) {
          if (b === st || !this.darfDocken(s.firma, b)) continue;
          const platz = b._L[g].kap - (b.lager[g] || 0) - (b._kommt[g] || 0), n = Math.floor(Math.min(n0, platz));
          if (n < Math.min(cap, n0) * 0.35 || n < 5) continue;
          const preis = this.preisVerkauf(b, g, n) / G[g].preis;
          const zeit = tHeim + this.reisezeit(st, b) * f100 + 10;
          const wert = druck * (n / cap * 0.5 + 0.5) + (preis - 1) * 1.6 - zeit / 110 - (this.gefahr ? this.gefahr[b.sys] * 0.5 : 0);
          if (wert > bw) { bw = wert; best = [['zu', st.id], ['kauf', st.id, g, n], ['zu', b.id], ['verk', b.id, g, n]]; }
        }
      }
    }
  }
  if (best) this.setzePlan(s, best);
  else if (s.dock === st.id) s.warte = 6;
  else this.setzePlan(s, [['zu', st.id], ['warte', 4]]);
};

// ---------- Freie Händler ----------
// Ihre Zahl regelt sich über den Verdienst: Lohnt sich der Handel, kommen neue dazu, lohnt er sich nicht, geben welche auf.
// So bleibt für den Spieler immer ungefähr gleich viel zu verdienen, egal wie groß die Wirtschaft gerade ist.
Z.regleHaendler = function () {
  const w = this.w, frei = w.schiffe.filter(s => s.rolle === 'frei' && !s.tot);
  let verdienst = 0, platz = 0;
  for (const s of frei) { verdienst += s.gewinn - (s.gewinnAlt || 0); s.gewinnAlt = s.gewinn; platz += D.SCHIFFE[s.typ].laderaum; }
  const jeFrachter = platz ? verdienst / platz * 110 : 0;                     // je Minute, umgerechnet auf einen Frachter
  w.zaehler.fracht = w.zaehler.fracht === undefined ? jeFrachter : w.zaehler.fracht * 0.9 + jeFrachter * 0.1;
  const z = w.zaehler.fracht;
  if ((z > R.frachtSoll * 1.15 || frei.length < 12) && frei.length < 70) {
    const st = this.r.aus(w.stationen.filter(q => q.typ === 'handel' && !q.bau));
    if (st) {
      const typ = this.r.gewichtet(['kurier', 'frachter', 'grossfrachter'], t => ({ kurier: 2, frachter: 5, grossfrachter: 1.2 })[t]);
      const s = SF.neuesSchiff(w, typ, w.freie, 'frei', st.sys, st.x, st.y, this.r, { dock: st.id, warte: this.r.von(1, 8) });
      this.liegeplatz(s, st); s.px = s.x; s.py = s.y; this.sf.set(s.id, s);
    }
  } else if (z < R.frachtSoll * 0.8 && frei.length > 14) {
    // der mit dem schlechtesten Schnitt hört auf, sobald er leer am Dock liegt
    const kand = frei.filter(s => s.dock && !s.plan.length && this.ladungSumme(s) < 1).sort((a, b) => a.gewinn / (w.zeit - a.seit + 600) - b.gewinn / (w.zeit - b.seit + 600))[0];
    if (kand) { kand.tot = true; this._tote = true; }
  }
};
Z.denkeFrei = function (s) {
  if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, null, 4)) return;
  const T = D.SCHIFFE[s.typ];
  const l = this.geschaefte({ sys: s.sys, x: s.x, y: s.y, firma: s.firma, platz: T.laderaum, radius: 4, v: T.v, sicher: true }, 5);
  if (!l.length) return this.warteAnBord(s, 10);
  const a = l[Math.min(l.length - 1, Math.floor(this.r.z() * this.r.z() * 5))];      // meist das beste, manchmal ein anderes
  this.nimmGeschaeft(s, a, this.beiladung(s.firma, a, T.laderaum));
};
// Beiladung: Wer noch Platz hat, nimmt auf derselben Strecke mit, was sich sonst noch lohnt. Erst das macht große Schiffe rentabel.
Z.beiladung = function (firma, a, platz, geld) {
  const l = [], aus = [], von = a.a, nach = a.b;
  let rest = platz - a.n;
  if (rest < 10) return aus;
  if (von.firma === firma) geld = undefined; else if (geld !== undefined) geld -= a.n * a.ek * 1.04;
  for (const g of von._gibt) {
    const L = nach._L[g], q = G[g];
    if (g === a.g || !L || !L.rein) continue;
    const da = (von.lager[g] || 0) - (von._geht[g] || 0), frei = L.kap * 0.92 - (nach.lager[g] || 0) - (nach._kommt[g] || 0);
    if (da < 6 || frei < 6) continue;
    const ek = this.preisKauf(von, g, 0), vk = this.preisVerkauf(nach, g, 0);
    if (vk <= ek * 1.02) continue;
    const f = q.preis * q.spanne * (this.faktor(von, false) / von._L[g].kap + this.faktor(nach, true) / L.kap);
    l.push({ g, ek, vk, f, n: Math.min(da, frei, (vk - ek) / (2 * f)) });
  }
  l.sort((x, y) => (y.vk - y.ek) - (x.vk - x.ek));
  for (const x of l) {
    const n = Math.floor(Math.min(x.n, rest, geld === undefined ? 1e9 : geld / (x.ek * 1.04)));
    if (n < 5) continue;
    rest -= n; if (geld !== undefined) geld -= n * x.ek * 1.04;
    aus.push({ g: x.g, n, gewinn: n * (x.vk - x.ek) - n * n * x.f });
    if (aus.length >= 4 || rest < 6) break;
  }
  return aus;
};
// Bestes Geschäft samt Beiladung: { …Geschäft, plus: [{ g, n, gewinn }], summe, je } – je = Gewinn pro Minute
Z.bestesGeschaeft = function (o, max) {
  const l = this.geschaefte(o, 24);
  for (const a of l) {
    a.plus = this.beiladung(o.firma, a, o.platz, o.geld);
    a.summe = a.plus.reduce((q, x) => q + x.gewinn, a.gewinn);
    a.zeitGesamt = a.zeit + a.plus.reduce((q, x) => q + 1.6 + 2 * x.n / R.ladeTempo, 0);
    a.je = a.summe / a.zeitGesamt * 60;
    a.rang = a.je / (1 + a.gefahr * (o.sicher ? 1 : 0.3));
  }
  l.sort((x, y) => y.rang - x.rang);
  return max ? l.slice(0, max) : l;
};
Z.nimmGeschaeft = function (s, a, plus) {
  const alle = [[a.g, a.n]].concat((plus || a.plus || []).map(x => [x.g, x.n]));
  this.setzePlan(s, [['zu', a.a.id]].concat(alle.map(([g, n]) => ['kauf', a.a.id, g, n]), [['zu', a.b.id]], alle.map(([g, n]) => ['verk', a.b.id, g, n])));
};

// ---------- Schürfer ----------
Z.denkeSchuerf = function (s, st, nurGut, nurFeld, radius) {
  const T = D.SCHIFFE[s.typ];
  if (!st && s.rolle === 'schuerf') {
    // Heimat verloren: eine andere Station der Firma suchen, sonst auf eigene Rechnung schürfen
    const neu = this.w.stationen.find(q => q.firma === s.firma && !q.bau && D.STATIONEN[q.typ].schuerfer);
    if (neu) { s.heimat = neu.id; st = neu; }
  }
  if (this.ladungSumme(s) >= T.laderaum * 0.6 || (this.ladungSumme(s) > 0 && !s.dock && !s.abbau)) { s.abbau = 0; if (this.loescheLadung(s, st, 5)) return; }
  s.abbau = 0;
  let best = null, bw = 0, ab = st;
  // Werke lassen im Rohstofflager etwas Luft: sonst fände niemand, der auf eigene Rechnung schürft, einen Abnehmer
  const grenze = s._eigen ? 1.05 : 0.9;
  for (const f of this.w.felder) {
    if (nurFeld ? f.id !== nurFeld : nurGut && f.gut !== nurGut) continue;
    if (f.menge < T.laderaum) continue;
    const sp = this.spruenge[s.sys][f.sys];
    if (sp > (radius || 4) && !nurFeld) continue;
    let ziel = 1, wohin = st, lohn = 0;
    if (st) {
      const l = st._L[f.gut];
      if (!l || !l.rein) continue;
      const fuell = ((st.lager[f.gut] || 0) + (st._kommt[f.gut] || 0) + (st._holt ? st._holt[f.gut] || 0 : 0)) / l.kap;
      if (fuell > grenze) continue;
      ziel = 1.3 - fuell;
    }
    const voll = 0.4 + 0.6 * Math.min(1, f.menge / (f.max * 0.3));
    const hin = this.zeitVon(s.sys, s.x, s.y, f, T.v);
    let zeit = 0;
    if (st) zeit = hin + this.reisezeit(f, st) + 35;
    else {
      // Auf eigene Rechnung: Feld und Abnehmer zusammen aussuchen, denn erst der Verkauf bringt Geld
      for (const b of this.abn[f.gut]) {
        if (this.spruenge[f.sys][b.sys] > (radius || 4) || !this.darfDocken(s.firma, b)) continue;
        const n = Math.min(T.laderaum, b._L[f.gut].kap - (b.lager[f.gut] || 0) - (b._kommt[f.gut] || 0));
        if (n < T.laderaum * 0.45) continue;
        const z = hin + this.reisezeit(f, b) * (0.35 + 65 / T.v) + 40, p = this.preisVerkauf(b, f.gut, n) * n / z;
        if (p > lohn) { lohn = p; wohin = b; zeit = z; }
      }
      if (!lohn) continue;
    }
    const wert = (st ? ziel * G[f.gut].preis / zeit : lohn) * voll / (1 + (this.gefahr ? this.gefahr[f.sys] * 1.2 : 0)) * (s._eigen && !nurFeld && this.stSys[f.sys].some(q => q.typ === 'nest' && q.entdeckt && q.firma !== s.firma) ? 0.25 : 1);
    if (wert > bw) { bw = wert; best = f; ab = wohin; }
  }
  if (!best) return this.warteAnBord(s, 12);
  const w = this.r.z() * 6.28, d = Math.sqrt(this.r.z()) * best.r * 0.85;
  const plan = [['feld', best.id, Math.round(best.x + Math.cos(w) * d), Math.round(best.y + Math.sin(w) * d)], ['abbau', best.id]];
  // Lieferung gleich anmelden, damit nicht alle Schürfer dasselbe Lager füllen
  if (ab) plan.push(['zu', ab.id], ['verk', ab.id, best.gut, T.laderaum]);
  this.setzePlan(s, plan);
};

// ---------- Polizei ----------
Z.denkePolizei = function (s) {
  if (s.huelle < D.SCHIFFE[s.typ].huelle * 0.6) {
    const b = this.naechsteStation(s, st => st.typ === 'militaer' || st.firma === s.firma);
    if (b) { this.setzePlan(s, [['zu', b.id], ['warte', 6]]); return; }
  }
  const sys = this.w.systeme[s.revier !== undefined ? s.revier : s.sys], r = this.r;
  // Streife: Tore, Auffahrten, Stationen, Felder. Unsichere Ecken öfter.
  const punkte = [];
  for (const t of this.w.tore) if (t.sys === sys.id) punkte.push(t);
  for (const st of this.stSys[sys.id]) if (!st.bau) punkte.push(st);
  for (const f of this.w.felder) if (f.sys === sys.id) punkte.push(f, f);
  if (!punkte.length) { s.warte = 10; return; }
  const p = r.aus(punkte);
  if (p.typ && !p.bau && r.chance(0.25) && this.darfDocken(s.firma, p)) { this.setzePlan(s, [['zu', p.id], ['warte', r.von(5, 15)]]); return; }
  const w = r.z() * 6.28;
  this.setzePlan(s, [['ort', sys.id, Math.round(p.x + Math.cos(w) * 260), Math.round(p.y + Math.sin(w) * 260)], ['warte', r.von(3, 9)]]);
};
})(globalThis.SF = globalThis.SF || {});
