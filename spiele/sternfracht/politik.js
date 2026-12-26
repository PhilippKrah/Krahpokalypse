// Sternfracht – die große Bühne: Markt, Konzerne, Staaten, Kriege, Ereignisse und das Sicherheitsnetz.
// Alles hier läuft in ruhigem Takt (Sekunden bis Minuten), die Schiffe selbst denken in ki.js und kampf.js.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme;
const Z = SF.Sim.prototype;

Z.richtePolitikEin = function () {
  const w = this.w;
  w.regie = Object.assign({ vorfall: w.systeme.map(() => 0), naechstesEreignis: 420, naechsterKrieg: 0, anspannung: 0, letzterAngriff: -9999 }, w.regie);
  this.gefahr = w.systeme.map(() => 0);
  this.haerte = D.HAERTE[w.haerte] || D.HAERTE.normal;
  for (const g of D.GUT_LISTE) { const m = w.markt[g]; if (m.ab === undefined) { m.ab = 0.5; m.her = 0.5; m.prodR = 0; m.verbrR = 0; } }
  this.gefahrNeu();
  this.marktSchritt(true);
};

Z.politikSchritt = function (takt) {
  const w = this.w;
  if (this.feindAlt || takt % 120 === 7) this.feindNeu();
  if (takt % 40 === 0) this.marktSchritt();
  // Firmen reihum, jede etwa alle 30 Sekunden
  const f = w.firmen[takt % Math.max(120, w.firmen.length)];
  if (f && !f.tot) { if (f.art === 'konzern') this.konzernKI(f); else if (f.art === 'staat') this.staatKI(f); else if (f.art === 'piraten' && this.clanKI) this.clanKI(f); }
  if (takt % 240 === 120) { this.gefahrNeu(); this.versteigerungen(); this.finanzamt(); this.sicherheitsnetz(); }
  if (this.kriegSchritt && takt % 40 === 20) this.kriegSchritt();
  if (this.ereignisSchritt && takt % 40 === 30) this.ereignisSchritt();
};

// ---------- Meldungen ----------
// rang 0: nur im Archiv · 1: Nachricht · 2: wichtig (wird eingeblendet) · eigen: betrifft den Spieler
Z.melde = function (art, text, o) {
  const m = Object.assign({ id: this.w.nid++, t: Math.round(this.w.zeit), art, text, rang: 1 }, o || {});
  this.w.meldungen.push(m);
  if (this.w.meldungen.length > 160) this.w.meldungen.splice(0, this.w.meldungen.length - 160);
  if (this.beiMeldung) this.beiMeldung(m);
  return m;
};
Z.chronik = function (s, text) { s.chronik.push([Math.round(this.w.zeit), text]); if (s.chronik.length > 10) s.chronik.splice(1, 1); };
Z.stName = function (st) { return D.STATIONEN[st.typ].name + ' ' + st.name; };

// ---------- Markt ----------
Z.marktSchritt = function (erst) {
  const w = this.w;
  for (const g of D.GUT_LISTE) {
    const m = w.markt[g];
    let fa = 0, na = 0, fh = 0, nh = 0, p = 0;
    for (const s of this.abn[g]) { const L = s._L[g]; if (L.raus || s.bau) continue; fa += (s.lager[g] || 0) / L.kap; p += this.dockPreis(s, g, 0, false); na++; }
    for (const s of this.verk[g]) { const L = s._L[g]; if (L.rein || s.typ === 'nest') continue; fh += (s.lager[g] || 0) / L.kap; nh++; }
    const a = erst ? 1 : 0.12;
    if (na) { m.ab += (fa / na - m.ab) * a; m.index = p / na / G[g].preis; }
    m.her += ((nh ? fh / nh : 0) - m.her) * a;
    if (!erst) {
      m.prodR += ((m.prod || 0) * 6 - m.prodR) * 0.08; m.verbrR += ((m.verbr || 0) * 6 - m.verbrR) * 0.08;
      m.prod = 0; m.verbr = 0;
      if (this.takt % 240 === 0) {
        m.verlauf.push(Math.round(m.index * 100) / 100); if (m.verlauf.length > 120) m.verlauf.shift();
        m.anteil = m.anteil || {};
        // Marktanteile: gleitend, damit eine einzelne Lieferung nichts verzerrt
        let ges = 0; for (const f in m.von) ges += m.von[f];
        for (const f in m.anteil) m.anteil[f] *= 0.8;
        if (ges > 0) for (const f in m.von) m.anteil[f] = (m.anteil[f] || 0) + 0.2 * m.von[f] / ges;
        for (const f in m.anteil) if (m.anteil[f] < 0.004) delete m.anteil[f];
        m.von = {};
      }
    }
  }
};
// Wie sehr lohnt sich eine weitere Fabrik dieser Art? Über 0,15 greift jemand zu.
Z.aussicht = function (typ) {
  const T = D.STATIONEN[typ], w = this.w;
  if (!T.raus) return 0;
  const g = Object.keys(T.raus)[0], m = w.markt[g];
  let p = (0.42 - m.ab) * 1.7 + (0.3 - m.her) * 0.9 + klemme((m.verbrR + 1) / (m.prodR + 1) - 1, -0.4, 0.4) * 0.6;
  for (const e in T.rein) if (G[e].stufe > 0) p -= Math.max(0, 0.32 - w.markt[e].ab) * 1.2;       // fehlt schon der Einkauf, hilft keine neue Fabrik
  let bau = 0, laeuft = 0;
  for (const s of w.stationen) if (s.typ === typ) { if (s.bau) bau++; if (!s.bau || s.bau.ausbau) laeuft++; }
  if (laeuft < 2) p += laeuft ? 0.35 : 1;                 // von jeder Sorte muss es ein paar geben, egal was der Markt gerade sagt
  return p - bau * 0.35;
};

// ---------- Schiffe nachbestellen ----------
Z.schiffWert = function (s) { return D.SCHIFFE[s.typ].preis * (0.45 + 0.4 * s.huelle / D.SCHIFFE[s.typ].huelle); };
Z.stationWert = function (s) {
  const T = D.STATIONEN[s.typ];
  let v = T.preis * (s.bau && !s.bau.ausbau ? 0.5 : 0.8 + 0.6 * (s.stufe - 1)) + D.ABWEHR[s.abwehr].preis * 0.6;
  for (const g in s.lager) v += s.lager[g] * G[g].preis * 0.6;
  return v;
};
Z.firmenWert = function (f) {
  let v = f.konto - (f.kredit || 0);
  for (const s of this.w.schiffe) if (s.firma === f.id) v += this.schiffWert(s);
  for (const s of this.w.stationen) if (s.firma === f.id) v += this.stationWert(s);
  return v;
};
Z.sollSchiffe = function (st) {
  const T = D.STATIONEN[st.typ], l = T.traeger.slice();
  if (st.stufe > 1 && T.raus) l.push('frachter');
  if (st.stufe > 2 && T.raus) l.push('grossfrachter');
  for (let i = 0; i < (T.schuerfer || 0) * st.stufe; i++) l.push('schuerfer');
  return l;
};
Z.ersetzeSchiffe = function (f, eigene) {
  const w = this.w, hat = {};
  for (const s of w.schiffe) if (s.firma === f.id && s.heimat) (hat[s.heimat] = hat[s.heimat] || []).push(s.typ);
  for (const b of w.werftreihe) if (b.firma === f.id && b.heimat) (hat[b.heimat] = hat[b.heimat] || []).push(b.typ);
  let n = 0;
  for (const st of eigene) {
    if (st.bau && !st.bau.ausbau) continue;
    const da = (hat[st.id] || []).slice();
    for (const typ of this.sollSchiffe(st)) {
      const i = da.indexOf(typ);
      if (i >= 0) { da.splice(i, 1); continue; }
      if (f.konto < D.SCHIFFE[typ].preis * 1.1 && f.art !== 'staat') return n;
      const wf = this.werftFuer(f.id, typ, st.sys);
      if (!wf || w.werftreihe.filter(b => b.st === wf.id).length > 7) return n;
      this.bestelle(f.id, typ, wf, { rolle: typ === 'schuerfer' ? 'schuerf' : 'werk', heimat: st.id });
      if (++n >= 2) return n;
    }
  }
  return n;
};

// ---------- Konzerne ----------
Z.konzernKI = function (f) {
  const w = this.w, eigene = w.stationen.filter(s => s.firma === f.id), z = w.zeit;
  if (!eigene.length) { this.pleite(f); return; }
  if (f.konto < 0) {
    f.not = f.not || z;
    if (z - f.not > 480 && !eigene.some(s => s.verkauf)) {
      const s = eigene.filter(q => !q.bau).sort((a, b) => (a.ausl - b.ausl))[0] || eigene[0];
      this.stelleZumVerkauf(s, f.name + ' braucht Geld');
      f.not = z - 240;
    }
  } else f.not = 0;
  this.ersetzeSchiffe(f, eigene);
  if (z < (f.naechste || 0)) return;
  f.naechste = z + this.r.von(60, 140);
  // Ladenhüter abstoßen: lange unausgelastet und kein Mangel in Sicht
  const lahm = eigene.find(s => !s.bau && !s.verkauf && D.STATIONEN[s.typ].raus && s.ausl < 0.25 && z - Math.max(s.seit, s.gekauft || 0) > 2700 && this.aussicht(s.typ) < -0.25 && this.entbehrlich(s));
  if (lahm && eigene.length > 2 && this.r.chance(0.35)) { this.stelleZumVerkauf(lahm, 'Das Werk steht fast still'); return; }
  this.investiere(f, eigene);
};
// Kommt die Galaxie ohne dieses Werk aus? Schützt vor dem Domino, bei dem alle Hütten zugleich aufgeben.
Z.entbehrlich = function (st) {
  const T = D.STATIONEN[st.typ], g = Object.keys(T.raus)[0], m = this.w.markt[g];
  let zahl = 0, kap = 0;
  for (const s of this.w.stationen) if (s.typ === st.typ && s !== st && !s.bau && !s.verkauf) { zahl++; kap += T.raus[g] * s.stufe; }
  return zahl >= 3 && kap > m.verbrR * 1.25;
};
Z.investiere = function (f, eigene) {
  const w = this.w;
  if (eigene.some(s => s.bau) && f.konto < 500000) return;
  let best = null, bw = 0.15;
  for (const typ of D.PRODUKTION) {
    const passt = SF.BRANCHE[typ].includes(f.branche);
    if (!passt && f.konto < 700000) continue;
    const a = this.aussicht(typ) - (passt ? 0 : 0.2);
    if (a > bw) { bw = a; best = typ; }
  }
  if (!best) return;
  const T = D.STATIONEN[best], g = Object.keys(T.raus)[0];
  const kosten = this.bauKosten(best);
  // erst das eigene Werk ausbauen, wenn es am Anschlag läuft
  const voll = eigene.filter(s => s.typ === best && !s.bau && s.stufe < 3 && s.ausl > 0.85).sort((a, b) => a.stufe - b.stufe)[0];
  if (voll && f.konto > kosten * 0.8 * 1.25 && this.r.chance(0.55)) { this.baueAus(voll); return; }
  if (f.konto < kosten * 1.3) return;
  const st = this.neuBauen(f, best);
  if (st) this.melde('bau', `${f.name} baut ${this.aName(best)} in ${w.systeme[st.sys].name}: ${G[g].name} ist knapp.`, { sys: st.sys, x: st.x, y: st.y, ref: st.id, rang: 0 });
};
Z.aName = function (typ) { const n = D.STATIONEN[typ].name; return (/(werk|labor|habitat|nest)$/i.test(n) ? 'ein ' : /(posten|punkt)$/i.test(n) ? 'einen ' : 'eine ') + n; };
Z.rohbau = function (typ, eigen) { const p = D.STATIONEN[typ].preis; return eigen ? Math.round(p * R.eigenBau / 100) * 100 : p; };       // Bauplatz und Rohbau, sofort fällig
Z.bauKosten = function (typ, eigen) { const T = D.STATIONEN[typ]; let k = this.rohbau(typ, eigen); for (const g in T.material) k += T.material[g] * G[g].preis * 1.35; return Math.round(k); };       // samt Material

// Standort suchen und Baustelle anlegen. Der Kaufpreis geht sofort weg, Material wird geliefert.
Z.neuBauen = function (f, typ, sysId) {
  const w = this.w, T = D.STATIONEN[typ];
  let s = sysId;
  if (s === undefined) {
    const haupt = w.firmen.filter(q => q.art === 'staat' && !q.tot).map(q => q.heimat);
    if (!haupt.length) haupt.push(0);
    const kand = w.systeme.filter(q => q.besitzer < 0 || (this.bez(f.id, q.besitzer) > -30 && !this.istFeind(f.id, q.besitzer)))
      .map(q => ({ q, p: SF.neigung(w, q, typ, this.spruenge, haupt) - this.gefahr[q.id] * 1.5 + this.r.von(-0.8, 0.8) })).sort((a, b) => b.p - a.p);
    if (!kand.length || kand[0].p < -50) return null;
    s = kand[0].q.id;
  }
  const p = SF.findeBauplatz(w, s, typ, this.r, this.geo[s]);
  if (!p) return null;
  f.konto -= T.preis;
  return this.legeBaustelleAn(f.id, typ, s, p.x, p.y);
};
Z.legeBaustelleAn = function (firma, typ, sysId, x, y, o) {
  const T = D.STATIONEN[typ];
  const st = SF.neueStation(this.w, typ, firma, sysId, x, y, this.r, Object.assign({ bau: { material: Object.assign({}, T.material), rest: 45 + T.preis / 4000, dauer: 45 + T.preis / 4000, seit: this.w.zeit }, huelle: T.huelle * 0.4, schild: 0, ausl: 0 }, o || {}));
  if (typ === 'habitat') st.einw = st.einw || 0.35;
  this.st.set(st.id, st);
  this.stationenGeaendert();
  return st;
};
Z.baueAus = function (st) {
  const T = D.STATIONEN[st.typ], f = this.w.firmen[st.firma], k = this.ausbauKosten(st);
  f.konto -= k.geld;
  if (f.art === 'spieler') this.buche(f.id, 'bau', -k.geld);
  st.bau = { ausbau: true, material: k.material, lager: st.lager, rest: 60 + T.preis / 5000, dauer: 60 + T.preis / 5000, seit: this.w.zeit };
  st.lager = {};
  this.stationenGeaendert();
};
Z.ausbauKosten = function (st) {
  const T = D.STATIONEN[st.typ], m = {};
  for (const g in T.material) m[g] = Math.round(T.material[g] * 0.7);
  return { geld: Math.round(this.rohbau(st.typ, st.firma === this.w.spieler) * 0.65 * st.stufe / 100) * 100, material: m };
};
Z.nachBau = function (st, ausbau) {
  const f = this.w.firmen[st.firma], sys = this.w.systeme[st.sys], eigen = f.art === 'spieler';
  if (!ausbau) st.seit = this.w.zeit;
  this.pruefeBesitz(st.sys);
  if (ausbau) this.melde('bau', `${this.stName(st)} (${sys.name}) ist jetzt auf Stufe ${st.stufe}.`, { sys: st.sys, ref: st.id, rang: eigen ? 2 : 0, eigen });
  else this.melde('bau', `${this.stName(st)} in ${sys.name} nimmt den Betrieb auf.`, { sys: st.sys, ref: st.id, rang: eigen ? 2 : 1, eigen });
  if (this.fxBau) this.fxBau(st);
};

// ---------- Verkauf, Pleite, Neugründung ----------
Z.stelleZumVerkauf = function (st, grund) {
  st.verkauf = { preis: Math.round(this.stationWert(st) * 0.62 / 100) * 100, bis: this.w.zeit + 420, von: st.firma };
  this.melde('verkauf', `Zu verkaufen: ${this.stName(st)} in ${this.w.systeme[st.sys].name} für ${SF.geld(st.verkauf.preis)}. ${grund}.`, { sys: st.sys, ref: st.id, rang: 1 });
};
Z.wechsleBesitzer = function (st, neu, o) {
  const alt = st.firma;
  st.firma = neu; st.verkauf = null; st.streik = 0; st.gekauft = this.w.zeit; st.ausl = Math.max(st.ausl, 0.4);
  // Schiffe des Werks gehen mit, außer bei Eroberung
  for (const s of this.w.schiffe) if (s.heimat === st.id && s.firma === alt) {
    if (o && o.erobert) { s.heimat = 0; s.warte = 1; }
    else if (this.w.firmen[neu].art === 'spieler') { this.loeschePlan(s); s.firma = neu; s.rolle = 'spieler'; s.auftrag = { art: s.typ === 'schuerfer' ? 'abbau' : 'versorgen', st: st.id }; s._eigen = 1; }
    else s.firma = neu;
  }
  this.stationenGeaendert();
  this.pruefeBesitz(st.sys);
};
Z.versteigerungen = function () {
  const w = this.w;
  for (const st of w.stationen.slice()) {
    if (!st.verkauf || w.zeit < st.verkauf.bis) continue;
    const alt = w.firmen[st.firma];
    const kaeufer = w.firmen.filter(f => !f.tot && f.id !== st.firma && (f.art === 'konzern' || f.art === 'staat') && f.konto > st.verkauf.preis * 1.25 && !this.istFeind(f.id, st.firma))
      .sort((a, b) => ((SF.BRANCHE[st.typ] || []).includes(b.branche) ? 1 : 0) - ((SF.BRANCHE[st.typ] || []).includes(a.branche) ? 1 : 0) || b.konto - a.konto)[0];
    if (kaeufer && (!D.STATIONEN[st.typ].raus || !this.entbehrlich(st) || this.r.chance(0.4))) {
      this.zahle(kaeufer.id, st.firma, st.verkauf.preis, 'stationen');
      this.melde('verkauf', `${kaeufer.name} übernimmt ${this.stName(st)} von ${alt.name}.`, { sys: st.sys, ref: st.id, rang: 0 });
      this.wechsleBesitzer(st, kaeufer.id);
    } else {
      this.melde('verkauf', `${this.stName(st)} in ${w.systeme[st.sys].name} findet keinen Käufer und wird abgebrochen.`, { sys: st.sys, x: st.x, y: st.y, rang: 1 });
      alt.konto += st.verkauf.preis * 0.3;
      this.entferneStation(st);
    }
  }
};
Z.entferneStation = function (st) {
  const w = this.w;
  w.stationen.splice(w.stationen.indexOf(st), 1);
  this.st.delete(st.id);
  st.weg = true;
  // Reste der Bestellliste und angedockte Schiffe freigeben
  for (const b of w.werftreihe.filter(b => b.st === st.id)) { w.werftreihe.splice(w.werftreihe.indexOf(b), 1); if (b.firma !== st.firma) w.firmen[b.firma].konto += D.SCHIFFE[b.typ].preis; }
  for (const s of w.schiffe) { if (s.dock === st.id) { s.dock = 0; this.loeschePlan(s); s.warte = 0.5; } else if (s.plan.some(p => p[1] === st.id && p[0] !== 'feld' && p[0] !== 'abbau')) { this.loeschePlan(s); s.warte = 0.5; } }
  this.stationenGeaendert();
  this.pruefeBesitz(st.sys);
};
Z.pleite = function (f) {
  const w = this.w;
  f.tot = true;
  for (const s of w.schiffe) if (s.firma === f.id) { this.loeschePlan(s); if (D.SCHIFFE[s.typ].rolle === 'fracht') { s.firma = w.freie; s.rolle = 'frei'; s.heimat = 0; } else { s.tot = true; this._tote = true; } }
  this.melde('pleite', `${f.name} gibt es nicht mehr. Die letzten Schiffe fahren jetzt auf eigene Rechnung.`, { rang: 1 });
};

// ---------- Staaten ----------
Z.staatKI = function (f) {
  const w = this.w, z = w.zeit, eigene = w.stationen.filter(s => s.firma === f.id), sys = w.systeme.filter(s => s.besitzer === f.id);
  if (!sys.length && !eigene.length) {
    f.tot = true;
    for (const s of w.schiffe) if (s.firma === f.id) { this.loeschePlan(s); if (D.SCHIFFE[s.typ].rolle === 'fracht') { s.firma = w.freie; s.rolle = 'frei'; s.heimat = 0; } else { s.tot = true; this._tote = true; } }
    w.kriege = w.kriege.filter(k => k.a !== f.id && k.b !== f.id);
    this.melde('staat', `${f.name} ist Geschichte.`, { rang: 2 });
    this.feindNeu();
    return;
  }
  if (!sys.some(s => s.id === f.heimat) && sys.length) f.heimat = sys[0].id;
  this.ersetzeSchiffe(f, eigene);
  this.ruesteAuf(f, sys);
  if (f.konto < -60000 && !eigene.some(s => s.verkauf)) {
    const s = eigene.filter(q => !q.bau && D.STATIONEN[q.typ].raus).sort((a, b) => a.ausl - b.ausl)[0];
    if (s) this.stelleZumVerkauf(s, f.name + ' muss sparen');
  }
  if (z < (f.naechste || 0) || w.kriege.some(k => k.a === f.id || k.b === f.id)) return;
  f.naechste = z + this.r.von(150, 300);
  // Stützpunkt fehlt?
  for (const s of sys) if (f.konto > 420000 && !this.stSys[s.id].some(q => q.typ === 'militaer' && q.firma === f.id)) { if (this.neuBauen(f, 'militaer', s.id)) return; }
  // Wohnraum ausbauen, wenn die Leute versorgt sind
  const eng = eigene.find(s => s.typ === 'habitat' && !s.bau && s.einw > (s.wohnraum || 9) * 0.97 && s.ausl > 0.9 && (s.wohnraum || 0) < 2.8);
  if (eng && f.konto > 330000) { f.konto -= 90000; eng.wohnraum = Math.round((eng.wohnraum + 0.4) * 10) / 10; this.melde('bau', `${this.stName(eng)} in ${w.systeme[eng.sys].name} bekommt neuen Wohnraum.`, { sys: eng.sys, ref: eng.id, rang: 0 }); return; }
  // Kolonie in einem freien Nachbarsystem
  if (f.konto > 560000 && sys.length < 6) {
    const frei = w.systeme.filter(s => s.besitzer < 0 && !D.SYSTEMARTEN[s.art].wild && s.art !== 'hub' && sys.some(q => this.spruenge[q.id][s.id] === 1) && !this.stSys[s.id].some(q => q.bau && q.typ === 'habitat'));
    if (frei.length) {
      const s = this.r.aus(frei), st = this.neuBauen(f, 'habitat', s.id);
      if (st) { st.einw = 0.4; st.abwehr = 1; this.melde('staat', `Neue Kolonie in ${s.name}. Gründer: ${f.name}.`, { sys: s.id, ref: st.id, rang: 1 }); return; }
    }
  }
  if (f.konto > 380000) { f.branche = this.r.aus(['energie', 'agrar']); this.investiere(f, eigene); }
};
// Polizei und Flotte auf Sollstärke halten
Z.ruesteAuf = function (f, sys) {
  const w = this.w, polizei = {}, flotte = { jaeger: 0, korvette: 0, zerstoerer: 0 };
  const zaehle = (rolle, typ, revier) => { if (rolle === 'polizei') polizei[revier] = (polizei[revier] || 0) + 1; else if (rolle === 'flotte') flotte[typ]++; };
  for (const s of w.schiffe) if (s.firma === f.id) zaehle(s.rolle, s.typ, s.revier);
  let offen = 0;
  for (const b of w.werftreihe) if (b.firma === f.id) { zaehle(b.rolle, b.typ, b.extra && b.extra.revier); if (b.rolle !== 'werk' && b.rolle !== 'schuerf') offen++; }
  if (offen >= 3) return;
  const krieg = w.kriege.some(k => k.a === f.id || k.b === f.id);
  const best = (typ, rolle, extra) => {
    if (f.konto < D.SCHIFFE[typ].preis * (krieg ? 0.6 : 1.5)) return false;
    const wf = this.werftFuer(f.id, typ, f.heimat);
    if (!wf) return false;
    this.bestelle(f.id, typ, wf, { rolle, extra });
    return true;
  };
  for (const s of sys) {
    const soll = (s.id === f.heimat ? 3 : 2) + (this.gefahr[s.id] > 0.6 ? 1 : 0);
    if ((polizei[s.id] || 0) < soll) { if (best((polizei[s.id] || 0) % 3 === 0 ? 'korvette' : 'jaeger', 'polizei', { revier: s.id })) return; }
  }
  const reich = klemme(f.konto / 500000, 0.4, 1.6), k = krieg ? 1.6 : 1;
  const soll = { zerstoerer: Math.round((0.6 + sys.length * 0.25) * reich * k), korvette: Math.round((1 + sys.length * 0.5) * reich * k), jaeger: Math.round((1 + sys.length * 0.5) * reich * k) };
  for (const typ of ['korvette', 'jaeger', 'zerstoerer']) if (flotte[typ] < Math.max(typ === 'zerstoerer' ? 1 : 2, soll[typ])) { if (best(typ, 'flotte')) return; }
};
// Wem gehört ein System? Stützpunkte zählen mehr als Habitate; bei Gleichstand bleibt es, wie es ist.
Z.pruefeBesitz = function (sysId) {
  const w = this.w, sys = w.systeme[sysId], punkte = {};
  for (const s of this.stSys[sysId]) if (!s.bau && w.firmen[s.firma].art === 'staat') punkte[s.firma] = (punkte[s.firma] || 0) + (s.typ === 'militaer' ? 3 : s.typ === 'habitat' ? 1.5 : 0);
  let best = -1, bp = 0.5;
  for (const f in punkte) if (punkte[f] > bp || (punkte[f] === bp && +f === sys.besitzer)) { bp = punkte[f]; best = +f; }
  if (best === sys.besitzer) return;
  const alt = sys.besitzer;
  sys.besitzer = best;
  if (best >= 0) this.melde('staat', alt >= 0 ? `Neue Flagge über ${sys.name}: ${w.firmen[best].kurz} statt ${w.firmen[alt].kurz}.` : `Neue Flagge über ${sys.name}: ${w.firmen[best].kurz}.`, { sys: sysId, rang: 2 });
  else this.melde('staat', `${sys.name} gehört zu niemandem mehr.`, { sys: sysId, rang: 1 });
};

// ---------- Sicherheit je System ----------
Z.gefahrNeu = function () {
  const w = this.w, v = w.regie.vorfall;
  for (let i = 0; i < w.systeme.length; i++) {
    v[i] *= 0.93;
    const s = w.systeme[i], wild = D.SYSTEMARTEN[s.art].wild;
    const krieg = w.kriege.some(k => k.zielSys === i) ? 0.6 : 0;
    this.gefahr[i] = Math.min(2.5, (wild ? 0.55 : s.besitzer < 0 ? 0.25 : 0.05) + v[i] * 0.22 + krieg);
  }
  this.wegeSicher = SF.torMatrix(w, this.geo, this.gefahr, 100);
};
Z.vorfall = function (sysId, n) { this.w.regie.vorfall[sysId] = Math.min(9, (this.w.regie.vorfall[sysId] || 0) + n); };

// ---------- Geldmenge ----------
// Steuern gleichen aus, was im Kreislauf fehlt oder zu viel wird. So gehen nie alle zugleich pleite und niemand schwimmt im Geld.
Z.finanzamt = function () {
  const w = this.w, ko = w.firmen.filter(f => f.art === 'konzern' && !f.tot);
  // Jeder Staat dreht selbst an der Steuerschraube: klamme Kassen heben sie an, volle senken sie
  for (const f of w.firmen) if (f.art === 'staat' && !f.tot) { const ziel = klemme(1 + (400000 - f.konto) / 380000, 0.7, 2.4); f.steuer = (f.steuer || 1) + klemme(ziel - (f.steuer || 1), -0.03, 0.03); }
  // Vermögenssteuer: große Kassen geben an die Staaten ab, sehr große mehr
  for (const f of ko) if (f.konto > 450000) { const s = (f.konto - 450000) * 0.012; f.konto -= s; const e = w.systeme[f.heimat].besitzer; if (e >= 0) w.firmen[e].konto += s * 0.5; }
  const frei = w.firmen[w.freie]; frei.konto += (500000 - frei.konto) * 0.05;
  for (const f of w.firmen) if (!f.tot && (f.art === 'staat' || f.art === 'konzern' || f.art === 'spieler') && this.takt % 1200 < 240) { f.verlauf.push(Math.round(this.firmenWert(f))); if (f.verlauf.length > 160) f.verlauf = f.verlauf.filter((_, i) => i % 2); }
};

// ---------- Sicherheitsnetz ----------
Z.sicherheitsnetz = function () {
  const w = this.w, z = w.zeit;
  const ko = w.firmen.filter(f => f.art === 'konzern' && !f.tot);
  // 1. Grundversorgung: Bleibt ein Gut lange knapp, baut jemand – notfalls mit Kredit der Staaten
  w.zaehler.mangel = w.zaehler.mangel || {};
  for (const typ of D.PRODUKTION) {
    const a = this.aussicht(typ), g = Object.keys(D.STATIONEN[typ].raus)[0];
    w.zaehler.mangel[typ] = a > 0.28 ? (w.zaehler.mangel[typ] || 0) + 1 : Math.max(0, (w.zaehler.mangel[typ] || 0) - 2);
    if (w.zaehler.mangel[typ] < 8) continue;
    const f = ko.filter(q => SF.BRANCHE[typ].includes(q.branche)).sort((x, y) => y.konto - x.konto)[0] || ko[0];
    if (!f) break;
    const k = this.bauKosten(typ);
    if (f.konto < k * 1.3) f.konto = k * 1.3;
    const st = this.neuBauen(f, typ);
    if (st) { w.zaehler.mangel[typ] = 0; this.melde('bau', `${G[g].name} fehlt überall. ${f.name} baut mit öffentlichem Geld ${this.aName(typ)} in ${w.systeme[st.sys].name}.`, { sys: st.sys, ref: st.id, rang: 1 }); }
    break;
  }
  // 2. Neue Konzerne, wenn zu wenige übrig sind
  if (ko.length < 7 && this.r.chance(0.25)) {
    const zahl = {}; for (const f of ko) zahl[f.branche] = (zahl[f.branche] || 0) + 1;
    const br = this.r.gewichtet(Object.keys(D.NAMEN.konzerne), b => zahl[b] ? 0.3 : 2);
    const namen = D.NAMEN.konzerne[br].filter(n => !w.firmen.some(f => f.name === n));
    const f = SF.neueFirma(w, { name: namen.length ? this.r.aus(namen) : this.r.aus(D.NAMEN.nachnamen) + ' ' + this.r.aus(['& Partner', '& Töchter', 'Orbital', 'Industrie']), art: 'konzern', branche: br, farbe: this.r.aus(D.FARBEN.konzern), konto: 380000, heimat: this.r.ganz(0, w.systeme.length - 1) });
    this.feindNeu();
    const typ = D.PRODUKTION.filter(t => SF.BRANCHE[t].includes(br)).sort((a, b) => this.aussicht(b) - this.aussicht(a))[0] || 'handel';
    if (this.neuBauen(f, typ)) this.melde('firma', `Neu am Markt: ${f.name}.`, { rang: 1 }); else f.tot = true;
  }
  // 3. Werft und Handelsposten müssen bleiben
  for (const typ of ['werft', 'handel']) if (w.stationen.filter(s => s.typ === typ).length < (typ === 'werft' ? 2 : 3)) {
    const st = w.firmen.filter(q => q.art === 'staat' && !q.tot).sort((a, b) => b.konto - a.konto)[0];
    if (st) { st.konto = Math.max(st.konto, this.bauKosten(typ) * 1.2); this.neuBauen(st, typ); }
    break;
  }
  // 4. Rohstoffe: Sind die Felder eines Guts fast leer, wird irgendwo ein neues gefunden
  for (const g of D.ROHSTOFFE) {
    const fe = w.felder.filter(f => f.gut === g), rest = fe.reduce((q, f) => q + f.menge, 0), max = fe.reduce((q, f) => q + f.max, 0);
    if (rest < max * 0.3 && this.r.chance(0.12)) this.neuerFund(g);
  }
  // Ausgeschöpfte Zusatzfelder verschwinden irgendwann von der Karte
  for (const f of w.felder.slice()) if (f.fund && f.menge < f.max * 0.03) { w.felder.splice(w.felder.indexOf(f), 1); this.felder.delete(f.id); }
  // 5. Staaten: Es braucht mindestens zwei, und keiner darf alles schlucken
  const st = w.firmen.filter(f => f.art === 'staat' && !f.tot);
  const groesster = st.map(f => ({ f, n: w.systeme.filter(s => s.besitzer === f.id).length })).sort((a, b) => b.n - a.n)[0];
  if (groesster && z > 3600 && this.r.chance(st.length < 2 || groesster.n > 6 ? 0.08 : groesster.n > 4 ? 0.014 : 0)) this.abspaltung(groesster.f);
  // Lücke auf der Karte: eine freie Stadt erklärt sich zum Staat
  if (st.length < 4 && z > 3600 && this.r.chance(st.length < 3 ? 0.03 : 0.006)) this.unabhaengig();
};
Z.neuerFund = function (g) {
  const w = this.w, r = this.r;
  const s = r.aus(w.systeme.filter(q => w.felder.filter(f => f.sys === q.id).length < 5));
  if (!s) return null;
  const wi = r.z() * 6.28, d = r.von(2000, 4000), menge = r.ganz(18, 46) * 1000;
  const f = SF.neuesFeld(w, s.id, g, Math.cos(wi) * d, Math.sin(wi) * d, 330 + menge / 250, menge, r);
  f.fund = true;
  this.felder.set(f.id, f);
  this.melde('fund', `Neues Feld in ${s.name} entdeckt: ${f.name}, ${G[g].name}, rund ${Math.round(menge / 1000)}.000 t.`, { sys: s.id, x: f.x, y: f.y, ref: f.id, rang: 1 });
  return f;
};
Z.abspaltung = function (alt) {
  const w = this.w, r = this.r;
  const sys = w.systeme.filter(s => s.besitzer === alt.id && s.id !== alt.heimat).sort((a, b) => this.spruenge[alt.heimat][b.id] - this.spruenge[alt.heimat][a.id]);
  if (!sys.length) return;
  const weg = sys.slice(0, Math.max(1, Math.floor(sys.length / 2)));
  const namen = D.NAMEN.staaten.filter(n => !w.firmen.some(f => f.kurz === n[1].replace('{S}', weg[0].name)));
  const [lang, kurz] = r.aus(namen.length ? namen : D.NAMEN.staaten);
  const farben = D.FARBEN.staat.filter(c => !w.firmen.some(f => f.art === 'staat' && !f.tot && f.farbe === c));
  const f = SF.neueFirma(w, { name: lang.replace('{S}', weg[0].name), kurz: kurz.replace('{S}', weg[0].name), art: 'staat', farbe: farben.length ? r.aus(farben) : r.aus(D.FARBEN.staat), konto: Math.max(260000, alt.konto * 0.4), heimat: weg[0].id });
  alt.konto *= 0.6;
  for (const s of weg) for (const st of this.stSys[s.id].slice()) if (st.firma === alt.id) st.firma = f.id;
  for (const s of w.schiffe) if (s.firma === alt.id && ((s.heimat && this.st.get(s.heimat) && this.st.get(s.heimat).firma === f.id) || (s.rolle === 'polizei' && weg.some(q => q.id === s.revier)))) s.firma = f.id;
  // ein Teil der Flotte läuft über
  w.schiffe.filter(s => s.firma === alt.id && s.rolle === 'flotte').forEach((s, i) => { if (i % 2) { s.firma = f.id; this.loeschePlan(s); } });
  this.feindNeu(); this.stationenGeaendert();
  for (const s of weg) s.besitzer = f.id;
  this.setzeBez(alt.id, f.id, -45);
  this.melde('staat', `Aufstand: ${weg.map(s => s.name).join(', ')} ${weg.length > 1 ? 'sagen' : 'sagt'} sich von ${alt.name} los. Neu auf der Karte: ${f.name}.`, { sys: weg[0].id, rang: 2 });
};
Z.unabhaengig = function () {
  const w = this.w, r = this.r;
  const s = r.aus(w.systeme.filter(q => q.besitzer < 0 && !D.SYSTEMARTEN[q.art].wild && this.stSys[q.id].some(x => x.typ === 'habitat' && !x.bau && w.firmen[x.firma].art === 'konzern')));
  if (!s) return;
  const frei = D.NAMEN.staaten.filter(n => !w.firmen.some(f => f.kurz === n[1].replace('{S}', s.name))), [lang, kurz] = r.aus(frei.length ? frei : D.NAMEN.staaten);
  const farben = D.FARBEN.staat.filter(c => !w.firmen.some(f => f.art === 'staat' && !f.tot && f.farbe === c));
  const f = SF.neueFirma(w, { name: lang.replace('{S}', s.name), kurz: kurz.replace('{S}', s.name), art: 'staat', farbe: farben.length ? r.aus(farben) : r.aus(D.FARBEN.staat), konto: 520000, heimat: s.id });
  this.feindNeu();
  for (const st of this.stSys[s.id].slice()) if (st.typ === 'habitat' && w.firmen[st.firma].art === 'konzern') this.wechsleBesitzer(st, f.id);
  s.besitzer = f.id;
  this.melde('staat', `${s.name} erklärt sich für unabhängig. Neu auf der Karte: ${f.name}.`, { sys: s.id, rang: 2 });
  this.neuBauen(f, 'militaer', s.id);
};
SF.geld = n => Math.round(n).toLocaleString('de-DE') + ' Cr';
})(globalThis.SF = globalThis.SF || {});
