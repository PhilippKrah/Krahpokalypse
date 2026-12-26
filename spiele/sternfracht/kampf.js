// Sternfracht – Kampf: Ziele finden, schießen, fliehen, Beute. Dazu Verbände (Piratenrotten, Kriegsflotten) und Piratenclans.
//
// Grundregeln: Auf dem Highway und am Dock ist man sicher, im freien Raum nicht. s.feind ist die Kennung des Gegners
// (Schiff oder Station); bei Frachtern ist es der, vor dem sie fliehen. Kämpfe sollen selten sein und etwas bedeuten:
// Piraten brechen ab, wenn die Ladung treibt oder die Polizei stärker ist, Frachter werfen lieber ab, als zu sterben.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme;
const Z = SF.Sim.prototype;

const kampfschiff = s => D.SCHIFFE[s.typ].rolle === 'kampf';
SF.kampfschiff = kampfschiff;
// Kleine Kaliber richten gegen Stationen wenig aus, dafür treffen große selten Jäger
const GEGEN_STATION = { jaeger: 0.25, korvette: 0.5, zerstoerer: 1 };
const GEGEN_JAEGER = { jaeger: 0.75, korvette: 0.6, zerstoerer: 0.3 };

// ---------- Stärke ----------
Z.kraftVon = function (liste) {
  let d = 0, h = 0;
  for (const s of liste) { const T = D.SCHIFFE[s.typ]; d += T.schaden / T.takt; h += s.huelle + s.schild; }
  return Math.sqrt(d * h);
};
const trefferquote = (s, z) => z.typ === 'jaeger' ? GEGEN_JAEGER[s.typ] || 0.4 : z.typ === 'kurier' ? 0.7 : 0.92;
// Aussichten eines Gefechts: über 1 heißt eher gewonnen. Rechnet anders als kraftVon mit, dass große Kaliber Jäger selten treffen.
Z.chancen = function (wir, sie) {
  const leben = l => l.reduce((n, s) => n + s.huelle + s.schild, 0);
  const wucht = (l, auf, hp) => l.reduce((n, s) => n + D.SCHIFFE[s.typ].schaden / D.SCHIFFE[s.typ].takt * auf.reduce((m, z) => m + trefferquote(s, z) * (z.huelle + z.schild), 0) / hp, 0);
  const a = leben(wir), b = leben(sie);
  return !a ? 0 : !b ? 99 : Math.sqrt(wucht(wir, sie, b) * a / Math.max(1e-6, wucht(sie, wir, a) * b));
};
// Dasselbe für ein Schiff des Spielers an Ort und Stelle: mit allen, die denselben Gegner haben, und mit den Geschützen in Reichweite
Z.stehtGut = function (s, z) {
  const nah = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y) < r, sie = this.gegnerNahe(s.firma, s.sys, z.x, z.y, 800);
  const wir = this.imSys[s.sys].filter(q => q === s || (!q.tot && !q.dock && !q.bahn && !q.rueckzug && !q.meidet && kampfschiff(q) && nah(q, s, 1000) && (q.firma === s.firma || (this.istFeind(q.firma, z.firma) && !this.istFeind(q.firma, s.firma)))));
  let c = this.chancen(wir, sie);
  for (const st of this.stSys[s.sys]) if (st.abwehr && nah(st, z, D.ABWEHR[st.abwehr].reichweite + 60)) c *= this.istFeind(st.firma, s.firma) ? 0.5 : this.istFeind(st.firma, z.firma) ? 1.35 : 1;
  return c;
};
Z.kraftStation = st => Math.sqrt(D.ABWEHR[st.abwehr].schaden * (st.huelle + st.schild));
Z.sicht = function (sysId, weit) { return weit * (D.SYSTEMARTEN[this.w.systeme[sysId].art].nebel ? 0.55 : 1); };
// Kampfschiffe, die firma feindlich gesinnt sind, im Umkreis eines Punkts
Z.gegnerNahe = function (firma, sysId, x, y, r) {
  return this.imSys[sysId].filter(s => !s.tot && !s.dock && !s.bahn && kampfschiff(s) && this.istFeind(firma, s.firma) && Math.hypot(s.x - x, s.y - y) < r);
};

// ---------- Takt ----------
Z.kampfSchritt = function (dt, takt) {
  const w = this.w, z = w.zeit, l = w.schiffe;
  for (let i = 0; i < l.length; i++) {
    const s = l[i];
    if (s.tot) continue;
    const T = D.SCHIFFE[s.typ];
    if (s.schild < T.schild && z - (s.treffer || -99) > 8) s.schild = Math.min(T.schild, s.schild + T.schild * 0.06 * dt * (w.systeme[s.sys]._m.schild || 1));
    if (s.lade > 0) s.lade -= dt;
    if (s.feind) {
      if (!(s.lade > 0) && !s.dock && !s.bahn) this.schiesse(s);
      if ((takt + s.id) % 10 === 0 && !s.meidet && !s.dock && !s.bahn && selbst(s)) { const g = this.sf.get(s.feind); if (g && !g.tot && g.sys === s.sys && kampfschiff(g) && this.stehtGut(s, g) < 0.55) this.meide(s, g); }       // es kippt: raus hier
    }
    else if ((takt + s.id) % 3 === 0 && T.rolle === 'kampf' && !s.dock && !s.bahn && !s.rueckzug) this.wache(s);
  }
  // Stationsgeschütze: ein Schuss je Sekunde
  const st = w.stationen;
  for (let i = 0; i < st.length; i++) if ((takt + i) % 4 === 0 && st[i].abwehr > 0 && !(st[i].bau && !st[i].bau.ausbau)) this.stationFeuert(st[i]);
  if (w.verbaende) for (let i = w.verbaende.length - 1; i >= 0; i--) { const v = w.verbaende[i]; if (v && (takt + v.id) % 4 === 0) this.verbandSchritt(v); }
  if (takt % 40 === 10 && w.behaelter.length) w.behaelter = w.behaelter.filter(b => b.bis > z);
};

// ---------- Ziele ----------
Z.wache = function (s) {
  // Begleitschiffe helfen ihrem Anführer
  if (s.folgt) { const f = this.sf.get(s.folgt); if (f && f.feind && f.sys === s.sys && !f.bahn && kampfschiff(f)) { this.greifeAn(s, f.feind); return; } }
  if (s.rolle === 'pirat') { if (s.verband) return; }                       // Rotten entscheiden gemeinsam
  else if (s.rolle === 'spieler' && s.auftrag && (s.auftrag.art === 'flieg' || s.auftrag.art === 'angriff' || s.auftrag.art === 'erobern' || s.auftrag.art === 'pluendern')) return;
  const eigen = s.rolle === 'spieler';
  const reich = this.sicht(s.sys, eigen ? 1300 : s.rolle === 'polizei' ? 1150 : 900);
  const heim = this.w.systeme[s.sys].besitzer === s.firma;
  let best = null, bw = 0;
  for (const z of this.imSys[s.sys]) {
    if (z.tot || z.dock || z.bahn || !this.istFeind(s.firma, z.firma)) continue;
    const k = kampfschiff(z);
    // Eigene Schiffe schießen von sich aus nur auf Piraten und auf alle, die gerade auf uns schießen
    if (eigen && this.w.firmen[z.firma].art !== 'piraten') { const o = z.feind && (this.sf.get(z.feind) || this.st.get(z.feind)); if (!o || o.firma !== s.firma) continue; }
    if (!k && !(heim && this.w.firmen[z.firma].art === 'spieler')) continue;     // Frachter lassen alle in Ruhe, außer sie gehören einem Gesuchten
    const d = Math.hypot(z.x - s.x, z.y - s.y);
    if (d > reich) continue;
    const wert = (k ? 2 : 1) * (z.feind === s.id ? 1.6 : 1) / (d + 220);
    if (wert > bw) { bw = wert; best = z; }
  }
  if (!best) return;
  // Allein gegen eine Rotte ist kein Mut, sondern Verschwendung: auf Verstärkung warten
  if ((s.rolle === 'polizei' || s.rolle === 'flotte') && !s.verband) {
    const sie = this.kraftVon(this.gegnerNahe(s.firma, s.sys, best.x, best.y, 700));
    const wir = this.kraftVon(this.imSys[s.sys].filter(q => q.firma === s.firma && !q.tot && !q.dock && !q.bahn && kampfschiff(q) && Math.hypot(q.x - s.x, q.y - s.y) < 900));
    if (wir < sie * 0.65) return;
  }
  // Eigene Schiffe auf Jagd oder Wache lassen sich nur auf Kämpfe ein, die zu gewinnen sind. Geleitschutz bleibt beim Schützling.
  if (eigen && this.stehtGut(s, best) < 0.9) { if (!s.folgt) this.meide(s, best); return; }
  this.greifeAn(s, best.id);
};
// Einer Übermacht ausweichen: zur nächsten Auffahrt, Station oder zum Tor. Wer jagt, sucht danach woanders weiter.
Z.meide = function (s, z) {
  const a = s.auftrag;
  if (a && a.art === 'jagd' && !a.schiff) { a.weg = [s.sys, Math.round(this.w.zeit) + 150]; this.denkeJagd(s, a, D.SCHIFFE[s.typ]); }
  s.meidet = 1; s.feind = z.id; s.flucht = null; s.ab = 0; s.form = 0; s.hinweis = 'Rotte zu stark, hält Abstand';
};
Z.greifeAn = function (s, id) {
  if (s.feind === id || s.tot) return;
  s.feind = id; s.anker = [Math.round(s.x), Math.round(s.y)]; s.ab = 0; s.form = 0;
};
Z.loseZiel = function (s) { s.feind = 0; s.ab = 0; s.weg = null; s.flucht = null; s.meidet = 0; };

// ---------- Flug im Kampf ----------
// true: Bewegung erledigt, false: weiter mit dem normalen Plan
Z.kampfFlug = function (s, dt) {
  const z = this.sf.get(s.feind) || this.st.get(s.feind), T = D.SCHIFFE[s.typ];
  if (T.rolle !== 'kampf' || s.meidet) return this.fliehe(s, z, dt);
  if (s.bahn) return false;
  const statt = z && !z.plan;
  if (!z || z.sys !== s.sys || z.tot || (!statt && (z.dock || z.bahn))) { this.loseZiel(s); return false; }
  if (s.anker && !s.verband && !(s.auftrag && s.auftrag.ziel === z.id) && Math.hypot(s.x - s.anker[0], s.y - s.anker[1]) > 2600) { this.loseZiel(s); return false; }
  if (s.dock) s.dock = 0;
  s.weg = null; s.warte = 0; s.sprung = null;
  const dx = z.x - s.x, dy = z.y - s.y, d = Math.hypot(dx, dy);
  if (s.typ === 'jaeger') {
    // Anflug, vorbei, abdrehen, neuer Anflug
    if (s.ab > 0) {
      s.ab -= dt;
      if (d > T.reichweite * 1.4) s.ab = 0;
      this.flieg(s, s.x + Math.cos(s.abW) * 400, s.y + Math.sin(s.abW) * 400, dt, 1, false);
    } else {
      if (d < (statt ? 190 : 80)) { s.ab = this.r.von(0.9, 1.7); s.abW = s.kurs + (this.r.chance(0.5) ? 1 : -1) * this.r.von(0.5, 1.3); }
      this.flieg(s, z.x, z.y, dt, 1, false);
    }
  } else if (s.typ === 'korvette') {
    // umkreisen
    const rr = T.reichweite * 0.6 + (statt ? 90 : 0), wi = Math.atan2(-dy, -dx) + (s.id % 2 ? 0.7 : -0.7);
    if (d > T.reichweite * 1.1 + (statt ? 90 : 0)) this.flieg(s, z.x, z.y, dt, 1, false);
    else this.flieg(s, z.x + Math.cos(wi) * rr, z.y + Math.sin(wi) * rr, dt, 1, false, T.v * 0.75);
  } else {
    const rr = T.reichweite * 0.72 + (statt ? 60 : 0);
    if (d > rr) this.flieg(s, z.x, z.y, dt, 1, false);
    else { const wi = Math.atan2(-dy, -dx) + 0.5; this.flieg(s, z.x + Math.cos(wi) * rr, z.y + Math.sin(wi) * rr, dt, 1, false, T.v * 0.35); }
  }
  return true;
};

// Frachter und Schürfer: zur nächsten Auffahrt, Station oder zum Tor, möglichst nicht am Verfolger vorbei
Z.fliehe = function (s, z, dt) {
  if (s.bahn || s.dock || !z || z.sys !== s.sys || z.tot || Math.hypot(z.x - s.x, z.y - s.y) > 1900 || (z.feind !== s.id && !s.meidet && this.w.zeit - (s.treffer || 0) > 4)) { s.feind = 0; s.flucht = null; s.weg = null; s.meidet = 0; return false; }
  const T = D.SCHIFFE[s.typ];
  if (!s.flucht) {
    // Bergbau unterbrechen: nach der Flucht erst wieder zum Feld zurück
    if (s.plan[0] && s.plan[0][0] === 'abbau') s.plan.unshift(['feld', s.plan[0][1], Math.round(s.x), Math.round(s.y)]);
    s.abbau = 0; s.warte = 0; s.sprung = null;
    const wz = Math.atan2(z.y - s.y, z.x - s.x);
    let best = null, bw = Infinity;
    const pruefe = (art, id, x, y, malus) => {
      const d = Math.hypot(x - s.x, y - s.y), quer = Math.abs(SF.normWinkel(Math.atan2(y - s.y, x - s.x) - wz));
      const p = d + malus + (quer < 0.8 && d > 200 ? 700 : 0);
      if (p < bw) { bw = p; best = { art, id, x, y }; }
    };
    const geo = this.geo[s.sys], st = this.w.systeme[s.sys].stoerung;
    geo.knoten.forEach((k, i) => { if (geo.kanten.some((e, n) => (e.a === i || e.b === i) && !st[n])) pruefe('bahn', i, k.x, k.y, 0); });
    for (const q of this.stSys[s.sys]) if (this.darfDocken(s.firma, q)) pruefe('station', q.id, q.x, q.y, q.abwehr ? 60 : 200);
    for (const t of this.w.tore) if (t.sys === s.sys) pruefe('tor', t.id, t.x, t.y, 150);
    if (!best) return false;
    s.flucht = best; s.weg = null;
  }
  const f = s.flucht;
  // Treffer im Triebwerk: Wer gerade beschossen wird, kommt kaum vom Fleck
  if (!this.flieg(s, f.x, f.y, dt, f.art === 'station' ? 130 : 110, false, T.v * (this.w.zeit - (s.treffer || -99) < 2.5 ? 0.62 : 1.12))) return true;
  s.flucht = null; s.feind = 0; s.weg = null; s.meidet = 0;
  if (f.art === 'station') { const st = this.st.get(f.id); if (st) { s.ziel = null; this.docke(s, st); s.warte += 9; } }
  else if (f.art === 'bahn') {
    // ein Stück mitfahren, danach neu planen
    const geo = this.geo[s.sys], st = this.w.systeme[s.sys].stoerung, moegl = [];
    geo.kanten.forEach((e, n) => { if (!st[n] && (e.a === f.id || e.b === f.id)) moegl.push(['b', n, e.a === f.id ? 1 : -1]); });
    if (moegl.length) { if (!s.ziel) s.ziel = { sys: s.sys, x: s.x, y: s.y, rad: 4000 }; s.weg = [this.r.aus(moegl), ['x']]; s.bp = 0; }
  } else {
    const t = this.tore.get(f.id), a = this.tore.get(t.ziel);
    if (!s.ziel) s.ziel = { sys: a.sys, x: a.x * 0.85, y: a.y * 0.85, rad: 200 };
    s.weg = [['t', t.id]];
  }
  return true;
};

// ---------- Schießen und treffen ----------
Z.schiesse = function (s) {
  const T = D.SCHIFFE[s.typ], z = this.sf.get(s.feind) || this.st.get(s.feind);
  if (!z || z.sys !== s.sys || z.tot) return;
  const statt = !z.plan;
  if (!statt && (z.dock || z.bahn)) return;
  const dx = z.x - s.x, dy = z.y - s.y, d = Math.hypot(dx, dy);
  if (d > T.reichweite + (statt ? 110 : 0)) return;
  if (s.typ === 'jaeger' && Math.abs(SF.normWinkel(Math.atan2(dy, dx) - s.kurs)) > 0.75) return;
  s.lade = T.takt;
  const trifft = statt || this.r.chance(z.typ === 'jaeger' ? GEGEN_JAEGER[s.typ] || 0.4 : z.typ === 'kurier' ? 0.7 : 0.92);
  if (this.effekteAn) this.fx.push({ art: 'schuss', sys: s.sys, von: s.id, auf: z.id, x: s.x, y: s.y, x2: z.x, y2: z.y, stark: T.schaden, trifft, firma: s.firma });
  if (!trifft) return;
  if (statt) this.treffeStation(z, T.schaden * (GEGEN_STATION[s.typ] || 0.1), s);
  else this.treffe(z, T.schaden * this.r.von(0.8, 1.2), s);
};
Z.stationFeuert = function (st) {
  const A = D.ABWEHR[st.abwehr], F = this.w.firmen;
  let ziel = null, bd = this.sicht(st.sys, A.reichweite) + (D.SYSTEMARTEN[this.w.systeme[st.sys].art].nebel ? 200 : 0);
  for (const s of this.imSys[st.sys]) {
    if (s.tot || s.dock || s.bahn || !this.istFeind(st.firma, s.firma)) continue;
    // Frachter lassen Geschütze durch, außer die Firma des Spielers wird gesucht. Nester verraten sich nicht wegen eines Frachters.
    if (!kampfschiff(s) && (F[s.firma].art !== 'spieler' || st.typ === 'nest')) continue;
    const d = Math.hypot(s.x - st.x, s.y - st.y) - (s.feind === st.id ? 200 : 0);
    if (d < bd) { bd = d; ziel = s; }
  }
  if (!ziel) return;
  const trifft = this.r.chance(ziel.typ === 'jaeger' ? 0.4 : 0.85);
  if (this.effekteAn) this.fx.push({ art: 'schuss', sys: st.sys, von: st.id, auf: ziel.id, x: st.x, y: st.y, x2: ziel.x, y2: ziel.y, stark: A.schaden, trifft, firma: st.firma });
  if (trifft) this.treffe(ziel, A.schaden * this.r.von(0.8, 1.2), st);
};

// Entscheidet dieses Schiff des Spielers selbst, ob es kämpft? Wer einen klaren Befehl hat, führt ihn aus.
const selbst = s => s.rolle === 'spieler' && kampfschiff(s) && !s.folgt && !(s.auftrag && ['flieg', 'angriff', 'erobern', 'pluendern', 'begleiten'].includes(s.auftrag.art));
// von: Schiff oder Station, von der der Schuss kam
Z.treffe = function (z, n, von) {
  const T = D.SCHIFFE[z.typ], zeit = this.w.zeit, frisch = zeit - (z.treffer || -99) > 25;
  z.treffer = zeit;
  if (z.schild > 0) { const a = Math.min(z.schild, n); z.schild -= a; n -= a; }
  z.huelle -= n;
  if (z.huelle <= 0) { this.zerstoere(z, von); return; }
  if (frisch) this.ueberfallen(z, von);
  if (T.rolle !== 'kampf') {
    if (!z.feind) z.feind = von.id;
    if (z.huelle < T.huelle * 0.5 && !z.geworfen && von.plan && this.ladungSumme(z) >= 3) {
      z.geworfen = zeit;
      if (!z.stur && this.r.chance(0.8)) this.wirfAb(z, this.r.von(0.6, 0.95), von);
    }
  } else {
    if (!z.feind && von.plan) { if (selbst(z)) this.wache(z); else this.greifeAn(z, von.id); }
    if (z.huelle < T.huelle * (z.rolle === 'spieler' ? 0.4 : 0.3) && !z.rueckzug && !z.stur && !(z.auftrag && z.auftrag.art === 'erobern' && z.huelle > T.huelle * 0.15)) this.ziehZurueck(z);
  }
};
// Erster Treffer nach längerer Ruhe: Umfeld reagiert
Z.ueberfallen = function (z, von) {
  const w = this.w, F = w.firmen;
  if (!this.istFeind(z.firma, von.firma)) this.fehde(z.firma, von.firma, 240);
  if (this.nachAngriff) this.nachAngriff(z, von);                          // Folgen für den Ruf, Meldungen für den Spieler
  if (!von.plan) return;                                                    // Stationen rufen niemanden
  if (F[von.firma].art === 'piraten' && F[z.firma].art !== 'piraten') this.vorfall(z.sys, 0.8);
  // Geleitschutz und Verband springen ein
  for (const s of this.imSys[z.sys]) if (s !== z && !s.tot && !s.feind && !s.dock && kampfschiff(s) && !s.rueckzug && ((s.folgt && (s.folgt === z.id || s.folgt === z.folgt)) || (z.verband && s.verband === z.verband))) this.greifeAn(s, von.id);
  this.notruf(z, von);
};
Z.notruf = function (z, von) {
  const w = this.w, besitzer = w.systeme[z.sys].besitzer;
  // Wer im eigenen Hoheitsgebiet Unbeteiligte beschießt, bekommt es mit der Polizei zu tun
  if (besitzer >= 0 && besitzer !== von.firma && w.firmen[von.firma].art === 'spieler' && w.firmen[z.firma].art !== 'piraten' && !this.istFeind(besitzer, von.firma) && !w.kriege.some(k => k.a === z.firma || k.b === z.firma)) this.fehde(besitzer, von.firma, 300);
  for (const s of this.imSys[z.sys]) {
    if (s.tot || s.feind || s.rueckzug || s.verband || s.bahn && s.plan.length === 1 || !kampfschiff(s)) continue;
    if (s.rolle !== 'polizei' && s.rolle !== 'flotte' && !(s.auftrag && s.auftrag.art === 'bewachen')) continue;
    if (!this.istFeind(s.firma, von.firma) || this.istFeind(s.firma, z.firma)) continue;
    this.setzePlan(s, [['ort', z.sys, Math.round(z.x), Math.round(z.y)], ['warte', 2]]);
    s.warte = Math.min(s.warte, 0.6);
  }
};
Z.ziehZurueck = function (s) {
  s.rueckzug = 1; s.feind = 0; s.ab = 0; s.folgt = 0; s.form = 0; s.gruppeV = 0;
  if (s.verband) this.verlasse(s);
  const st = this.naechsteStation(s, s.rolle === 'pirat' ? null : q => !q.verkauf);
  if (st) this.setzePlan(s, [['zu', st.id], ['warte', 4]]); else this.loeschePlan(s);
};

Z.wirfAb = function (s, anteil, von) {
  const w = this.w;
  for (const g in s.ladung) {
    const n = Math.floor(s.ladung[g] * anteil);
    if (n < 2) continue;
    s.ladung[g] -= n; if (s.ladung[g] < 0.5) delete s.ladung[g];
    if (s.ek && s.ek[g]) s.ek[g] *= 1 - anteil;
    this.treibgut(s.sys, s.x, s.y, g, n, s.firma);
  }
  if (this.effekteAn) this.fx.push({ art: 'abwurf', sys: s.sys, x: s.x, y: s.y });
  this.loeschePlan(s);
  if (this.nachAbwurf) this.nachAbwurf(s, von);
};
Z.treibgut = function (sysId, x, y, g, n, beute, dauer) {
  const w = this.w, w1 = this.r.z() * 6.28, d = this.r.von(20, 110);
  if (w.behaelter.length > 90) w.behaelter.shift();
  const b = { id: w.nid++, sys: sysId, x: Math.round(x + Math.cos(w1) * d), y: Math.round(y + Math.sin(w1) * d), gut: g, menge: Math.round(n), bis: Math.round(w.zeit + (dauer || 480)) };
  if (beute !== undefined) b.beute = beute;
  w.behaelter.push(b);
  return b;
};

Z.zerstoere = function (z, von) {
  const w = this.w, T = D.SCHIFFE[z.typ], F = w.firmen, f = F[z.firma], g = F[von.firma];
  z.tot = true; this._tote = true;
  this.loeschePlan(z);
  for (const q in z.ladung) { const n = z.ladung[q] * this.r.von(0.5, 0.8); if (n >= 2) this.treibgut(z.sys, z.x, z.y, q, n, z.firma); }
  if (this.effekteAn) this.fx.push({ art: 'explosion', sys: z.sys, x: z.x, y: z.y, gross: T.laenge, firma: z.firma });
  this.vorfall(z.sys, 1.2);
  w.zaehler.zerstoert = (w.zaehler.zerstoert || 0) + 1;
  if (von.plan) { von.siege = (von.siege || 0) + 1; this.chronik(von, `Zerstört: „${z.name}“ (${T.name}, ${f.kurz || f.name})`); }
  if (f.art === 'piraten') f.macht = Math.max(0, (f.macht || 1) - T.preis / 110000);
  for (const k of w.kriege) if ((k.a === z.firma && k.b === von.firma) || (k.b === z.firma && k.a === von.firma)) k.verluste[z.firma] = (k.verluste[z.firma] || 0) + T.preis;
  const eigen = f.art === 'spieler' || g.art === 'spieler';
  if (this.nachZerstoerung) this.nachZerstoerung(z, von);
  if (!eigen) this.melde('kampf', f.art === 'piraten' ? `${w.systeme[z.sys].name}: ${g.kurz || g.name} zerstört „${z.name}“ (${f.name}).` : `${w.systeme[z.sys].name}: „${z.name}“ (${f.kurz || f.name}) zerstört. Täter: ${g.kurz || g.name}.`, { sys: z.sys, x: Math.round(z.x), y: Math.round(z.y), rang: T.preis >= 100000 ? 1 : 0 });
};

// ---------- Stationen unter Beschuss ----------
Z.treffeStation = function (st, n, von) {
  const T = D.STATIONEN[st.typ], w = this.w, zeit = w.zeit;
  const frisch = zeit - (st.treffer || -999) > 45;
  st.treffer = zeit;
  if (!this.istFeind(st.firma, von.firma)) this.fehde(st.firma, von.firma, 600);
  if (frisch) this.stationAngegriffen(st, von);
  if (st.schild > 0) { const a = Math.min(st.schild, n); st.schild -= a; n -= a; }
  st.huelle -= n;
  const v = von.verband ? w.verbaende.find(q => q.id === von.verband) : null;
  const zweck = v ? v.zweck : von.auftrag ? von.auftrag.art : this.anfuehrerZweck(von);
  if (zweck === 'pluendern') {
    st.huelle = Math.max(st.huelle, T.huelle * 0.3);
    if (st.huelle < T.huelle * 0.55 && zeit - (st.gepluendert || -9999) > 300) { st.gepluendert = zeit; this.pluendere(st, von); if (v) { v.phase = 'beute'; v.bis = zeit + 60; } }
  } else if (zweck === 'erobern') {
    st.huelle = Math.max(st.huelle, T.huelle * 0.05);
    if (st.huelle < T.huelle * 0.25) {
      const k = st.kaper;
      if (!k || k.f !== von.firma || zeit - k.t > 6) st.kaper = { f: von.firma, seit: zeit, t: zeit };
      else { k.t = zeit; if (zeit - k.seit > 20 && this.imSys[st.sys].some(s => s.firma === von.firma && s.typ === 'zerstoerer' && !s.tot && Math.hypot(s.x - st.x, s.y - st.y) < 1100)) this.erobere(st, von.firma); }
    }
  } else if (st.huelle <= 0) this.zerstoereStation(st, von);
};
Z.anfuehrerZweck = function (s) { const f = s.folgt && this.sf.get(s.folgt); return f && f.auftrag ? f.auftrag.art : ''; };
Z.stationAngegriffen = function (st, von) {
  const w = this.w, F = w.firmen;
  this.vorfall(st.sys, 1);
  if (this.nachStationsangriff) this.nachStationsangriff(st, von);
  this.notruf({ sys: st.sys, x: st.x + (von.x - st.x) * 0.7, y: st.y + (von.y - st.y) * 0.7, firma: st.firma }, von);
  if (F[von.firma].art !== 'spieler' && F[st.firma].art !== 'spieler' && F[von.firma].art === 'piraten') this.melde('kampf', `Überfall auf ${this.stName(st)} in ${w.systeme[st.sys].name}. Täter: ${F[von.firma].name}.`, { sys: st.sys, ref: st.id, rang: 1 });
};
Z.pluendere = function (st, von) {
  const w = this.w;
  let wert = 0;
  for (const g of Object.keys(st.lager).sort((a, b) => st.lager[b] * G[b].preis - st.lager[a] * G[a].preis).slice(0, 4)) {
    const n = Math.min(120, st.lager[g] * this.r.von(0.25, 0.45));
    if (n < 5) continue;
    st.lager[g] -= n; wert += n * G[g].preis;
    const teile = Math.ceil(n / 45);
    for (let i = 0; i < teile; i++) { const wi = Math.atan2(von.y - st.y, von.x - st.x) + this.r.von(-0.7, 0.7); this.treibgut(st.sys, st.x + Math.cos(wi) * 260, st.y + Math.sin(wi) * 260, g, n / teile, st.firma); }
  }
  for (const s of this.imSys[st.sys]) if (s.feind === st.id && s.rolle === 'spieler') this.loseZiel(s);
  this.melde('kampf', `${this.stName(st)} in ${w.systeme[st.sys].name} wird geplündert. Schaden: ${SF.geld(wert)}.`, { sys: st.sys, ref: st.id, rang: 1, eigen: w.firmen[st.firma].art === 'spieler' });
};
Z.erobere = function (st, firma) {
  const w = this.w, F = w.firmen, alt = F[st.firma], neu = F[firma], T = D.STATIONEN[st.typ];
  st.kaper = null; st.huelle = T.huelle * 0.3; st.schild = 0; st.abwehr = Math.max(0, st.abwehr - 1); st.verkauf = null;
  if (st.typ === 'nest') st.entdeckt = true;
  this.wechsleBesitzer(st, firma, { erobert: true });
  // Alle, die noch auf die Station schießen, hören auf
  for (const s of w.schiffe) if (s.feind === st.id) this.loseZiel(s);
  this.melde('krieg', `${this.stName(st)} in ${w.systeme[st.sys].name} erobert. Neuer Herr: ${neu.kurz || neu.name}, bisher ${alt.kurz || alt.name}.`, { sys: st.sys, ref: st.id, rang: neu.art === 'spieler' || alt.art === 'spieler' || st.typ === 'militaer' ? 2 : 1, eigen: neu.art === 'spieler' || alt.art === 'spieler' });
  if (this.nachEroberung) this.nachEroberung(st, alt, neu);
  // Fällt der Stützpunkt, ergeben sich die Städte und Staatsbetriebe des Verlierers im selben System
  if (alt.art === 'staat' && neu.art === 'staat' && st.typ === 'militaer') for (const q of this.stSys[st.sys].slice()) if (q.firma === alt.id) this.wechsleBesitzer(q, firma);
};
Z.zerstoereStation = function (st, von) {
  const w = this.w, F = w.firmen, alt = F[st.firma];
  for (const g in st.lager) if (st.lager[g] > 20 && this.r.chance(0.6)) { const wi = this.r.z() * 6.28; this.treibgut(st.sys, st.x + Math.cos(wi) * 150, st.y + Math.sin(wi) * 150, g, Math.min(90, st.lager[g] * 0.3), st.firma, 700); }
  if (this.effekteAn) this.fx.push({ art: 'explosion', sys: st.sys, x: st.x, y: st.y, gross: 420, firma: st.firma });
  this.melde('kampf', st.typ === 'nest' ? `Das Piratennest „${st.name}“ (${alt.name}) in ${w.systeme[st.sys].name} ist ausgeräuchert.` : `${this.stName(st)} in ${w.systeme[st.sys].name} ist zerstört.`, { sys: st.sys, x: st.x, y: st.y, rang: 2, eigen: alt.art === 'spieler' });
  if (this.nachStationsende) this.nachStationsende(st, von);
  // Was noch angedockt ist, kommt gerade noch raus
  for (const s of w.schiffe) if (s.dock === st.id) { s.dock = 0; s.warte = 0.5; }
  this.entferneStation(st);
  for (const s of w.schiffe) if (s.feind === st.id) this.loseZiel(s);
};

// ---------- Verbände ----------
// Eine Gruppe mit Anführer und gemeinsamem Vorhaben. art/zweck: raub, pluendern, erobern, razzia, abwehr
Z.bildeVerband = function (firma, leute, o) {
  const w = this.w;
  w.verbaende = w.verbaende || [];
  const v = Object.assign({ id: w.nid++, firma, zweck: 'raub', phase: 'anfahrt', seit: w.zeit, leute: leute.map(s => s.id), leiter: 0, start: this.kraftVon(leute) }, o);
  for (const s of leute) { s.verband = v.id; s.feind = 0; }
  w.verbaende.push(v);
  this.formiere(v);
  return v;
};
Z.leuteVon = function (v) { return v.leute.map(i => this.sf.get(i)).filter(s => s && !s.tot && s.verband === v.id); };
// Reihenfolge herstellen: vorn der Größte, die anderen im Keil dahinter, Tempo nach dem Langsamsten
Z.formiere = function (v) {
  const l = this.leuteVon(v).sort((a, b) => D.SCHIFFE[b.typ].preis - D.SCHIFFE[a.typ].preis || a.id - b.id);
  if (!l.length) return null;
  v.leiter = l[0].id;
  const tempo = Math.min(...l.map(s => D.SCHIFFE[s.typ].v));
  l.forEach((s, i) => { s.folgt = i ? v.leiter : 0; s.platz = i; s.form = 0; s.gruppeV = i ? 0 : tempo; });
  return l[0];
};
Z.verlasse = function (s) {
  const v = (this.w.verbaende || []).find(q => q.id === s.verband);
  s.verband = 0; s.folgt = 0; s.form = 0; s.gruppeV = 0;
  if (v) { v.leute = v.leute.filter(i => i !== s.id); if (v.leiter === s.id) this.formiere(v); }
};
Z.loeseAuf = function (v) {
  for (const s of this.leuteVon(v)) { s.verband = 0; s.folgt = 0; s.form = 0; s.gruppeV = 0; s.feind = 0; this.loeschePlan(s); s.warte = this.r.von(0.5, 2); }
  this.w.verbaende.splice(this.w.verbaende.indexOf(v), 1);
};
Z.verbandSchritt = function (v) {
  const l = this.leuteVon(v);
  if (!l.length) { this.w.verbaende.splice(this.w.verbaende.indexOf(v), 1); return; }
  let L = this.sf.get(v.leiter);
  if (!L || L.tot || L.verband !== v.id) L = this.formiere(v);
  if (v.zweck === 'raub' || v.zweck === 'pluendern') this.raubzug(v, l, L); else this.feldzug(v, l, L);
};
Z.alleAuf = function (l, id) { for (const s of l) if (!s.dock) this.greifeAn(s, id); };
Z.ruheIn = function (l) { for (const s of l) if (s.feind) this.loseZiel(s); };

// ---------- Piraten: Raubzug ----------
Z.raubzug = function (v, l, L) {
  const w = this.w, z = w.zeit;
  const heim = () => { this.ruheIn(l); for (const s of l) this.loeschePlan(s); this.formiere(v); v.phase = 'heim'; };
  // Übermacht in der Nähe: abhauen, solange es geht
  if (v.phase !== 'heim' && !L.bahn && !L.dock) {
    const g = this.gegnerNahe(v.firma, L.sys, L.x, L.y, 1300);
    if (g.length) {
      if (this.chancen(l, g) < 0.68) { heim(); return; }              // etwas Übermut gehört zum Beruf
      if (v.phase !== 'anfahrt') for (const s of l) if (!s.feind) { const q = g.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0]; if (Math.hypot(q.x - s.x, q.y - s.y) < 800) this.greifeAn(s, q.id); }
    }
  }
  switch (v.phase) {
    case 'anfahrt':
      if (v.los) { if (!L.plan.length && !L.ziel) { v.phase = v.zweck === 'pluendern' ? 'station' : 'lauern'; v.bis = z + this.r.von(90, 180); } }
      else { v.los = 1; this.setzePlan(L, [['ort', v.sys, v.x, v.y]]); L.warte = 0.5; }
      if (z - v.seit > 600) heim();
      break;
    case 'lauern': {
      const b = this.beuteFuer(v, l, L);
      if (b) { v.ziel = b.id; v.phase = 'angriff'; v.ab = z; for (const s of l) this.loeschePlan(s); this.alleAuf(l, b.id); return; }
      if (z > v.bis) heim();
      break;
    }
    case 'angriff': {
      const b = this.sf.get(v.ziel);
      const treibt = () => w.behaelter.some(q => q.sys === L.sys && Math.hypot(q.x - L.x, q.y - L.y) < 1600);
      if (!b || b.tot || b.geworfen > v.ab) { for (const s of l) if (s.feind === v.ziel) this.loseZiel(s); v.phase = treibt() ? 'beute' : 'lauern'; v.bis = Math.max(v.bis, z + 45); if (b) b.verschont = z + 120; break; }
      if (b.dock || b.bahn || b.sys !== L.sys) { for (const s of l) if (s.feind === v.ziel) this.loseZiel(s); this.formiere(v); v.phase = 'lauern'; v.bis = Math.min(v.bis, z + 60); break; }
      if (z - v.ab > 80) heim();
      break;
    }
    case 'station': {
      const st = this.st.get(v.st);
      if (!st) { heim(); break; }
      v.ab = v.ab || z;
      for (const s of l) if (!s.feind && !s.dock) this.greifeAn(s, st.id);
      if (z - v.ab > 150) heim();
      break;
    }
    case 'beute': {
      this.ruheIn(l.filter(s => { const q = this.sf.get(s.feind); return !q || !kampfschiff(q); }));
      const vergeben = new Set(l.filter(s => s.plan[0] && s.plan[0][0] === 'bergen').map(s => s.plan[0][1]));
      let rest = 0;
      for (const s of l) {
        if (s.feind) { rest++; continue; }
        if (s.plan[0] && s.plan[0][0] === 'bergen') { rest++; continue; }
        if (this.freierRaum(s) < 2) continue;
        const b = w.behaelter.filter(q => q.sys === s.sys && !vergeben.has(q.id) && Math.hypot(q.x - s.x, q.y - s.y) < 1600).sort((a, c) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(c.x - s.x, c.y - s.y))[0];
        if (!b) continue;
        vergeben.add(b.id); rest++;
        s.folgt = 0; s.form = 0; this.setzePlan(s, [['bergen', b.id]]); s.warte = 0;
      }
      if (!rest || z > v.bis + 60) heim();
      break;
    }
    case 'heim': {
      const nest = w.stationen.find(s => s.firma === v.firma && s.typ === 'nest');
      if (!nest) { this.loeseAuf(v); return; }
      if (L.dock === nest.id) { this.loeseAuf(v); return; }
      if (!L.plan.length) this.setzePlan(L, [['zu', nest.id]]);
      break;
    }
  }
};
// Lohnendes Opfer in Sichtweite: volle Laderäume zuerst, Begleitschutz schreckt ab
Z.beuteFuer = function (v, l, L) {
  const w = this.w, z = w.zeit, reich = this.sicht(L.sys, 1700), wir = this.kraftVon(l);
  const feuer = Math.max(8, l.reduce((q, s) => q + D.SCHIFFE[s.typ].schaden / D.SCHIFFE[s.typ].takt, 0) * 0.65);
  let best = null, bw = 0;
  for (const s of this.imSys[L.sys]) {
    if (s.tot || s.dock || s.bahn || kampfschiff(s) || s.verschont > z || !this.istFeind(v.firma, s.firma)) continue;
    const d = Math.hypot(s.x - L.x, s.y - L.y);
    if (d > reich) continue;
    let wert = 0; for (const g in s.ladung) wert += s.ladung[g] * G[g].preis;
    if (wert < 500) continue;
    if (s.firma === w.spieler && (!this.spielerFaellig(s, wert) || this.geschuetzt(v.firma))) continue;
    const schutz = this.imSys[L.sys].filter(q => !q.tot && !q.dock && !q.bahn && kampfschiff(q) && this.istFeind(v.firma, q.firma) && Math.hypot(q.x - s.x, q.y - s.y) < 1000);
    if (schutz.length && this.kraftVon(schutz) > wir * 0.8) continue;
    if (this.stSys[L.sys].some(q => q.abwehr > 0 && this.istFeind(v.firma, q.firma) && Math.hypot(q.x - s.x, q.y - s.y) < D.ABWEHR[q.abwehr].reichweite)) continue;
    // Reicht die Zeit? Wie lange bleibt das Opfer noch im freien Raum, wie lange dauern Anflug und Beschuss?
    const T = D.SCHIFFE[s.typ], leg = s.weg && s.weg[0];
    const frei = leg && leg[0] === 'p' && !(s.weg[1] && s.weg[1][0] === 'p') ? Math.hypot(leg[1] - s.x, leg[2] - s.y) / T.v : 60;
    const noetig = Math.max(0, d - 380) / 150 + (s.schild + Math.max(0, s.huelle - T.huelle * 0.5)) / feuer;
    if (frei * 1.45 < noetig) continue;
    const p = Math.sqrt(wert) / (d + 500) * klemme(frei * 1.6 / noetig - 0.4, 0.3, 1.6);
    if (p > bw) { bw = p; best = s; }
  }
  return best;
};
// Regie: Schonzeit am Anfang, danach Atempausen zwischen zwei Überfällen auf den Spieler
Z.spielerFaellig = function (s, wert) {
  const w = this.w, H = this.haerte, sp = w.firmen[s.firma];
  if (w.zeit - sp.seit < H.schonzeit) return false;
  const schiffe = w.schiffe.filter(q => q.firma === s.firma).length;
  const pause = klemme(620 - schiffe * 16, 180, 620) / H.piraten;
  return w.zeit - w.regie.letzterAngriff > pause && wert > 700;
};
Z.denkePirat = function (s) {
  if (s.verband) { s.warte = 0.8; return; }
  const nest = this.w.stationen.find(q => q.firma === s.firma && q.typ === 'nest');
  if (!nest) { s.warte = 5; if (!s.dock) { const f = this.w.firmen[s.firma]; if (s.sys !== f.heimat) this.setzePlan(s, [['ort', f.heimat, this.r.ganz(-3000, 3000), this.r.ganz(1500, 3500)], ['warte', 20]]); } return; }
  if (s.dock === nest.id) {
    s.rueckzug = 0;
    if (this.ladungSumme(s) >= 1) this.ladeBeuteAus(s, nest);
    s.warte = this.r.von(5, 10);
    return;
  }
  this.setzePlan(s, [['zu', nest.id], ['warte', 3]]);
};
Z.ladeBeuteAus = function (s, nest) {
  const f = this.w.firmen[s.firma];
  let wert = 0;
  for (const g in s.ladung) { wert += s.ladung[g] * G[g].preis; nest.lager[g] = Math.min(nest._L[g] ? nest._L[g].kap : 600, (nest.lager[g] || 0) + s.ladung[g]); }
  s.ladung = {}; s.beute = null; s.warte = 3;
  f.konto += wert; f.macht = Math.min(9, (f.macht || 1) + wert / 11000);
  f.beute = (f.beute || 0) + wert;
};

// ---------- Piraten: Clan ----------
Z.clanKI = function (f) {
  const w = this.w, z = w.zeit, H = this.haerte;
  const nest = w.stationen.find(s => s.firma === f.id && s.typ === 'nest'), schiffe = w.schiffe.filter(s => s.firma === f.id && !s.tot);
  if (f.macht === undefined) f.macht = 1;
  f.konto += 900 * H.piraten;                                 // Kleinkram nebenher: so kommen auch zerschlagene Clans wieder auf die Beine
  if (!nest) {
    f.ohneNest = f.ohneNest || z;
    if (z - f.ohneNest < 420 || f.konto < 40000 && z - f.ohneNest < 1200) return;
    const kand = w.systeme.filter(s => (s.besitzer < 0 || s.art === 'nebel') && s.art !== 'hub' && !this.stSys[s.id].some(q => q.typ === 'nest'));
    const s = this.r.gewichtet(kand, q => D.SYSTEMARTEN[q.art].wild ? 4 : q.art === 'nebel' ? 2 : 1);
    const p = s && SF.findeBauplatz(w, s.id, 'nest', this.r, this.geo[s.id]);
    if (!p) return;
    const st = SF.neueStation(w, 'nest', f.id, s.id, p.x, p.y, this.r, { abwehr: 1, entdeckt: false });
    this.st.set(st.id, st); this.stationenGeaendert();
    f.heimat = s.id; f.ohneNest = 0; f.konto = Math.max(20000, f.konto - 30000); f.macht = Math.max(1, f.macht * 0.35);
    this.melde('piraten', `Totgesagt, aber wieder unterwegs: ${f.name}. Wo das neue Versteck liegt, weiß niemand.`, { rang: 1 });
    return;
  }
  f.ohneNest = 0; f.heimat = nest.sys; f.macht = Math.min(9, f.macht + 0.02 * H.piraten - Math.max(0, f.macht - 3) * 0.01);
  for (const g in nest.lager) nest.lager[g] *= 0.985;         // Hehler holen nach und nach alles ab
  // Nachschub
  const max = klemme(Math.round((3.5 + f.macht) * Math.sqrt(H.piraten)), 2, 12);
  if (schiffe.length < max && z > (f.naechstesSchiff || 0)) {
    const zahl = t => schiffe.filter(s => s.typ === t).length;
    const typ = f.macht > 6 && zahl('zerstoerer') < 1 && f.konto > 150000 ? 'zerstoerer' : zahl('korvette') * 2 < zahl('jaeger') ? 'korvette' : 'jaeger';
    const preis = D.SCHIFFE[typ].preis * 0.6;
    if (f.konto > preis) {
      f.konto -= preis; f.naechstesSchiff = z + D.SCHIFFE[typ].bauzeit * 1.5;
      const s = SF.neuesSchiff(w, typ, f.id, 'pirat', nest.sys, nest.x, nest.y, this.r, { dock: nest.id, warte: 5, heimat: nest.id });
      this.liegeplatz(s, nest); s.px = s.x; s.py = s.y; this.sf.set(s.id, s);
    }
  }
  // Rotte ausschicken
  if (z < (f.naechsterZug || 0)) return;
  const bereit = schiffe.filter(s => s.dock === nest.id && !s.verband && s.huelle > D.SCHIFFE[s.typ].huelle * 0.8 && this.ladungSumme(s) < 1).sort((a, b) => D.SCHIFFE[b.typ].preis - D.SCHIFFE[a.typ].preis);
  if (bereit.length < 2 || (bereit.length < 3 && schiffe.length > 3)) return;
  f.naechsterZug = z + this.r.von(110, 230) / H.piraten;
  const grossmacht = f.macht > 4.5 && bereit.length >= 4 && this.r.chance(0.35);
  // Nicht jede Rotte ist eine Streitmacht: Mal ziehen zwei, drei Jäger auf eigene Faust los. Denen kann auch eine einzelne Korvette das Handwerk legen.
  const jaeger = bereit.filter(s => s.typ === 'jaeger'), klein = !grossmacht && jaeger.length >= 2 && this.r.chance(0.45);
  const leute = klein ? jaeger.slice(0, 2 + (this.r.chance(0.4) ? 1 : 0)) : bereit.slice(0, grossmacht ? 6 : Math.min(bereit.length, 3 + Math.floor(this.r.z() * Math.min(3, f.macht * 0.5))));
  if (grossmacht) {
    const wir = this.kraftVon(leute);
    const ziele = w.stationen.filter(s => s.firma !== f.id && !s.bau && s.typ !== 'nest' && s.typ !== 'militaer' && s.typ !== 'werft' && this.istFeind(f.id, s.firma) && this.spruenge[nest.sys][s.sys] <= 4 && this.kraftStation(s) < wir * 0.5
      && z - (s.gepluendert || -9999) > 1800 && (s.firma !== w.spieler || (!this.geschuetzt(f.id) && z - w.firmen[s.firma].seit > this.haerte.schonzeit * 2.5 && z - w.regie.letzterAngriff > 700)));
    const st = this.r.gewichtet(ziele, s => { let v = 0; for (const g in s.lager) v += s.lager[g] * G[g].preis; return v / (1 + this.gefahrVonPolizei(s.sys) * 2); });
    if (st) { const p = this.punktNeben(st, 900); this.bildeVerband(f.id, leute, { zweck: 'pluendern', st: st.id, sys: st.sys, x: p.x, y: p.y }); return; }
  }
  const p = this.lauerplatz(f, nest);
  if (p) this.bildeVerband(f.id, leute, p);
};
Z.gefahrVonPolizei = function (sysId) { let n = 0; for (const s of this.imSys[sysId]) if (s.rolle === 'polizei' || s.rolle === 'flotte') n += s.typ === 'jaeger' ? 1 : s.typ === 'korvette' ? 3 : 8; return n / 5; };
Z.punktNeben = function (o, d) { const w = Math.atan2(o.y, o.x) + this.r.von(-1, 1); return { x: Math.round(klemme(o.x + Math.cos(w) * d, -4900, 4900)), y: Math.round(klemme(o.y + Math.sin(w) * d, -4900, 4900)) }; };
// Wo lohnt sich das Warten? Viel Verkehr, wenig Polizei, nicht zu weit weg.
Z.lauerplatz = function (f, nest, fest) {
  const w = this.w, r = this.r;
  const sys = fest !== undefined ? w.systeme[fest] : r.gewichtet(w.systeme, s => {
    const sp = this.spruenge[nest.sys][s.id];
    if (sp > 4) return 0;
    let v = 1; for (const q of this.imSys[s.id]) if (!kampfschiff(q)) v++;
    return v * (s._m.piraten || 1) / Math.pow(1 + this.gefahrVonPolizei(s.id), 2) / (1 + sp * 0.3) * (D.SYSTEMARTEN[s.art].wild ? 1.6 : 1);
  });
  if (!sys) return null;
  const orte = [];
  for (const t of w.tore) if (t.sys === sys.id) orte.push({ x: t.x * 0.88, y: t.y * 0.88, g: 2 });
  for (const q of w.felder) if (q.sys === sys.id) orte.push({ x: q.x, y: q.y, g: 1.5 });
  // zwischen Auffahrt und Station ist jeder Frachter für eine Weile allein
  for (const q of this.stSys[sys.id]) if (!q.abwehr && q.typ !== 'nest') {
    const k = sys.bahn.knoten.slice().sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
    orte.push(k ? { x: (q.x + k.x) / 2, y: (q.y + k.y) / 2, g: klemme(Math.hypot(k.x - q.x, k.y - q.y) / 500, 0.5, 3) } : { x: q.x, y: q.y, g: 2 });
  }
  const o = r.gewichtet(orte.filter(p => !this.stSys[sys.id].some(q => q.abwehr && q.firma !== f.id && Math.hypot(q.x - p.x, q.y - p.y) < 1100)), p => p.g) || r.aus(orte);
  if (!o) return null;
  const p = this.punktNeben(o, r.von(350, 650));
  return { zweck: 'raub', sys: sys.id, x: p.x, y: p.y };
};

// ---------- Staaten: Feldzug ----------
// zweck: erobern (Krieg), razzia (Piratennest), abwehr (Verteidigung). Phasen: sammeln, marsch, kampf, heim
Z.feldzug = function (v, l, L) {
  const w = this.w, z = w.zeit, ziel = v.st ? this.st.get(v.st) : null;
  const heim = () => { this.ruheIn(l); for (const s of l) this.loeschePlan(s); this.formiere(v); v.phase = 'heim'; v.seitPhase = z; };
  switch (v.phase) {
    case 'sammeln': {
      const da = l.filter(s => s.dock === v.basis);
      if (da.length === l.length || z - v.seit > 110) {
        for (const s of l) if (s.dock !== v.basis) this.verlasse(s);
        if (!da.length) return;
        v.start = this.kraftVon(da); v.phase = 'marsch'; v.seitPhase = z;
        L = this.formiere(v);
        this.setzePlan(L, [['ort', v.sys, v.x, v.y]]); L.warte = 1;
        if (this.nachAufbruch) this.nachAufbruch(v);
        return;
      }
      for (const s of l) if (s.dock !== v.basis && !s.plan.length) { s.folgt = 0; this.setzePlan(s, [['zu', v.basis], ['warte', 60]]); }
      break;
    }
    case 'marsch':
      if (v.zweck !== 'abwehr' && (!ziel || ziel.firma === v.firma)) { heim(); break; }
      if (!L.plan.length && !L.ziel) { v.phase = 'kampf'; v.seitPhase = z; }
      else if (L.sys === v.sys && !L.bahn && this.gegnerNahe(v.firma, L.sys, L.x, L.y, 1000).length) { this.loeschePlan(L); v.phase = 'kampf'; v.seitPhase = z; }
      if (z - v.seitPhase > 500) heim();
      break;
    case 'kampf': {
      const g = this.gegnerNahe(v.firma, v.sys, L.x, L.y, 1700), wir = this.kraftVon(l), sie = this.kraftVon(g) + (ziel && v.zweck !== 'abwehr' && ziel.firma !== v.firma ? this.kraftStation(ziel) * 0.5 : 0);
      if (wir < v.start * 0.45 && sie > wir || z - v.seitPhase > 420) { heim(); break; }
      if (g.length) v.ruhig = z;
      if (v.zweck === 'abwehr') { if (z - (v.ruhig || v.seitPhase) > 35) heim(); }
      else if (!ziel || ziel.firma === v.firma) { heim(); break; }
      for (const s of l) {
        if (s.dock) { s.dock = 0; }
        const f = s.feind && (this.sf.get(s.feind) || this.st.get(s.feind));
        if (f && f.plan) continue;                              // schon mit einem Schiff beschäftigt
        // Zerstörer nehmen sich die Station vor, der Rest hält ihnen den Rücken frei
        const nah = g.length && (s.typ !== 'zerstoerer' || !ziel || this.r.chance(0.15)) ? g.slice().sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0] : null;
        if (nah) this.greifeAn(s, nah.id);
        else if (ziel && v.zweck !== 'abwehr') this.greifeAn(s, ziel.id);
      }
      break;
    }
    case 'heim': {
      const b = this.st.get(v.basis) && this.st.get(v.basis).firma === v.firma ? this.st.get(v.basis) : w.stationen.find(s => s.firma === v.firma && s.typ === 'militaer' && !s.bau) || w.stationen.find(s => s.firma === v.firma && !s.bau);
      if (!b || L.dock === b.id || z - v.seitPhase > 600) { this.loeseAuf(v); return; }
      if (!L.plan.length) this.setzePlan(L, [['zu', b.id]]);
      break;
    }
  }
};
Z.denkeFlotte = function (s) {
  if (s.verband) { s.warte = 0.8; return; }
  const f = this.w.firmen[s.firma];
  const basen = this.w.stationen.filter(q => q.firma === s.firma && q.typ === 'militaer' && !q.bau);
  const b = basen.find(q => q.sys === f.heimat) || basen[0];
  if (!b) { this.warteAnBord(s, 12); return; }
  if (s.dock === b.id) {
    s.rueckzug = 0;
    // ab und zu eine Übungsrunde, damit der Stützpunkt nicht wie ein Parkplatz aussieht
    if (this.r.chance(0.12)) { const wi = this.r.z() * 6.28; this.setzePlan(s, [['ort', b.sys, Math.round(b.x + Math.cos(wi) * 700), Math.round(b.y + Math.sin(wi) * 700)], ['ort', b.sys, Math.round(b.x + Math.cos(wi + 1.6) * 700), Math.round(b.y + Math.sin(wi + 1.6) * 700)], ['zu', b.id]]); return; }
    s.warte = this.r.von(12, 30);
    return;
  }
  this.setzePlan(s, [['zu', b.id], ['warte', 4]]);
};
})(globalThis.SF = globalThis.SF || {});
