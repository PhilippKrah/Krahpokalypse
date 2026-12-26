// Sternfracht – Simulation: Zeit, Verkehr, Handel, Produktion. Ohne Grafik, läuft auch in Node.
// Die Welt (this.w) ist reines JSON und zugleich der Spielstand. Alles, was mit _ beginnt, ist abgeleitet und wird nicht gespeichert.
//
// Ein Schiff arbeitet einen Plan ab (Liste kleiner Schritte, siehe fuehreAus). Ist der Plan leer, denkt es sich
// einen neuen aus (ki.js). Bewegung läuft über s.ziel und s.weg: frei fliegen, Highway, Hyperraumtor.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme;

const P = { x: 0, y: 0, kurs: 0 };          // wiederverwendetes Ergebnis von bahnPunkt

class Sim {
  constructor(w, opt) {
    this.w = w;
    this.effekteAn = !!(opt && opt.effekte);
    this.fx = [];                            // Effekte für die Darstellung (Schüsse, Sprünge, Explosionen); wird dort geleert
    this.r = new SF.Zufall(w.rng);
    this.richteEin();
  }

  // ---------- Laufzeitdaten aufbauen (nach dem Erzeugen und nach dem Laden) ----------
  richteEin() {
    const w = this.w;
    this.st = new Map(); this.sf = new Map(); this.felder = new Map(); this.tore = new Map();
    for (const s of w.systeme) s._m = D.MERKMALE[s.merkmal];
    this.geo = w.systeme.map(s => SF.bahnGeometrie(s));
    this.geo.forEach((g, i) => SF.bahnZeiten(g, w.systeme[i].stoerung));
    for (const f of w.felder) this.felder.set(f.id, f);
    for (const t of w.tore) this.tore.set(t.id, t);
    this.torIdx = new Map(w.tore.map((t, i) => [t.id, i]));
    this.spruenge = SF.sprungMatrix(w);
    this.zeitCache = new Map();
    this.wege = SF.torMatrix(w, this.geo, null, 100);
    this.wegeSicher = this.wege;
    for (const s of w.stationen) this.st.set(s.id, s);
    this.stationenGeaendert();
    this.imSys = w.systeme.map(() => []);
    for (const s of w.schiffe) { this.sf.set(s.id, s); s.px = s.x; s.py = s.y; this.reserviere(s, 1); }
    this.feindNeu();
    this.sortiereSchiffe();
    if (this.richtePolitikEin) this.richtePolitikEin();
    if (this.richteSpielerEin) this.richteSpielerEin();
  }

  // Güterlisten und Marktverzeichnis neu aufbauen: nach Bau, Ausbau, Zerstörung, Wechsel des Besitzers
  stationenGeaendert() {
    this.verk = {}; this.abn = {};
    for (const g of D.GUT_LISTE) { this.verk[g] = []; this.abn[g] = []; }
    this.stSys = this.w.systeme.map(() => []);
    for (const s of this.w.stationen) {
      this.plane(s);
      this.stSys[s.sys].push(s);
      for (const g of s._gibt) this.verk[g].push(s);
      for (const g of s._nimmt) this.abn[g].push(s);
    }
  }
  plane(s) {
    s._L = SF.lagerplan(s, this.w);
    s._nimmt = []; s._gibt = [];
    for (const g in s._L) { if (s._L[g].rein) s._nimmt.push(g); if (s._L[g].raus) s._gibt.push(g); if (s.lager[g] === undefined) s.lager[g] = 0; }
    s._kommt = s._kommt || {}; s._geht = s._geht || {};
  }

  // ---------- Takt ----------
  schritt() {
    const w = this.w, dt = R.schritt;
    w.zeit += dt;
    const takt = this.takt = Math.round(w.zeit / dt);
    this.sortiereSchiffe();
    const schiffe = w.schiffe;
    for (let i = 0; i < schiffe.length; i++) { const s = schiffe[i]; s.px = s.x; s.py = s.y; s.pk = s.kurs; if (!s.tot) this.schiffSchritt(s, dt, takt); }
    const st = w.stationen;
    for (let i = 0; i < st.length; i++) if ((takt + i) % 8 === 0) this.stationSchritt(st[i], dt * 8);
    if (this.kampfSchritt) this.kampfSchritt(dt, takt);
    if (this.politikSchritt) this.politikSchritt(takt);
    if (this.spielerSchritt) this.spielerSchritt(takt);
    if (this._tote) this.raeumeTote();
    if (takt % 240 === 0) this.langsam();
  }

  langsam() {      // einmal je Minute
    const w = this.w;
    // Reservierungen aus den Plänen neu zählen, damit sich nie Reste ansammeln
    for (const s of w.stationen) { s._kommt = {}; s._geht = {}; }
    for (const s of w.schiffe) this.reserviere(s, 1);
    for (const f of w.felder) if (f.menge < f.max) f.menge = Math.min(f.max, f.menge + f.max * 0.0022 * (w.systeme[f.sys]._m.nachwuchs || 1));
    for (const k in w.fluesse) { const f = w.fluesse[k]; f.n *= 0.9; if (f.n < 1 || w.zeit - f.t > 1500) delete w.fluesse[k]; }
    if (this.regleHaendler) this.regleHaendler();
    for (const f of w.firmen) f.stat.umsatz = (f.stat.umsatz || 0) * 0.93;
  }

  sortiereSchiffe() {
    for (const l of this.imSys) l.length = 0;
    for (const s of this.w.schiffe) if (!s.tot) this.imSys[s.sys].push(s);
  }

  // ---------- Schiffe ----------
  schiffSchritt(s, dt, takt) {
    if (s.stoss > 0) s.stoss -= dt;
    if (s.folgt && this.folge(s)) return;
    if (s.feind && this.kampfFlug) { if (this.kampfFlug(s, dt)) return; }
    if (s.warte > 0) { s.warte -= dt; if (s.warte > 0) return; s.warte = 0; }
    if (s.ziel) { if (!this.bewege(s, dt)) return; this.angekommen(s); if (s.warte > 0) return; }
    this.fuehreAus(s);
  }

  // Formation: wer folgt, fliegt mit seinem Anführer, auch über Highways und durch Tore. Rückgabe: Schiff ist versorgt.
  folge(s) {
    const f = this.sf.get(s.folgt);
    if (!f || f.tot) { s.folgt = 0; s.form = 0; return false; }
    if (s.feind) { s.form = 0; return false; }
    if (!s.form) {
      if (s.sys === f.sys && !s.dock && !f.dock && Math.hypot(s.x - f.x, s.y - f.y) < 420) s.form = 1;
      else if (f.dock && s.dock === f.dock) s.form = 1;
      else {                                   // hinterherfliegen
        if (!s.ziel || s.ziel.sys !== f.sys || Math.hypot(s.ziel.x - f.x, s.ziel.y - f.y) > 500) { s.dock = 0; s.ziel = { sys: f.sys, x: f.x, y: f.y, rad: 260 }; s.weg = null; }
        if (s.warte > 0) s.warte = 0;
        if (this.bewege(s, R.schritt)) { s.ziel = null; s.weg = null; }
        return true;
      }
    }
    if (s.sys !== f.sys) { s.sys = f.sys; s.x = s.px = f.x; s.y = s.py = f.y; }
    if (f.dock) {
      if (!s.dock) { s.dock = f.dock; this.liegeplatz(s, this.st.get(f.dock)); s.v = 0; }
      if (s.huelle < D.SCHIFFE[s.typ].huelle) s.huelle = Math.min(D.SCHIFFE[s.typ].huelle, s.huelle + D.SCHIFFE[s.typ].huelle * 0.01);
      return true;
    }
    s.dock = 0; s.ziel = null; s.weg = null; s.bahn = f.bahn;
    // Keil hinter dem Anführer
    const n = s.platz || (s.id % 6) + 1, reihe = Math.ceil(n / 2), seite = n % 2 ? 1 : -1, ab = 34 * reihe, c = Math.cos(f.kurs), q = Math.sin(f.kurs);
    const zx = f.x - c * ab * 1.1 - q * ab * seite, zy = f.y - q * ab * 1.1 + c * ab * seite;
    s.x += (zx - s.x) * 0.5; s.y += (zy - s.y) * 0.5;
    if (f.bahn || Math.hypot(zx - s.x, zy - s.y) > 260) { s.x = zx; s.y = zy; }
    s.kurs = f.kurs; s.v = f.v;
    return true;
  }

  tempo(s) {
    if (s.gruppeV) return s.gruppeV;          // Anführer fliegt so schnell wie der Langsamste
    return D.SCHIFFE[s.typ].v;
  }

  // Bewegung zum Ziel. true = angekommen.
  bewege(s, dt) {
    if (!s.weg) this.planeWeg(s);
    const leg = s.weg[0];
    if (!leg) return true;
    if (leg[0] === 'p') {
      s.bahn = 0;
      const letzte = s.weg.length === 1;
      if (this.flieg(s, leg[1], leg[2], dt, letzte ? (s.ziel.rad || 80) : 110, letzte)) { s.weg.shift(); s.bp = 0; return s.weg.length === 0; }
      return false;
    }
    if (leg[0] === 'b') {
      const k = this.geo[s.sys].kanten[leg[1]];
      if (this.w.systeme[s.sys].stoerung[leg[1]]) { s.bahn = 0; s.weg = null; s.v = 40; return false; }   // Highway gestört: alle fallen in den Normalraum
      s.bahn = 1; s.v = R.vBahn;
      s.bp = (s.bp || 0) + R.vBahn * dt;
      if (s.bp >= k.len) {
        const rest = s.bp - k.len, nk = s.weg[1];
        s.weg.shift(); s.bp = 0;
        if (nk && nk[0] === 'b') { s.bp = rest; SF.bahnPunkt(this.geo[s.sys].kanten[nk[1]], rest, nk[2], P); }
        else { SF.bahnPunkt(k, k.len, leg[2], P); s.bahn = 0; s.v = this.tempo(s); }
      } else SF.bahnPunkt(k, s.bp, leg[2], P);
      s.x = P.x; s.y = P.y; s.kurs = P.kurs;
      return s.weg.length === 0;
    }
    if (leg[0] === 'x') { s.weg = null; return false; }          // hier neu planen (nach einer Flucht)
    if (leg[0] === 't') {
      s.v = 0;
      if (s.sprung === undefined || s.sprung === null) { s.sprung = R.sprung; }
      s.sprung -= dt;
      if (s.sprung > 0) return false;
      s.sprung = null;
      const t = this.tore.get(leg[1]), z = this.tore.get(t.ziel);
      if (this.effekteAn) this.fx.push({ art: 'sprung', sys: t.sys, x: t.x, y: t.y, sys2: z.sys, x2: z.x, y2: z.y, firma: s.firma });
      s.sys = z.sys; s.x = s.px = z.x + this.r.von(-50, 50); s.y = s.py = z.y + this.r.von(-50, 50);
      s.kurs = Math.atan2(-z.y, -z.x); s.v = this.tempo(s) * 0.6;
      s.weg = null;
      return false;
    }
    return true;
  }

  flieg(s, zx, zy, dt, rad, brems, vmax) {
    const dx = zx - s.x, dy = zy - s.y, d = Math.hypot(dx, dy);
    if (d < rad) return true;
    const T = D.SCHIFFE[s.typ], w = T.wende * dt;
    const dk = SF.normWinkel(Math.atan2(dy, dx) - s.kurs);
    s.kurs = SF.normWinkel(s.kurs + klemme(dk, -w, w));
    let v = vmax || this.tempo(s);
    const a = Math.abs(dk);
    if (a > 0.5) v *= a > 1.4 ? 0.3 : 0.6;
    if (brems) v = Math.min(v, Math.max(24, d * 0.8));
    s.v += klemme(v - s.v, -T.v * 2 * dt, T.v * dt);
    const weg = Math.min(s.v * dt, d);
    s.x += Math.cos(s.kurs) * weg; s.y += Math.sin(s.kurs) * weg;
    return false;
  }

  planeWeg(s) {
    const z = s.ziel, sys = this.w.systeme[s.sys], geo = this.geo[s.sys], v = this.tempo(s);
    s.bp = 0; s.sprung = null;
    if (z.sys === s.sys) { s.weg = SF.wegImSystem(sys, geo, s.x, s.y, z.x, z.y, v); return; }
    const t = this.naechstesTor(s.sys, s.x, s.y, z.sys, v, s.rolle !== 'pirat' && s.rolle !== 'flotte' && s.rolle !== 'polizei');
    s.weg = SF.wegImSystem(sys, geo, s.x, s.y, t.x, t.y, v);
    s.weg.push(['t', t.id]);
  }

  naechstesTor(sysId, x, y, zielSys, v, vorsichtig) {
    const M = vorsichtig ? this.wegeSicher : this.wege, geo = this.geo[sysId];
    let best = null, bt = Infinity;
    for (const i of M.imSys[sysId]) {
      const t = this.w.tore[i], q = SF.zeitImSystem(geo, x, y, t.x, t.y, v) + M.zeit[i][zielSys];
      if (q < bt) { bt = q; best = t; }
    }
    return best;
  }

  // Reisezeit von einem Punkt zu einer Station oder einem anderen Ort {sys, x, y}
  zeitVon(sysId, x, y, z, v) {
    v = v || 100;
    if (z.sys === sysId) return SF.zeitImSystem(this.geo[sysId], x, y, z.x, z.y, v);
    const M = this.wege, geo = this.geo[sysId];
    let bt = Infinity, bi = -1;
    for (const i of M.imSys[sysId]) {
      const t = this.w.tore[i], q = SF.zeitImSystem(geo, x, y, t.x, t.y, v) + M.zeit[i][z.sys];
      if (q < bt) { bt = q; bi = i; }
    }
    if (bi < 0) return Infinity;
    const an = this.w.tore[M.ankunft[bi][z.sys]];
    return bt + SF.zeitImSystem(this.geo[z.sys], an.x, an.y, z.x, z.y, v);
  }
  // Reisezeit zwischen zwei festen Orten (Station, Feld), zwischengespeichert für Tempo 100
  reisezeit(a, b) {
    const k = a.id * 67108864 + b.id;
    let t = this.zeitCache.get(k);
    if (t === undefined) {
      if (this.zeitCache.size > 40000) this.zeitCache.clear();
      t = this.zeitVon(a.sys, a.x, a.y, b); this.zeitCache.set(k, t);
    }
    return t;
  }

  angekommen(s) {
    const z = s.ziel;
    s.ziel = null; s.weg = null; s.bahn = 0;
    if (z.st) {
      const st = this.st.get(z.st);
      if (st) this.docke(s, st);
    }
  }
  liegeplatz(s, st) {
    if (!st) return;
    const w = (s.id * 2.399) % (2 * Math.PI), d = 118 + (s.id % 3) * 26;
    s.x = st.x + Math.cos(w) * d; s.y = st.y + Math.sin(w) * d; s.kurs = w;
  }
  docke(s, st) {
    s.dock = st.id; s.v = 0; s.feind = 0; s.rueckzug = 0; s.warte = R.andocken;
    this.liegeplatz(s, st);
    if (s.huelle < D.SCHIFFE[s.typ].huelle * 0.98) this.repariere(s, st);
  }
  repariere(s, st) {
    const T = D.SCHIFFE[s.typ], fehlt = 1 - s.huelle / T.huelle;
    const kosten = Math.round(T.preis * 0.16 * fehlt);
    const f = this.w.firmen[s.firma];
    if (f.art === 'spieler') {
      if (st.firma !== s.firma && f.konto < kosten) return;
      if (st.firma !== s.firma) { this.zahle(s.firma, st.firma, kosten, 'reparatur'); }
    }
    s.huelle = T.huelle; s.schild = T.schild; s.warte += 2 + fehlt * 14;
    if (this.effekteAn) this.fx.push({ art: 'reparatur', sys: s.sys, x: s.x, y: s.y });
  }

  // ---------- Pläne ----------
  // Schritte: ['zu', station] · ['kauf', station, gut, menge] · ['verk', station, gut, menge] · ['feld', feld, x, y] · ['abbau', feld]
  //           ['ort', system, x, y] · ['warte', sekunden] · ['bergen', behaelter]
  reserviere(s, vz) {
    for (const p of s.plan) this.reserviereSchritt(p, vz);
  }
  reserviereSchritt(p, vz) {
    if (p[0] === 'kauf') { const st = this.st.get(p[1]); if (st) st._geht[p[2]] = Math.max(0, (st._geht[p[2]] || 0) + vz * p[3]); }
    else if (p[0] === 'verk') { const st = this.st.get(p[1]); if (st) st._kommt[p[2]] = Math.max(0, (st._kommt[p[2]] || 0) + vz * p[3]); }
  }
  setzePlan(s, plan) {
    this.loeschePlan(s);
    s.plan = plan;
    this.reserviere(s, 1);
  }
  loeschePlan(s) {
    if (s.plan.length) this.reserviere(s, -1);
    s.plan = []; s.ziel = null; s.weg = null; s.bahn = 0; s.sprung = null;
  }
  fertig(s) { const p = s.plan.shift(); if (p) this.reserviereSchritt(p, -1); }

  fuehreAus(s) {
    const p = s.plan[0];
    if (!p) { this.denke(s); return; }
    switch (p[0]) {
      case 'zu': {
        const st = this.st.get(p[1]);
        if (!st || !this.darfDocken(s.firma, st)) { this.loeschePlan(s); s.warte = 1; return; }
        if (s.dock === st.id) { this.fertig(s); this.fuehreAus(s); return; }
        s.dock = 0; s.ziel = { sys: st.sys, x: st.x, y: st.y, st: st.id, rad: 130 }; s.weg = null;
        return;
      }
      case 'kauf': {
        const st = this.st.get(p[1]);
        if (!st || s.dock !== st.id) { this.loeschePlan(s); s.warte = 1; return; }
        const soll = p[3];
        this.fertig(s);
        const n = this.kaufe(s, st, p[2], soll);
        if (n < 1) { this.loeschePlan(s); s.warte = 1; return; }
        const v = s.plan.find(q => q[0] === 'verk' && q[2] === p[2]);
        if (v && v[3] > (s.ladung[p[2]] || 0) + 0.5) { this.reserviereSchritt(v, -1); v[3] = Math.floor(s.ladung[p[2]]); this.reserviereSchritt(v, 1); }
        s.warte = 0.8 + n / R.ladeTempo;
        return;
      }
      case 'verk': {
        const st = this.st.get(p[1]);
        if (!st || s.dock !== st.id) { this.loeschePlan(s); s.warte = 1; return; }
        this.fertig(s);
        const n = this.verkaufe(s, st, p[2], p[3]);
        s.warte = 0.8 + n / R.ladeTempo;
        if (!s.plan.length) this.fahrtBeendet(s);
        return;
      }
      case 'feld': {
        const f = this.felder.get(p[1]);
        if (!f) { this.loeschePlan(s); s.warte = 1; return; }
        if (s.sys === f.sys && Math.hypot(s.x - p[2], s.y - p[3]) < 90) { this.fertig(s); return; }
        s.dock = 0; s.ziel = { sys: f.sys, x: p[2], y: p[3], rad: 70 }; s.weg = null;
        return;
      }
      case 'abbau': {
        const f = this.felder.get(p[1]);
        if (!f) { this.loeschePlan(s); return; }
        const T = D.SCHIFFE[s.typ], frei = T.laderaum - this.ladungSumme(s);
        if (frei < 1 || f.menge < 20) { this.fertig(s); s.abbau = 0; return; }
        const n = Math.min(frei, f.menge, (T.abbau || 1) * 2 * (this.w.systeme[f.sys]._m.abbau || 1));
        this.w.markt[f.gut].prod = (this.w.markt[f.gut].prod || 0) + n;
        f.menge -= n; s.ladung[f.gut] = (s.ladung[f.gut] || 0) + n; s.v = 0; s.abbau = f.id;
        if (s._eigen) s.geschuerft = 1;
        s.warte = 2;
        return;
      }
      case 'ort': {
        if (s.sys === p[1] && Math.hypot(s.x - p[2], s.y - p[3]) < 160) { this.fertig(s); return; }
        s.dock = 0; s.ziel = { sys: p[1], x: p[2], y: p[3], rad: 130 }; s.weg = null;
        return;
      }
      case 'warte': { const n = p[1]; this.fertig(s); s.warte = n; return; }
      case 'bergen': {
        const b = this.w.behaelter.find(q => q.id === p[1]);
        if (!b) { this.fertig(s); return; }
        if (s.sys === b.sys && Math.hypot(s.x - b.x, s.y - b.y) < 90) { this.fertig(s); this.berge(s, b); s.warte = 1; return; }
        s.dock = 0; s.ziel = { sys: b.sys, x: b.x, y: b.y, rad: 60 }; s.weg = null;
        return;
      }
    }
    this.fertig(s);
  }
  fahrtBeendet(s) {
    s.fahrten++;
    if (s.auftrag && this.auftragFahrt) this.auftragFahrt(s);
  }
  stufe(s) { let k = 1; for (let i = 0; i < R.erfahrung.length; i++) if (s.fahrten >= R.erfahrung[i]) k = i + 1; return k; }

  ladungSumme(s) { let n = 0; for (const g in s.ladung) n += s.ladung[g]; return n; }
  freierRaum(s) { return D.SCHIFFE[s.typ].laderaum - this.ladungSumme(s); }
  berge(s, b) {
    const n = Math.min(b.menge, this.freierRaum(s));
    if (n > 0) { s.ladung[b.gut] = (s.ladung[b.gut] || 0) + n; b.menge -= n; if (b.beute) { s.beute = s.beute || {}; s.beute[b.gut] = (s.beute[b.gut] || 0) + n; } }
    if (b.menge < 1) this.w.behaelter = this.w.behaelter.filter(q => q !== b);
  }

  // ---------- Preise und Handel ----------
  fuellung(st, g) { return st._L[g] ? klemme(((st.lager[g] || 0) + (st._kommt[g] || 0)) / st._L[g].kap, 0, 1) : 1; }
  grundpreis(g, f) { const q = G[g]; return q.preis * (1 + q.spanne * (1 - 2 * f)); }
  // Aufschläge je Stationsart: was die Station zahlt (rein) und was sie verlangt (raus)
  // Fabriken verkaufen ab Werk unter Listenpreis, Abnehmer zahlen frei Haus darüber: dazwischen liegt der Verdienst der Spedition.
  faktor(st, rein) {
    if (st.bau) return 1.35;
    if (st.typ === 'handel') { const a = 0.05 * (this.w.systeme[st.sys]._m.handel || 1); return rein ? 1 - a : 1 + a; }
    if (st.typ === 'nest') return rein ? 0.9 : 0.72;
    return rein ? 1.10 : 0.90;
  }
  // Preis, den man an der Station zahlt (Station verkauft); n: Durchschnitt für diese Menge
  preisKauf(st, g, n) {
    const L = st._L[g], b = klemme(((st.lager[g] || 0) - (st._geht[g] || 0)) / L.kap, 0, 1), q = G[g];
    return (q.preis * (1 + q.spanne * (1 - 2 * b)) + q.preis * q.spanne * (n || 0) / L.kap) * this.faktor(st, false);
  }
  // Preis, den die Station zahlt (man verkauft an sie)
  preisVerkauf(st, g, n) {
    const L = st._L[g], b = klemme(((st.lager[g] || 0) + (st._kommt[g] || 0)) / L.kap, 0, 1), q = G[g];
    let p = q.preis * (1 + q.spanne * (1 - 2 * b)) - q.preis * q.spanne * (n || 0) / L.kap;
    if (b < R.knappAb && !st._L[g].raus) p += q.preis * 0.3 * (1 - b / R.knappAb);
    return p * this.faktor(st, true);
  }
  // Tatsächliche Preise am Dock: hier zählt nur, was wirklich im Lager liegt
  dockPreis(st, g, n, kauf) {
    const L = st._L[g], q = G[g], b = klemme((st.lager[g] || 0) / L.kap, 0, 1);
    let p = q.preis * (1 + q.spanne * (1 - 2 * b)) + (kauf ? 1 : -1) * q.preis * q.spanne * n / L.kap;
    if (!kauf && b < R.knappAb && !L.raus) p += q.preis * 0.3 * (1 - b / R.knappAb);
    return Math.max(q.preis * 0.2, p) * this.faktor(st, !kauf);
  }

  zahle(von, an, betrag, art) {
    const F = this.w.firmen;
    F[von].konto -= betrag; F[an].konto += betrag;
    F[an].stat.umsatz = (F[an].stat.umsatz || 0) + betrag;
    // Handel: wer zahlt, bucht Einkauf, wer liefert, bucht Verkauf. Alles andere läuft bei beiden unter demselben Namen.
    this.buche(von, art === 'handel' ? 'einkauf' : art, -betrag); this.buche(an, art === 'handel' ? 'verkauf' : art, betrag);
  }
  // Buchführung nur für den Spieler (Reiter Firma)
  buche(firma, art, betrag) {
    const f = this.w.firmen[firma];
    if (f.art !== 'spieler') return;
    f.buch = f.buch || {};
    f.buch[art] = (f.buch[art] || 0) + betrag;
    f.fenster = f.fenster || {};
    f.fenster[art] = (f.fenster[art] || 0) + betrag;
  }

  kaufe(s, st, g, n) {
    if (!st._L[g] || !st._L[g].raus) return 0;
    n = Math.floor(Math.min(n, st.lager[g] || 0, this.freierRaum(s)));
    if (n < 1) return 0;
    const eigen = st.firma === s.firma, F = this.w.firmen[s.firma];
    if (F.art === 'spieler' && !eigen) { const p = this.dockPreis(st, g, n, true); if (p * n > F.konto) n = Math.floor(F.konto / p); if (n < 1) return 0; }
    const preis = this.dockPreis(st, g, n, true), summe = preis * n;
    st.lager[g] -= n;
    s.ladung[g] = (s.ladung[g] || 0) + n;
    s.ek = s.ek || {}; s.ek[g] = (s.ek[g] || 0) + summe;
    s.von = s.von || {}; s.von[g] = st.id;
    st.ein += summe;
    if (!eigen) this.zahle(s.firma, st.firma, summe, 'handel');
    if (!eigen && F.art === 'spieler' && this.rufHandel) this.rufHandel(st.firma, summe);
    return n;
  }
  verkaufe(s, st, g, n) {
    const L = st._L[g];
    if (!L || !L.rein) return 0;
    n = Math.floor(Math.min(n, s.ladung[g] || 0, L.kap - (st.lager[g] || 0)));
    if (n < 1) return 0;
    const eigen = st.firma === s.firma;
    // Eigene Werke des Spielers kaufen nur, solange Geld da ist
    const K = this.w.firmen[st.firma];
    if (!eigen && K.art === 'spieler') { n = Math.min(n, Math.floor(Math.max(0, K.konto) / this.dockPreis(st, g, n, false))); if (n < 1) return 0; }
    const preis = this.dockPreis(st, g, n, false), summe = preis * n;
    const vorher = s.ladung[g], ek = s.ek && s.ek[g] ? s.ek[g] * n / vorher : 0;
    s.ladung[g] -= n; if (s.ladung[g] < 0.5) delete s.ladung[g];
    if (s.ek && s.ek[g]) { s.ek[g] -= ek; if (!s.ladung[g]) delete s.ek[g]; }
    st.lager[g] = (st.lager[g] || 0) + n;
    st.aus += summe;
    if (!eigen) this.zahle(st.firma, s.firma, summe, 'handel');
    s.gewinn += summe - ek;
    const her = s.von && s.von[g];
    if (her) { this.fluss(s.firma, g, s.von[g], st.id, n); if (!s.ladung[g]) delete s.von[g]; }
    if (this.nachVerkauf) this.nachVerkauf(s, st, g, n, summe, ek, her);
    return n;
  }
  // Wiederkehrende Handelswege mitschreiben: daraus entstehen die „Routen“ auf der Karte
  fluss(firma, g, a, b, n) {
    if (a === b) return;
    const k = firma + '|' + g + '|' + a + '|' + b, f = this.w.fluesse[k];
    if (f) { f.n += n; f.z++; f.t = this.w.zeit; } else this.w.fluesse[k] = { f: firma, g, a, b, n, z: 1, t: this.w.zeit };
  }

  darfDocken(firma, st) {
    const a = this.w.firmen[firma], b = this.w.firmen[st.firma];
    if (firma === st.firma) return true;
    if (st.nurEigene) return false;
    if (st.typ === 'nest' && b.art === 'piraten') return a.art === 'piraten' ? firma === st.firma : a.art === 'spieler' && this.bez(firma, st.firma) >= 20;
    if (a.art === 'piraten') return false;
    if (this.istFeind(firma, st.firma)) return false;
    if (a.art === 'spieler' && this.bez(firma, st.firma) < R.rufHafenZu) return false;
    return true;
  }

  // ---------- Beziehungen ----------
  bez(a, b) { return a === b ? 100 : this.w.bez[a < b ? a + '_' + b : b + '_' + a] || 0; }
  setzeBez(a, b, v) { if (a !== b) { this.w.bez[a < b ? a + '_' + b : b + '_' + a] = klemme(v, -100, 100); this.feindAlt = true; } }
  feindNeu() {
    const F = this.w.firmen, n = F.length, M = this.feindM = new Uint8Array(n * n);
    this.feindN = n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const pa = F[a].art === 'piraten', pb = F[b].art === 'piraten', sp = F[a].art === 'spieler' || F[b].art === 'spieler';
      let v = 0;
      if (pa !== pb) v = sp ? (this.bez(a, b) < 20 ? 1 : 0) : 1;
      else if (sp && this.bez(a, b) <= R.rufFeind) v = 1;
      const f = this.w.fehden[a < b ? a + '_' + b : b + '_' + a];
      if (f && f > this.w.zeit) v = 1;
      if (this.w.kriege.some(k => (k.a === a && k.b === b) || (k.a === b && k.b === a))) v = 1;
      M[a * n + b] = v;
    }
    this.feindAlt = false;
  }
  istFeind(a, b) { return this.feindM[a * this.feindN + b] === 1; }
  fehde(a, b, dauer) {
    if (a === b) return;
    const k = a < b ? a + '_' + b : b + '_' + a;
    this.w.fehden[k] = Math.max(this.w.fehden[k] || 0, this.w.zeit + dauer);
    this.feindNeu();
  }

  // ---------- Stationen ----------
  stationSchritt(st, dt) {
    const T = D.STATIONEN[st.typ], w = this.w, sys = w.systeme[st.sys], F = w.firmen[st.firma];
    const ruhe = w.zeit - (st.treffer || -99);
    if (ruhe > 12) {
      if (st.schild < T.schild) st.schild = Math.min(T.schild, st.schild + T.schild * 0.012 * dt);
      if (st.huelle < T.huelle && ruhe > 30) st.huelle = Math.min(T.huelle, st.huelle + T.huelle * 0.0025 * dt);
    }
    if (st.bau) { this.bauSchritt(st, dt); return; }
    if (ruhe < 15 || st.streik > w.zeit) { st.ausl *= 0.97; return; }       // unter Beschuss oder im Streik steht alles still
    const m = dt / 60, L = st._L, lager = st.lager;
    if (T.raus) {
      let f = 1;
      for (const g in T.rein) f = Math.min(f, lager[g] / (T.rein[g] * st.stufe * m));
      let bonus = 1;
      for (const g in T.raus) {
        bonus = (sys._m[g] || 1) * (st.typ === 'kraftwerk' ? sys.sonne.licht * (sys.sturm > w.zeit ? 1.3 : 1) : 1) * (st.typ === 'chips' || st.typ === 'pharma' ? sys._m.tueftler || 1 : 1) * (st.plage > w.zeit ? 0.35 : 1);
        f = Math.min(f, (L[g].kap - lager[g]) / (T.raus[g] * st.stufe * bonus * m));
      }
      f = klemme(f, 0, 1);
      if (f > 0) {
        for (const g in T.rein) { const n = T.rein[g] * st.stufe * m * f; lager[g] = Math.max(0, lager[g] - n); w.markt[g].verbr = (w.markt[g].verbr || 0) + n; }
        for (const g in T.raus) { const n = T.raus[g] * st.stufe * bonus * m * f; lager[g] += n; this.erzeugt(st, g, n); }
      }
      st.ausl += (f - st.ausl) * 0.03;
      const lohn = this.lohn(st) * m * (0.35 + 0.65 * f);
      F.konto -= lohn; st.kosten = (st.kosten || 0) + lohn;
      if (F.art === 'spieler') this.buche(st.firma, 'lohn', -lohn);
    } else if (st.typ === 'habitat') this.habitatSchritt(st, m, F, sys);
    else if (T.bedarf) {
      let f = 0, n = 0;
      const mehr = this.imKrieg && this.imKrieg(st.firma) ? 2 : 1;          // im Krieg braucht die Flotte doppelt so viel
      for (const g in T.bedarf) { const soll = T.bedarf[g] * m * mehr, q = Math.min(lager[g], soll); lager[g] -= q; f += q / soll; n++; w.markt[g].verbr = (w.markt[g].verbr || 0) + q; }
      st.ausl += (f / n - st.ausl) * 0.03;
      F.konto -= T.lohn * m;
    } else {
      const lohn = this.lohn(st) * m; F.konto -= lohn;
      if (F.art === 'spieler') { this.buche(st.firma, 'lohn', -lohn); st.kosten = (st.kosten || 0) + lohn; }
      if (st.typ === 'werft') this.werftSchritt(st, dt);
      if (st.typ === 'handel') { let v = 0, k = 0; for (const g in L) { v += lager[g]; k += L[g].kap; } st.ausl += (v / k - st.ausl) * 0.05; }
    }
  }
  // Löhne je Minute bei voller Arbeit
  lohn(st) { return D.STATIONEN[st.typ].lohn * st.stufe * (st.firma === this.w.spieler ? R.eigenLohn : 1); }
  erzeugt(st, g, n) {
    const m = this.w.markt[g];
    m.prod = (m.prod || 0) + n;
    m.von = m.von || {}; m.von[st.firma] = (m.von[st.firma] || 0) + n;
  }

  // Habitate: Versorgung → Bevölkerung → Steuern
  habitatSchritt(st, m, F, sys) {
    const B = D.STATIONEN.habitat.bedarf, lager = st.lager;
    let gut = 0, gewicht = 0;
    st.versorgt = st.versorgt || {};
    for (const g in B) {
      const seuche = g === 'medizin' && st.seuche > this.w.zeit ? 3 : 1, fest = g === 'konsum' && st.fest > this.w.zeit ? 2.5 : 1;
      const soll = B[g] * st.einw * (sys._m[g] || 1) * seuche * fest * m, ist = Math.min(lager[g], soll);
      lager[g] -= ist;
      const v = soll > 0 ? ist / soll : 1, wicht = g === 'wasser' || g === 'nahrung' ? 3 : g === 'medizin' ? 2 : 1;
      st.versorgt[g] = (st.versorgt[g] === undefined ? 0.8 : st.versorgt[g]) * 0.985 + v * 0.015;
      gut += st.versorgt[g] * wicht; gewicht += wicht;
      this.w.markt[g].verbr = (this.w.markt[g].verbr || 0) + ist;
    }
    const z = st.ausl = gut / gewicht;
    if (!st.wohnraum) st.wohnraum = Math.round(st.einw * 13) / 10;
    st.einw = klemme(st.einw * (1 + (z > 0.72 ? (z - 0.72) * 0.011 : (z - 0.72) * 0.03) * m), 0.2, st.wohnraum);
    // Steuern decken bei guter Versorgung etwas mehr als die Einkäufe
    const steuer = st.einw * z * 1230 * m * (F.steuer || 1);
    F.konto += steuer; F.stat.umsatz = (F.stat.umsatz || 0) + steuer * 0.3;
    if (F.art === 'spieler') { this.buche(st.firma, 'steuern', steuer); st.aus += 0; st.ein += steuer; }
    if (this.takt % 960 < 8) this.plane(st);          // Lagergröße wächst mit der Bevölkerung
  }

  // Baustelle: sammelt Material, dann wird gebaut
  bauSchritt(st, dt) {
    const B = st.bau;
    let fehlt = 0, ges = 0;
    for (const g in B.material) { ges += B.material[g]; fehlt += Math.max(0, B.material[g] - (st.lager[g] || 0)); }
    B.da = ges ? 1 - fehlt / ges : 1;
    if (fehlt > 0.5) {
      // Kommt lange nichts, schickt die Baufirma selbst nach: langsam, aber keine Baustelle bleibt ewig liegen
      if (this.w.zeit - B.seit > 480 && (this.w.firmen[st.firma].art !== 'spieler' || this.w.firmen[st.firma].konto > 2000)) for (const g in B.material) if ((st.lager[g] || 0) < B.material[g]) { const n = Math.min(B.material[g] - st.lager[g], B.material[g] * 0.04 * dt / 60 + 0.05); st.lager[g] += n; this.w.firmen[st.firma].konto -= n * G[g].preis * 1.5; }
      return;
    }
    B.rest -= dt;
    if (B.rest > 0) return;
    const ausbau = B.ausbau;
    st.bau = null; st.lager = B.lager || {};
    if (ausbau) st.stufe++;
    st.ausl = 0.5;
    this.stationenGeaendert();
    if (this.nachBau) this.nachBau(st, ausbau);
  }

  // Werft: arbeitet die Bestellliste ab, solange Material da ist
  werftSchritt(st, dt) {
    const w = this.w, reihe = w.werftreihe.filter(b => b.st === st.id);
    if (!reihe.length) return;
    // Fehlt für den Ersten Material, rückt vor, wer gebaut werden kann – außer der Erste wartet schon sehr lange
    const fehlt = b => { for (const g in D.SCHIFFE[b.typ].material) if ((st.lager[g] || 0) < D.SCHIFFE[b.typ].material[g]) return g; return null; };
    let best = reihe.find(b => b.los);
    if (!best) {
      for (const b of reihe) b.fehlt = fehlt(b);
      best = w.zeit - reihe[0].zeit > 700 ? reihe[0] : reihe.find(b => !b.fehlt) || reihe[0];
      if (best.fehlt) return;
    }
    const T = D.SCHIFFE[best.typ];
    if (!best.los) {
      for (const g in T.material) { st.lager[g] -= T.material[g]; w.markt[g].verbr = (w.markt[g].verbr || 0) + T.material[g]; }
      best.los = true; best.fehlt = null; best.rest = T.bauzeit;
    }
    best.rest -= dt * (w.systeme[st.sys]._m.werft || 1);
    if (best.rest > 0) return;
    w.werftreihe.splice(w.werftreihe.indexOf(best), 1);
    const s = SF.neuesSchiff(w, best.typ, best.firma, best.rolle, st.sys, st.x, st.y, this.r, Object.assign({ dock: st.id, warte: 1, heimat: best.heimat || 0 }, best.extra || {}));
    this.liegeplatz(s, st); s.px = s.x; s.py = s.y;
    this.sf.set(s.id, s);
    if (this.nachStapellauf) this.nachStapellauf(s, st, best);
    return s;
  }
  // Schiff bestellen: Werft mit der kürzesten Wartezeit, die den Käufer andocken lässt
  werftFuer(firma, typ, sysId) {
    let best = null, bw = Infinity;
    for (const st of this.w.stationen) {
      if (st.typ !== 'werft' || st.bau || !this.darfDocken(firma, st)) continue;
      const w = this.wartezeit(st, typ) + (sysId === undefined ? 0 : this.spruenge[sysId][st.sys] * 25);
      if (w < bw) { bw = w; best = st; }
    }
    return best;
  }
  wartezeit(st, typ) {
    let t = 0;
    const brauch = {};
    for (const b of this.w.werftreihe) if (b.st === st.id) { t += b.los ? b.rest : D.SCHIFFE[b.typ].bauzeit; if (!b.los) for (const g in D.SCHIFFE[b.typ].material) brauch[g] = (brauch[g] || 0) + D.SCHIFFE[b.typ].material[g]; }
    const T = D.SCHIFFE[typ];
    t += T.bauzeit;
    for (const g in T.material) if ((st.lager[g] || 0) < (brauch[g] || 0) + T.material[g]) t += 90;
    return t / (this.w.systeme[st.sys]._m.werft || 1);
  }
  bestelle(firma, typ, st, o) {
    const T = D.SCHIFFE[typ];
    if (firma !== st.firma) this.zahle(firma, st.firma, T.preis, 'schiffe');
    const b = Object.assign({ st: st.id, typ, firma, rolle: 'werk', los: false, rest: T.bauzeit, zeit: this.w.zeit }, o || {});
    this.w.werftreihe.push(b);
    return b;
  }

  // ---------- Geschäfte finden ----------
  // o: {sys, x, y, firma, platz, geld, radius (Sprünge), v, gut, vonStation, zuStation, sicher}
  // Liefert Angebote mit Gewinn je Sekunde, bestes zuerst.
  geschaefte(o, max) {
    const aus = [], v = o.v || 100, sp = this.spruenge[o.sys], f100 = 100 / v;
    const anfahrt = new Map();
    for (const g of (o.gut ? [o.gut] : D.GUT_LISTE)) {
      const q = G[g];
      for (const a of this.verk[g]) {
        if (o.vonStation && a.id !== o.vonStation) continue;
        if (sp[a.sys] > o.radius) continue;
        const da = (a.lager[g] || 0) - (a._geht[g] || 0);
        if (da < 8 || !this.darfDocken(o.firma, a)) continue;
        const ek0 = this.preisKauf(a, g, 0), fa = q.preis * q.spanne * this.faktor(a, false) / a._L[g].kap;
        let t1 = -1;
        for (const b of this.abn[g]) {
          if (b === a || (o.zuStation && b.id !== o.zuStation)) continue;
          if (b.firma === this.w.spieler && o.firma !== b.firma && this.w.firmen[b.firma].konto < 1500) continue;      // zahlt gerade niemanden
          if (this.spruenge[a.sys][b.sys] > o.radius) continue;
          const platz = b._L[g].kap * 0.92 - (b.lager[g] || 0) - (b._kommt[g] || 0);
          if (platz < 8) continue;
          const vk0 = this.preisVerkauf(b, g, 0);
          if (vk0 <= ek0 || !this.darfDocken(o.firma, b)) continue;
          const fb = q.preis * q.spanne * this.faktor(b, true) / b._L[g].kap;
          let n = Math.min(o.platz, da, platz, (vk0 - ek0) / (2 * (fa + fb)));
          if (o.geld !== undefined && a.firma !== o.firma) n = Math.min(n, o.geld / (ek0 * 1.04));
          n = Math.floor(n);
          if (n < 4) continue;
          const gew = n * (vk0 - ek0) - n * n * (fa + fb);
          if (gew <= 0) continue;
          if (t1 < 0) { t1 = anfahrt.get(a.id); if (t1 === undefined) { t1 = this.zeitVon(o.sys, o.x, o.y, a, v); anfahrt.set(a.id, t1); } }
          const zeit = t1 + this.reisezeit(a, b) * (0.35 + 0.65 * f100) + 2 * R.andocken + 1.6 + 2 * n / R.ladeTempo;
          const gefahr = (this.gefahr ? this.gefahr[a.sys] + this.gefahr[b.sys] : 0);
          aus.push({ g, a, b, n, ek: ek0 + fa * n, vk: vk0 - fb * n, gewinn: gew, zeit, wert: gew / zeit / (1 + (o.sicher ? gefahr : gefahr * 0.3)), gefahr });
        }
      }
    }
    aus.sort((x, y) => y.wert - x.wert);
    return max ? aus.slice(0, max) : aus;
  }
  // Bester Abnehmer für eine Ladung, die schon an Bord ist
  besterAbnehmer(s, g, n, radius, nichtNest) {
    let best = null, bw = 0;
    const v = D.SCHIFFE[s.typ].v;
    for (const b of this.abn[g]) {
      if (this.spruenge[s.sys][b.sys] > radius || !this.darfDocken(s.firma, b)) continue;
      const platz = b._L[g].kap - (b.lager[g] || 0) - (b._kommt[g] || 0), m = Math.min(n, platz);
      if (m < Math.min(n, 5)) continue;
      const eigen = b.firma === s.firma ? 1.1 : 1;
      const wert = this.preisVerkauf(b, g, m) * m * eigen / (this.zeitVon(s.sys, s.x, s.y, b, v) + 25);
      if (wert > bw) { bw = wert; best = { st: b, n: Math.floor(m) }; }
    }
    return best;
  }

  raeumeTote() {
    this._tote = false;
    this.w.schiffe = this.w.schiffe.filter(s => { if (s.tot) this.sf.delete(s.id); return !s.tot; });
  }

  denke(s) { s.warte = 5; }            // wird in ki.js ersetzt

  // ---------- Speichern ----------
  sichere() {
    this.w.rng = this.r.s >>> 0;
    return JSON.stringify(this.w, (k, v) => (k.charCodeAt(0) === 95 && k.length > 1) ? undefined : typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
  }
}
SF.Sim = Sim;
})(globalThis.SF = globalThis.SF || {});
