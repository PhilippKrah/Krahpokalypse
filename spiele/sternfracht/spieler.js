// Sternfracht – das Unternehmen des Spielers: Befehle, Einkauf, Bau, Ruf, Kredit, Meilensteine, Bilanz.
//
// Befehle stehen in s.auftrag ({ art, … }). Daueraufträge merkt sich das Schiff zusätzlich in s.dauer und kehrt nach
// einer einmaligen Aufgabe von selbst dorthin zurück. Alle Funktionen, die etwas kosten oder schiefgehen können,
// liefern { ok, text } – die Oberfläche zeigt den Text an.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme;
const Z = SF.Sim.prototype;
const ja = text => ({ ok: true, text: text || '' }), nein = text => ({ ok: false, text });
const kampf = s => D.SCHIFFE[s.typ].rolle === 'kampf';

const DAUER = { handel: 1, route: 1, versorgen: 1, abbau: 1, jagd: 1, bewachen: 1, begleiten: 1, ueberfall: 1 };
SF.DAUERAUFTRAG = DAUER;
const KOPFGELD = { jaeger: 1500, korvette: 5000, zerstoerer: 20000 };

// ---------- Gründung ----------
Z.gruendeSpieler = function (o) {
  const w = this.w;
  // Startplatz: sicherer Handelsposten, von dem aus ein Kurier sofort etwas verdienen kann
  let ort = null, wert = -Infinity;
  for (const st of w.stationen) {
    if (st.typ !== 'handel' || st.bau) continue;
    const l = this.geschaefte({ sys: st.sys, x: st.x, y: st.y, firma: w.freie, platz: D.SCHIFFE.kurier.laderaum, geld: R.startGeld, radius: 1, v: 150 }, 4);
    const p = l.reduce((q, a) => q + a.wert * 60, 0) - this.gefahr[st.sys] * 900 + (w.systeme[st.sys].besitzer >= 0 ? 150 : 0);
    if (p > wert) { wert = p; ort = st; }
  }
  const f = SF.neueFirma(w, { name: o.name || 'Sternfracht', kurz: o.name || 'Sternfracht', art: 'spieler', farbe: o.farbe || D.FARBEN.spieler[0], konto: R.startGeld, heimat: ort.sys, kredit: 0, meilensteine: {}, buch: {}, fenster: {}, minuten: [], schutz: {}, stat: { umsatz: 0, piraten: 0, beute: 0 } });
  w.spieler = f.id;
  for (const q of w.firmen) if (q.art === 'piraten') this.setzeBez(f.id, q.id, -30);
  this.setzeBez(f.id, w.freie, 5);
  const s = this.neuesEigenes('kurier', ort);
  w.regie.letzterAngriff = w.zeit; w.regie.naechsterAuftrag = Math.max(w.regie.naechsterAuftrag || 0, w.zeit + 240);
  this.feindNeu();
  this.melde('firma', `${f.name} ist gegründet. Das ganze Unternehmen heißt „${s.name}“ und liegt in ${w.systeme[ort.sys].name} am Dock.`, { sys: ort.sys, ref: s.id, rang: 1, eigen: true });
  return f;
};
Z.neuesEigenes = function (typ, st, o) {
  const s = SF.neuesSchiff(this.w, typ, this.w.spieler, 'spieler', st.sys, st.x, st.y, this.r, Object.assign({ dock: st.id, warte: 0 }, o || {}));
  this.liegeplatz(s, st); s.px = s.x; s.py = s.y; s._eigen = 1;
  this.sf.set(s.id, s);
  this.chronik(s, `In Dienst gestellt in ${this.w.systeme[st.sys].name}`);
  return s;
};
Z.richteSpielerEin = function () { const w = this.w; if (w.spieler) for (const s of w.schiffe) if (s.firma === w.spieler) s._eigen = 1; };
Z.meine = function () { return this.w.schiffe.filter(s => s.firma === this.w.spieler && !s.tot); };
Z.meineStationen = function () { return this.w.stationen.filter(s => s.firma === this.w.spieler); };
Z.ich = function () { return this.w.spieler ? this.w.firmen[this.w.spieler] : null; };
Z.reichweite = function (s) { return this.stufe(s); };

// ---------- Befehle ----------
Z.befiehl = function (s, a) {
  this.loeschePlan(s);
  s.feind = 0; s.flucht = null; s.meidet = 0; s.folgt = 0; s.form = 0; s.gruppeV = 0; s.leer = 0; s.hinweis = ''; s.ab = 0;
  s.rolle = 'spieler'; s.auftrag = a || null;
  if (!a || a.art === 'flieg' || a.art === 'halt') s.dauer = null; else if (DAUER[a.art]) s.dauer = a;
  if (s.warte > 0.5) s.warte = 0.5;
  s.gemeldet = 0;
};
Z.auftragFertig = function (s, text) {
  const war = s.auftrag;
  s.auftrag = s.dauer && s.dauer !== war ? s.dauer : null;
  s.hinweis = '';
  if (!s.auftrag) {
    s.dauer = null;
    if (!s.gemeldet && war && war.art !== 'flieg') { s.gemeldet = 1; this.melde('schiff', text || `„${s.name}“ ist fertig und wartet auf Befehle.`, { sys: s.sys, ref: s.id, rang: 1, eigen: true }); }
  }
  s.warte = 0.5;
};
Z.auftragFahrt = function (s) {
  const a = s.auftrag;
  if (!a) return;
  if (a.art === 'route') {
    a.fahrten = (a.fahrten || 0) + 1;
    if (a.fahrten >= 10 && !a.einmal) this.erreicht('route');
    if (a.einmal) this.auftragFertig(s, `„${s.name}“ hat geliefert und wartet auf Befehle.`);
  }
};

Z.denkeSpieler = function (s) {
  const a = s.auftrag, T = D.SCHIFFE[s.typ], F = this.w.firmen[s.firma], w = this.w;
  if (s.rueckzug) { if (s.dock) s.rueckzug = 0; else { this.ziehZurueck(s); s.warte = 2; return; } }
  switch (a.art) {
    case 'handel': {
      const weit = this.reichweite(s);
      if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, null, Math.max(2, weit))) return;
      const l = this.bestesGeschaeft({ sys: s.sys, x: s.x, y: s.y, firma: s.firma, platz: T.laderaum, geld: F.konto, radius: weit, v: T.v, sicher: true }, 1);
      if (l.length && l[0].summe > 30) { s.leer = 0; s.hinweis = ''; this.nimmGeschaeft(s, l[0]); return; }
      s.leer = (s.leer || 0) + 1;
      s.hinweis = F.konto < 400 ? 'Kein Geld für Ware' : 'Findet in Reichweite kein Geschäft';
      if (s.leer % 5 === 4) {                      // woanders umsehen
        const p = this.r.aus(w.stationen.filter(q => q.typ === 'handel' && !q.bau && q.id !== s.dock && this.spruenge[s.sys][q.sys] <= weit && this.darfDocken(s.firma, q)));
        if (p) { this.setzePlan(s, [['zu', p.id]]); return; }
      }
      return this.warteAnBord(s, 7);
    }
    case 'route': return this.denkeRoute(s, a, T, F);
    case 'geschaeft': {                            // einmal: { von, nach, ware: [[Gut, Menge], …] }
      const von = this.st.get(a.von), nach = this.st.get(a.nach);
      if (!a.los && this.ladungSumme(s) >= 1 && this.loescheLadung(s, null, 99)) return;
      if (!a.los && von && nach && this.darfDocken(s.firma, von) && this.darfDocken(s.firma, nach)) {
        a.los = 1; this.setzePlan(s, [['zu', von.id]].concat(a.ware.map(([g, n]) => ['kauf', von.id, g, n]), [['zu', nach.id]], a.ware.map(([g, n]) => ['verk', nach.id, g, n])));
        return;
      }
      if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, null, 99)) return;
      return this.auftragFertig(s, `„${s.name}“ hat geliefert und wartet auf Befehle.`);
    }
    case 'versorgen': {
      const st = this.st.get(a.st);
      if (!st || st.firma !== s.firma) { if (s.dauer === a) s.dauer = null; return this.auftragFertig(s, `„${s.name}“ hat keine Station mehr zu versorgen.`); }
      s.hinweis = '';
      if (st.bau) return this.versorgeBaustelle(s, st);
      return this.denkeWerk(s, st);
    }
    case 'abbau': {
      let st = a.st ? this.st.get(a.st) : null;
      if (st && st.firma !== s.firma) st = null;
      s.hinweis = '';
      this.denkeSchuerf(s, st && !st.bau ? st : null, a.gut, a.feld, Math.max(2, this.reichweite(s)));
      if (!s.plan.length || s.plan[0][0] === 'warte') s.hinweis = st ? 'Lager ist voll' : 'Findet kein lohnendes Feld';
      return;
    }
    case 'flieg': {
      if (a.st) { const st = this.st.get(a.st); if (st && s.dock !== st.id && !a.da) { a.da = 1; this.setzePlan(s, [['zu', st.id]]); return; } }
      else if (!a.da) { a.da = 1; this.setzePlan(s, [['ort', a.sys, a.x, a.y]]); return; }
      s.auftrag = null; s.warte = 1; return;
    }
    case 'halt': {
      if (!s.dock && !a.da) { a.da = 1; const st = this.naechsteStation(s); if (st) { this.setzePlan(s, [['zu', st.id]]); return; } }
      s.auftrag = null; s.warte = 1; return;
    }
    case 'verkaufen':
      if (this.ladungSumme(s) < 1 || !this.loescheLadung(s, null, 99)) return this.auftragFertig(s, `„${s.name}“ hat alles verkauft und wartet auf Befehle.`);
      return;
    case 'bergen': {
      const b = this.freierRaum(s) >= 1 && w.behaelter.filter(q => q.sys === a.sys && Math.hypot(q.x - a.x, q.y - a.y) < 1800).sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y))[0];
      if (b) { this.setzePlan(s, [['bergen', b.id]]); return; }
      if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, null, 99)) return;
      return this.auftragFertig(s, `„${s.name}“ hat geborgen, was zu holen war.`);
    }
    case 'begleiten': {
      const f = this.sf.get(a.schiff);
      if (!f || f.tot || f.id === s.id || f.folgt === s.id) { s.dauer = null; return this.auftragFertig(s, `„${s.name}“ hat niemanden mehr zu begleiten.`); }
      const belegt = this.meine().filter(q => q.folgt === f.id && q !== s).map(q => q.platz);
      s.platz = 1; while (belegt.includes(s.platz)) s.platz++;
      s.folgt = f.id; s.form = 0; s.warte = 0;
      return;
    }
    case 'bewachen': {
      const m = a.st ? this.st.get(a.st) : a;
      if (!m) { s.dauer = null; return this.auftragFertig(s); }
      if (s.huelle < T.huelle * 0.55) { this.ziehZurueck(s); return; }
      const wi = this.r.z() * 6.28, d = this.r.von(350, 800);
      this.setzePlan(s, [['ort', m.sys, Math.round(m.x + Math.cos(wi) * d), Math.round(m.y + Math.sin(wi) * d)], ['warte', this.r.von(3, 8)]]);
      return;
    }
    case 'jagd': return this.denkeJagd(s, a, T);
    case 'angriff': case 'erobern': case 'pluendern': {
      const z = this.sf.get(a.ziel) || this.st.get(a.ziel);
      if (!z || z.tot || z.firma === s.firma) return this.auftragFertig(s);
      // Lager aufgebrochen: einsammeln, was herumtreibt, und verkaufen
      if (a.art === 'pluendern' && w.zeit - (z.gepluendert || -9999) < 300) return this.befiehl(s, { art: 'bergen', sys: z.sys, x: z.x, y: z.y });
      const statt = !z.plan;
      if (s.sys !== z.sys || Math.hypot(z.x - s.x, z.y - s.y) > 1300) { const p = statt ? this.punktNeben(z, 700) : z; this.setzePlan(s, [['ort', z.sys, Math.round(p.x), Math.round(p.y)]]); return; }
      if (!statt && (z.dock || z.bahn)) { s.warte = 1; s.hinweis = z.dock ? 'Ziel liegt am Dock' : 'Ziel ist auf dem Highway'; return; }
      s.hinweis = ''; this.greifeAn(s, z.id); s.warte = 0;
      return;
    }
    case 'ueberfall': return this.denkeUeberfall(s, a, T);
  }
  this.auftragFertig(s);
};

// Feste Route: laden, liefern, auf Wunsch mit Rückfracht
Z.denkeRoute = function (s, a, T, F) {
  const von = this.st.get(a.von), nach = this.st.get(a.nach);
  if (!von || !nach) { s.dauer = null; return this.auftragFertig(s, `Die Route von „${s.name}“ gibt es nicht mehr: Eine Station fehlt.`); }
  if (!this.darfDocken(s.firma, von) || !this.darfDocken(s.firma, nach)) { s.hinweis = 'Hafen gesperrt'; if (a.einmal) return this.auftragFertig(s); return this.warteAnBord(s, 15); }
  // Was nicht zur Route gehört, wird zuerst verkauft
  for (const g in s.ladung) if (g !== a.g && s.ladung[g] >= 1) { const nur = s.ladung; if (this.loescheLadung(s, null, 99)) return; s.ladung = nur; break; }
  const an = Math.floor(s.ladung[a.g] || 0);
  if (an >= 1) {
    const platz = nach._L[a.g] && nach._L[a.g].rein ? nach._L[a.g].kap - (nach.lager[a.g] || 0) : 0;
    if (platz < Math.min(an, 5)) { s.hinweis = 'Ziel ist voll'; if (a.einmal) { s.auftrag = { art: 'verkaufen' }; s.warte = 0.5; return; } return s.dock === nach.id ? void (s.warte = 8) : this.setzePlan(s, [['zu', nach.id], ['warte', 5]]); }
    s.hinweis = ''; this.setzePlan(s, [['zu', nach.id], ['verk', nach.id, a.g, Math.floor(Math.min(an, platz))]]);
    return;
  }
  if (!von._L[a.g] || !von._L[a.g].raus || !nach._L[a.g] || !nach._L[a.g].rein) { s.dauer = null; return this.auftragFertig(s, `Die Route von „${s.name}“ geht nicht mehr auf.`); }
  const voll = Math.min(T.laderaum, a.n || 9999);
  const da = (von.lager[a.g] || 0) - (von._geht[a.g] || 0), platz = nach._L[a.g].kap - (nach.lager[a.g] || 0) - (nach._kommt[a.g] || 0);
  let n = Math.floor(Math.min(voll, da, platz));
  const eigenVon = von.firma === s.firma, eigenNach = nach.firma === s.firma;
  if (!eigenVon) n = Math.min(n, Math.floor(F.konto / (this.preisKauf(von, a.g, n) * 1.03)));
  const warte = text => { s.hinweis = text; if (a.einmal) { this.auftragFertig(s, `„${s.name}“ kann das Geschäft nicht machen: ${text}.`); return; } if (s.dock === von.id) s.warte = 7; else this.setzePlan(s, [['zu', von.id], ['warte', 4]]); };
  if (n < Math.min(8, voll * 0.4)) return warte(F.konto < 300 && !eigenVon ? 'Kein Geld für Ware' : da < 8 ? 'Wartet auf Ware' : 'Ziel ist voll');
  if (!eigenVon && !eigenNach && !a.einmal && this.preisVerkauf(nach, a.g, n) < this.preisKauf(von, a.g, n)) return warte('Rechnet sich gerade nicht');
  s.hinweis = '';
  const plan = [['zu', von.id], ['kauf', von.id, a.g, n], ['zu', nach.id], ['verk', nach.id, a.g, n]];
  if (a.rueck && nach._L[a.rueck] && nach._L[a.rueck].raus && von._L[a.rueck] && von._L[a.rueck].rein) {
    const m = Math.floor(Math.min(T.laderaum, (nach.lager[a.rueck] || 0) - (nach._geht[a.rueck] || 0), von._L[a.rueck].kap - (von.lager[a.rueck] || 0) - (von._kommt[a.rueck] || 0)));
    if (m >= 8 && (eigenVon || eigenNach || this.preisVerkauf(von, a.rueck, m) > this.preisKauf(nach, a.rueck, m))) plan.push(['kauf', nach.id, a.rueck, m], ['zu', von.id], ['verk', von.id, a.rueck, m]);
  }
  this.setzePlan(s, plan);
};
Z.versorgeBaustelle = function (s, st) {
  if (this.ladungSumme(s) >= 1 && this.loescheLadung(s, st, 4)) return;
  const T = D.SCHIFFE[s.typ], M = st.bau.material;
  let best = null, bw = Infinity;
  for (const g in M) {
    const fehlt = M[g] - (st.lager[g] || 0) - (st._kommt[g] || 0);
    if (fehlt < 1) continue;
    for (const a of this.verk[g]) {
      if (!this.darfDocken(s.firma, a)) continue;
      const n = Math.ceil(Math.min(fehlt, T.laderaum, (a.lager[g] || 0) - (a._geht[g] || 0)));
      if (n < Math.min(fehlt, 8)) continue;
      const p = (this.zeitVon(s.sys, s.x, s.y, a, T.v) + this.reisezeit(a, st)) / 90 + this.preisKauf(a, g, n) / G[g].preis * (a.firma === s.firma ? 0.3 : 1) - n / T.laderaum;
      if (p < bw) { bw = p; best = [['zu', a.id], ['kauf', a.id, g, n], ['zu', st.id], ['verk', st.id, g, n]]; }
    }
  }
  if (best) this.setzePlan(s, best); else if (s.dock === st.id) s.warte = 6; else this.setzePlan(s, [['zu', st.id], ['warte', 4]]);
};
// Piratenjagd: dorthin, wo es zuletzt geknallt hat, oder einem bestimmten Schiff hinterher
Z.denkeJagd = function (s, a, T) {
  const w = this.w;
  if (s.huelle < T.huelle * 0.55) { this.ziehZurueck(s); return; }
  s.hinweis = '';
  if (a.schiff) {
    const z = this.sf.get(a.schiff);
    if (!z || z.tot) { if (s.dauer === a) s.dauer = null; return this.auftragFertig(s); }
    if (s.sys === z.sys && !z.dock && !z.bahn && Math.hypot(z.x - s.x, z.y - s.y) < this.sicht(s.sys, 1500)) { this.greifeAn(s, z.id); return; }
    if (z.dock) { s.hinweis = 'Ziel hat sich versteckt'; const p = this.punktNeben(z, 1500); this.setzePlan(s, [['ort', z.sys, p.x, p.y], ['warte', 8]]); return; }
    s.hinweis = ''; this.setzePlan(s, [['ort', z.sys, Math.round(z.x), Math.round(z.y)]]); return;
  }
  const weit = this.reichweite(s) + 1;
  const sys = this.r.gewichtet(w.systeme.filter(q => this.spruenge[s.sys][q.id] <= weit && !(a.weg && a.weg[0] === q.id && a.weg[1] > w.zeit)), q => (0.15 + w.regie.vorfall[q.id]) / (1 + this.spruenge[s.sys][q.id] * 0.5));
  if (!sys) { s.warte = 5; return; }
  const orte = w.tore.filter(t => t.sys === sys.id).concat(w.felder.filter(f => f.sys === sys.id), this.stSys[sys.id].filter(q => q.typ !== 'nest'));
  const plan = [];
  for (let i = 0; i < 3; i++) { const p = this.punktNeben(this.r.aus(orte), this.r.von(300, 700)); plan.push(['ort', sys.id, p.x, p.y], ['warte', this.r.von(4, 12)]); }
  this.setzePlan(s, plan);
};
// Selbst Pirat sein: auflauern, Ladung erzwingen, einsammeln, verkaufen
Z.denkeUeberfall = function (s, a, T) {
  const w = this.w;
  if (s.huelle < T.huelle * 0.5) { this.ziehZurueck(s); return; }
  const b = this.freierRaum(s) >= 3 && w.behaelter.filter(q => q.sys === s.sys && Math.hypot(q.x - s.x, q.y - s.y) < 1800).sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y))[0];
  if (b) { this.setzePlan(s, [['bergen', b.id]]); return; }
  if (this.ladungSumme(s) >= T.laderaum * 0.5 && this.loescheLadung(s, null, 99)) return;
  if (s.sys === a.sys && !s.bahn && !s.dock) {
    const wir = this.kraftVon(this.imSys[s.sys].filter(q => q.firma === s.firma && kampf(q) && !q.dock && Math.hypot(q.x - s.x, q.y - s.y) < 900));
    let best = null, bw = 0;
    for (const z of this.imSys[s.sys]) {
      if (z.firma === s.firma || z.tot || z.dock || z.bahn || kampf(z) || z.verschont > w.zeit) continue;
      const d = Math.hypot(z.x - s.x, z.y - s.y);
      if (d > this.sicht(s.sys, 1500)) continue;
      let wert = 0; for (const g in z.ladung) wert += z.ladung[g] * G[g].preis;
      if (wert < 500) continue;
      const schutz = this.imSys[s.sys].filter(q => !q.tot && !q.dock && !q.bahn && kampf(q) && q.firma !== s.firma && w.firmen[q.firma].art !== 'piraten' && Math.hypot(q.x - z.x, q.y - z.y) < 1000);
      if (schutz.length && this.kraftVon(schutz) > wir * 0.8) continue;
      const p = Math.sqrt(wert) / (d + 400);
      if (p > bw) { bw = p; best = z; }
    }
    if (best) { s.hinweis = ''; this.greifeAn(s, best.id); return; }
    s.hinweis = 'Lauert'; s.warte = 1.5;
    a.warten = (a.warten || 0) + 1;
    if (a.warten % 40 !== 0) return;
  }
  const f = w.firmen[s.firma], l = this.lauerplatz({ id: f.id }, { sys: a.sys }, a.sys);
  if (l) this.setzePlan(s, [['ort', a.sys, l.x, l.y]]); else s.warte = 5;
};

// ---------- Kaufen und Verkaufen ----------
Z.kaufeSchiff = function (typ, st, o) {
  const f = this.ich(), T = D.SCHIFFE[typ];
  if (!st || st.typ !== 'werft' || st.bau) return nein('Hier gibt es keine Werft');
  if (!this.darfDocken(f.id, st)) return nein('Diese Werft lässt dich nicht andocken');
  const eigen = st.firma === f.id;
  if (typ === 'zerstoerer' && !eigen && this.bez(f.id, st.firma) < R.rufZerstoerer) return nein(`Zerstörer bekommt nur, wem man traut (Ruf ab ${R.rufZerstoerer})`);
  if (!eigen && f.konto < T.preis) return nein(`Es fehlen ${SF.geld(T.preis - f.konto)}`);
  this.bestelle(f.id, typ, st, { rolle: 'spieler', auftrag: o && o.auftrag || null });
  return ja(`${T.name} bestellt`);
};
Z.nachStapellauf = function (s, st, best) {
  if (s.firma !== this.w.spieler) return;
  s._eigen = 1; s.rolle = 'spieler';
  this.chronik(s, `Stapellauf in ${this.w.systeme[st.sys].name}`);
  if (best.auftrag) this.befiehl(s, best.auftrag);
  this.melde('schiff', `„${s.name}“ ist fertig. ${D.SCHIFFE[s.typ].name}, ${this.w.systeme[st.sys].name}, bereit zum Ablegen.`, { sys: st.sys, ref: s.id, rang: 2, eigen: true });
  this.pruefeMeilensteine();
};
Z.kaufeGebraucht = function (id) {
  const w = this.w, f = this.ich(), a = (w.gebraucht || []).find(q => q.id === id);
  if (!a) return nein('Schon weg');
  const st = this.st.get(a.st);
  if (!st || !this.darfDocken(f.id, st)) return nein('Dieser Hafen lässt dich nicht andocken');
  if (f.konto < a.preis) return nein(`Es fehlen ${SF.geld(a.preis - f.konto)}`);
  w.gebraucht = w.gebraucht.filter(q => q !== a);
  this.zahle(f.id, st.firma, a.preis, 'schiffe');
  const s = this.neuesEigenes(a.typ, st, { huelle: Math.round(D.SCHIFFE[a.typ].huelle * a.huelle), fahrten: a.fahrten || 0 });
  if (a.name) s.name = a.name;
  this.pruefeMeilensteine();
  return Object.assign(ja(`„${s.name}“ gehört jetzt dir`), { schiff: s });
};
Z.verkaufspreis = function (s) { return Math.round(this.schiffWert(s) * 0.88 / 50) * 50; };
Z.verkaufeSchiff = function (s) {
  const st = this.st.get(s.dock);
  if (!st || (st.typ !== 'werft' && st.typ !== 'handel')) return nein('Verkaufen geht nur an einer Werft oder einem Handelsposten');
  const p = this.verkaufspreis(s), f = this.ich();
  f.konto += p; this.buche(f.id, 'schiffe', p);
  this.loeschePlan(s); s.tot = true; this._tote = true;
  return ja(`„${s.name}“ verkauft für ${SF.geld(p)}`);
};

// ---------- Stationen ----------
// null = hier darf gebaut werden, sonst der Grund. Feindliche Geschütze in Reichweite sind auch einer – selbst wenn das Nest bisher niemand kannte.
Z.pruefeBauplatz = function (sysId, x, y) {
  const w = this.w, p = SF.bauplatzFrei(w, sysId, x, y, this.geo[sysId]);
  if (p) return p;
  for (const st of this.stSys[sysId]) if (st.abwehr && this.istFeind(w.spieler, st.firma) && Math.hypot(st.x - x, st.y - y) < D.ABWEHR[st.abwehr].reichweite + 250) return st.typ === 'nest' && !st.entdeckt ? 'Die Sensoren zeigen hier etwas, das nicht auf der Karte steht' : 'In Schussweite einer feindlichen Station';
  return null;
};
Z.baueStation = function (typ, sysId, x, y) {
  const w = this.w, f = this.ich(), preis = this.rohbau(typ, true), b = w.systeme[sysId].besitzer;
  if (b >= 0 && this.bez(f.id, b) < R.rufBauen) return nein(`${w.firmen[b].name} gibt dir hier keine Genehmigung`);
  if (f.konto < preis) return nein(`Es fehlen ${SF.geld(preis - f.konto)}`);
  const platz = this.pruefeBauplatz(sysId, x, y);
  if (platz) return nein(platz);
  f.konto -= preis; this.buche(f.id, 'bau', -preis);
  const st = this.legeBaustelleAn(f.id, typ, sysId, Math.round(x), Math.round(y));
  this.melde('bau', `Baubeginn in ${w.systeme[sysId].name}: ${this.stName(st)}. Jetzt fehlt noch Material.`, { sys: sysId, ref: st.id, rang: 1, eigen: true });
  return Object.assign(ja('Baustelle angelegt'), { station: st });
};
Z.baueEigeneAus = function (st) {
  const f = this.ich(), k = this.ausbauKosten(st);
  if (st.stufe >= 3) return nein('Größer geht es nicht');
  if (st.bau) return nein('Hier wird schon gebaut');
  if (f.konto < k.geld) return nein(`Es fehlen ${SF.geld(k.geld - f.konto)}`);
  this.baueAus(st);
  return ja('Der Ausbau beginnt, sobald Material da ist');
};
Z.ruesteStation = function (st) {
  const f = this.ich(), A = D.ABWEHR[st.abwehr + 1];
  if (!A) return nein('Mehr Geschütze passen nicht dran');
  if (f.konto < A.preis) return nein(`Es fehlen ${SF.geld(A.preis - f.konto)}`);
  f.konto -= A.preis; this.buche(f.id, 'bau', -A.preis); st.abwehr++;
  return ja(`${A.name[0].toUpperCase() + A.name.slice(1)} sind einsatzbereit`);
};
// Preis für eine fremde Station: zum Verkauf stehende zum ausgeschriebenen Preis, andere nur mit Aufschlag und gutem Ruf
Z.uebernahmePreis = function (st) {
  const f = this.ich(), e = this.w.firmen[st.firma];
  if (st.firma === f.id) return null;
  if (st.verkauf) return { preis: st.verkauf.preis, notverkauf: true };
  if (e.art !== 'konzern' || st.bau || ['werft', 'habitat', 'militaer', 'nest'].includes(st.typ)) return null;
  return { preis: Math.round(this.stationWert(st) * 2.1 / 1000) * 1000, ruf: 25 };
};
Z.kaufeStation = function (st) {
  const f = this.ich(), a = this.uebernahmePreis(st);
  if (!a) return nein('Diese Station ist unverkäuflich');
  if (a.ruf && this.bez(f.id, st.firma) < a.ruf) return nein(`Dafür brauchst du einen Ruf von ${a.ruf} bei ${this.w.firmen[st.firma].name}`);
  if (this.istFeind(f.id, st.firma)) return nein('Mit Feinden wird nicht verhandelt');
  if (f.konto < a.preis) return nein(`Es fehlen ${SF.geld(a.preis - f.konto)}`);
  this.zahle(f.id, st.firma, a.preis, 'stationen');
  this.wechsleBesitzer(st, f.id);
  if (a.notverkauf) this.erreicht('schnapp');
  this.melde('verkauf', `${this.stName(st)} in ${this.w.systeme[st.sys].name} gehört jetzt dir.`, { sys: st.sys, ref: st.id, rang: 2, eigen: true });
  this.pruefeMeilensteine();
  return ja('Gekauft');
};
Z.verkaufeStation = function (st) {
  const f = this.ich(), p = Math.round(this.stationWert(st) * 0.6 / 100) * 100;
  if (st.bau && !st.bau.ausbau) { f.konto += p; this.buche(f.id, 'stationen', p); this.entferneStation(st); return ja(`Baustelle aufgegeben, ${SF.geld(p)} zurück`); }
  const k = this.w.firmen.filter(q => q.art === 'konzern' && !q.tot && q.konto > p * 1.2).sort((a, b) => ((SF.BRANCHE[st.typ] || []).includes(b.branche) ? 1 : 0) - ((SF.BRANCHE[st.typ] || []).includes(a.branche) ? 1 : 0) || b.konto - a.konto)[0];
  if (!k) return nein('Zurzeit will sie niemand haben');
  this.zahle(k.id, f.id, p, 'stationen');
  for (const s of this.meine()) if ((s.auftrag && s.auftrag.st === st.id) || (s.dauer && s.dauer.st === st.id)) { s.dauer = null; this.befiehl(s, null); }
  this.wechsleBesitzer(st, k.id);
  return ja(`${k.name} zahlt ${SF.geld(p)}`);
};

// ---------- Ruf ----------
Z.rufAendern = function (firma, n) {
  const sp = this.w.spieler;
  if (!sp || firma === sp || firma < 0 || firma === undefined) return;
  this.setzeBez(sp, firma, this.bez(sp, firma) + n);
};
Z.rufHandel = function (firma, summe) {
  const sp = this.w.spieler, b = this.bez(sp, firma);
  this.rufAendern(firma, summe / 12000 * Math.max(0, 1 - Math.max(0, b) / 60));
};
Z.strafe = function (firma) { const b = this.bez(this.w.spieler, firma); return b < -5 ? Math.round((b * b * 4 + 2000) / 100) * 100 : 0; };
Z.zahleStrafe = function (firma) {
  const f = this.ich(), k = this.strafe(firma);
  if (!k) return nein('Hier ist nichts offen');
  if (f.konto < k) return nein(`Es fehlen ${SF.geld(k - f.konto)}`);
  this.zahle(f.id, firma, k, 'strafen');
  this.setzeBez(f.id, firma, 0);
  const a = Math.min(f.id, firma) + '_' + Math.max(f.id, firma);
  delete this.w.fehden[a];
  this.feindNeu();
  return ja('Schwamm drüber');
};
Z.schutzgeld = function () { return Math.round((1500 + Math.max(0, this.firmenWert(this.ich())) * 0.03) / 100) * 100; };
Z.zahleSchutzgeld = function (clan) {
  const f = this.ich(), k = this.schutzgeld();
  if (f.konto < k) return nein(`Es fehlen ${SF.geld(k - f.konto)}`);
  this.zahle(f.id, clan, k, 'strafen');
  f.schutz[clan] = this.w.zeit + 1800;
  return ja('Dreißig Minuten Ruhe. Darauf geben sie ihr Wort');
};
Z.geschuetzt = function (clan) { const f = this.ich(); return !!(f && f.schutz && f.schutz[clan] > this.w.zeit); };

// ---------- Rückmeldungen aus dem Kampf ----------
Z.nachAngriff = function (z, von) {
  const w = this.w, sp = w.spieler;
  if (!sp) return;
  if (z.firma === sp) {
    w.regie.letzterAngriff = w.zeit;
    // Je Schiff höchstens eine Meldung in anderthalb Minuten, und nur die erste in einem System wird eingeblendet.
    // Kampfschiffe, die ihren Gegner selbst gesucht haben, schlagen gar keinen Alarm: Das ist ihr Beruf.
    if (w.zeit - (z.alarm || -999) < 90) return;
    z.alarm = w.zeit;
    const beruf = kampf(z) && (z.feind || (z.auftrag && ['jagd', 'angriff', 'erobern', 'pluendern', 'ueberfall'].includes(z.auftrag.art)));
    const a = w.regie.alarm = w.regie.alarm || {}, laut = !beruf && w.zeit - (a[z.sys] || -999) > 60; if (!beruf) a[z.sys] = w.zeit;
    this.melde('angriff', `„${z.name}“ wird in ${w.systeme[z.sys].name} angegriffen. Angreifer: ${w.firmen[von.firma].kurz || w.firmen[von.firma].name}.`, { sys: z.sys, x: Math.round(z.x), y: Math.round(z.y), ref: z.id, rang: laut ? 2 : 0, eigen: true });
  } else if (von.firma === sp && von.plan) {
    const art = w.firmen[z.firma].art;
    if (art === 'piraten') { this.rufAendern(z.firma, -4); return; }
    if (z.feind && z.auf === sp) return;
    this.rufAendern(z.firma, kampf(z) ? -8 : -5);
    const b = w.systeme[z.sys].besitzer;
    if (b >= 0 && b !== z.firma) this.rufAendern(b, -7);
    for (const f of w.firmen) if (f.art === 'staat' && !f.tot && f.id !== b && f.id !== z.firma) this.rufAendern(f.id, -1);
  }
};
Z.nachAbwurf = function (z, von) {
  const w = this.w, sp = w.spieler;
  z.verschont = w.zeit + 120;
  if (!sp) return;
  if (z.firma === sp) this.melde('angriff', `„${z.name}“ wirft Ladung ab und sucht das Weite.`, { sys: z.sys, ref: z.id, rang: 1, eigen: true });
  if (von.firma === sp) {
    for (const s of this.meine()) if (s.feind === z.id && !(s.auftrag && s.auftrag.art === 'angriff')) this.loseZiel(s);
    for (const f of w.firmen) if (f.art === 'piraten' && !f.tot) this.rufAendern(f.id, 5);
  }
};
Z.nachZerstoerung = function (z, von) {
  const w = this.w, sp = w.spieler, F = w.firmen;
  if (!sp) return;
  const f = F[sp], T = D.SCHIFFE[z.typ], b = w.systeme[z.sys].besitzer;
  const kopf = w.auftraege.find(a => a.art === 'kopf' && a.schiff === z.id);
  if (kopf) w.auftraege.splice(w.auftraege.indexOf(kopf), 1);
  if (z.firma === sp) {
    // Versicherung: ein Teil kommt zurück, sonst wäre ein früher Verlust das Ende
    const p = Math.round(T.preis * 0.4 / 100) * 100;
    f.konto += p; this.buche(sp, 'versicherung', p);
    f.stat.verluste = (f.stat.verluste || 0) + 1;
    this.melde('verlust', `„${z.name}“ ist verloren. ${T.name}, zerstört in ${w.systeme[z.sys].name}. Die Versicherung zahlt ${SF.geld(p)}.`, { sys: z.sys, x: Math.round(z.x), y: Math.round(z.y), rang: 2, eigen: true });
    return;
  }
  if (von.firma !== sp) return;
  if (F[z.firma].art === 'piraten') {
    const zahler = b >= 0 ? b : w.freie, p = KOPFGELD[z.typ] || 1000;
    F[zahler].konto -= p; f.konto += p; this.buche(sp, 'kopfgeld', p);
    f.stat.piraten = (f.stat.piraten || 0) + 1;
    if (b >= 0) this.rufAendern(b, z.typ === 'jaeger' ? 2.5 : 5);
    this.rufAendern(w.freie, 1.5); this.rufAendern(z.firma, -8);
    this.melde('kopfgeld', `„${z.name}“ (${F[z.firma].name}) zerstört. Kopfgeld: ${SF.geld(p)}.`, { sys: z.sys, x: Math.round(z.x), y: Math.round(z.y), rang: 1, eigen: true });
    if (von.plan && w.zeit - w.regie.letzterAngriff < 150) this.erreicht('geleit');
    if (f.stat.piraten >= 5) this.erreicht('jagd');
  } else {
    this.rufAendern(z.firma, -12); if (b >= 0 && b !== z.firma) this.rufAendern(b, -10);
    this.melde('kampf', `Du hast „${z.name}“ (${F[z.firma].kurz || F[z.firma].name}) zerstört. Das spricht sich herum.`, { sys: z.sys, rang: 1, eigen: true });
  }
  if (kopf) { f.konto += kopf.bonus; this.buche(sp, 'kopfgeld', kopf.bonus); this.melde('auftrag', `Kopfgeld für die „${kopf.name}“ kassiert: ${SF.geld(kopf.bonus)}.`, { sys: z.sys, rang: 2, eigen: true }); }
};
Z.nachStationsangriff = function (st, von) {
  const w = this.w, sp = w.spieler;
  if (!sp) return;
  if (st.firma === sp) { w.regie.letzterAngriff = w.zeit; this.melde('angriff', `${this.stName(st)} in ${w.systeme[st.sys].name} wird beschossen. Angreifer: ${w.firmen[von.firma].kurz || w.firmen[von.firma].name}.`, { sys: st.sys, ref: st.id, rang: 2, eigen: true }); }
  else if (von.firma === sp && w.firmen[st.firma].art !== 'piraten') {
    this.rufAendern(st.firma, -18);
    const b = w.systeme[st.sys].besitzer; if (b >= 0 && b !== st.firma) this.rufAendern(b, -18);
    for (const f of w.firmen) if ((f.art === 'staat' || f.art === 'konzern') && !f.tot && f.id !== b && f.id !== st.firma) this.rufAendern(f.id, -3);
  }
};
Z.nachStationsende = function (st, von) {
  const w = this.w, sp = w.spieler;
  if (!sp || von.firma !== sp) return;
  if (st.typ === 'nest') { this.erreicht('nest'); for (const f of w.firmen) if (f.art === 'staat' && !f.tot) this.rufAendern(f.id, 12); const f = this.ich(); f.konto += 15000; this.buche(sp, 'kopfgeld', 15000); }
};
Z.nachEroberungSpieler = function (st, alt, neu) {
  if (neu.art !== 'spieler') return;
  if (st.typ === 'nest') { this.erreicht('nest'); for (const f of this.w.firmen) if (f.art === 'staat' && !f.tot) this.rufAendern(f.id, 8); }
  else { this.erreicht('uebernahme'); this.rufAendern(alt.id, -30); const b = this.w.systeme[st.sys].besitzer; if (b >= 0) this.rufAendern(b, -25); }
  for (const s of this.meine()) if (s.auftrag && s.auftrag.ziel === st.id) this.auftragFertig(s, `„${s.name}“ hat ${st.name} eingenommen.`);
  this.pruefeMeilensteine();
};

// ---------- Geschäfte ----------
Z.nachVerkauf = function (s, st, g, n, summe, ek, her) {
  const w = this.w, sp = w.spieler;
  if (!s._eigen || !sp) return;
  const f = w.firmen[sp], eigen = st.firma === sp;
  if (!eigen) {
    this.rufHandel(st.firma, summe);
    const b = w.systeme[st.sys].besitzer; if (b >= 0 && b !== st.firma) this.rufHandel(b, summe * 0.3);
    if (summe > ek + 1) this.erreicht('geschaeft');
    if (this.effekteAn) this.fx.push({ art: 'geld', sys: s.sys, x: s.x, y: s.y, n: Math.round(summe) });
  } else if (her) { const q = this.st.get(her); if (q && q.firma === sp && q.id !== st.id) this.erreicht('kette'); }
  if (s.geschuerft && G[g].stufe === 0 && !ek && !eigen) this.erreicht('schuerf');
  if (s.beute && s.beute[g]) {
    const k = Math.min(n, s.beute[g]); s.beute[g] -= k; if (s.beute[g] < 1) delete s.beute[g];
    if (!eigen) { f.stat.beute = (f.stat.beute || 0) + summe * k / n; if (f.stat.beute >= 50000) this.erreicht('freibeuter'); }
  }
  // Eilaufträge zählen mit, egal wie die Ware hierherkam
  const a = w.auftraege.find(q => q.art === 'eil' && q.st === st.id && q.g === g);
  if (a) {
    a.da += n;
    if (a.da >= a.n - 0.5) {
      w.auftraege.splice(w.auftraege.indexOf(a), 1);
      this.zahle(st.firma, sp, a.bonus, 'auftraege');
      this.rufAendern(st.firma, 6); const b = w.systeme[st.sys].besitzer; if (b >= 0) this.rufAendern(b, 4);
      f.stat.auftraege = (f.stat.auftraege || 0) + 1;
      this.erreicht('retter');
      this.melde('auftrag', `Eilauftrag erledigt. ${st.name} zahlt ${SF.geld(a.bonus)} extra.`, { sys: st.sys, ref: st.id, rang: 2, eigen: true });
    }
  }
};
Z.auftragTeil = function (a) {
  const st = this.st.get(a.st), p = Math.round(a.bonus * a.da / a.n * 0.5 / 10) * 10;
  this.zahle(st.firma, this.w.spieler, p, 'auftraege');
  this.melde('auftrag', `Eilauftrag abgelaufen. Für ${a.da} von ${a.n} t gibt es ${SF.geld(p)}.`, { sys: st.sys, ref: st.id, rang: 1, eigen: true });
};

// ---------- Kredit ----------
Z.kreditRahmen = function () { const f = this.ich(); return Math.max(0, Math.round(Math.max(10000, this.firmenWert(f) * 0.6) / 1000) * 1000 - (f.kredit || 0)); };
Z.nimmKredit = function (n) {
  const f = this.ich();
  if (n > this.kreditRahmen()) return nein('So viel gibt dir die Bank nicht');
  f.kredit = (f.kredit || 0) + n; f.konto += n;
  return ja(`${SF.geld(n)} sind auf dem Konto`);
};
Z.tilge = function (n) {
  const f = this.ich(); n = Math.min(n, f.kredit || 0, Math.max(0, f.konto));
  if (n < 1) return nein('Nichts zu tilgen');
  f.kredit -= n; f.konto -= n;
  return ja(f.kredit < 1 ? 'Schuldenfrei' : `Noch ${SF.geld(f.kredit)} offen`);
};

// ---------- Meilensteine ----------
Z.erreicht = function (id) {
  const f = this.ich();
  if (!f || f.meilensteine[id]) return false;
  const m = D.MEILENSTEINE.find(q => q.id === id);
  f.meilensteine[id] = Math.round(this.w.zeit) || 1;
  if (m.bonus) { f.konto += m.bonus; this.buche(f.id, 'boni', m.bonus); }
  this.melde('meilenstein', `${m.name}: ${m.text}.${m.bonus ? ' Bonus ' + SF.geld(m.bonus) + '.' : ''}`, { rang: 2, eigen: true, stein: id });
  return true;
};
Z.pruefeMeilensteine = function () {
  const w = this.w, f = this.ich(), sch = this.meine(), st = this.meineStationen().filter(s => !s.bau || s.bau.ausbau), hat = f.meilensteine;
  if (sch.length >= 2) this.erreicht('zwei');
  if (sch.length >= 5) this.erreicht('fuenf');
  if (sch.length >= 25) this.erreicht('reeder');
  if (st.length >= 1) this.erreicht('grundstein');
  if (st.length >= 10) this.erreicht('konzern');
  if (!hat.markt && st.length) for (const g of D.GUT_LISTE) if (G[g].stufe > 0 && (w.markt[g].anteil || {})[f.id] >= 1 / 3) { this.erreicht('markt'); break; }
  if (!hat.freund) { const l = this.staaten(); if (l.length && l.every(q => this.bez(f.id, q.id) >= 50)) this.erreicht('freund'); }
  const wert = f.wert = Math.round(this.firmenWert(f));
  if (wert >= 1e6) this.erreicht('million');
  if (!hat.platz1 && wert > 400000 && w.firmen.every(q => q.art !== 'konzern' || q.tot || this.firmenWert(q) < wert)) this.erreicht('platz1');
};

// ---------- Takt ----------
Z.spielerSchritt = function (takt) {
  const w = this.w;
  if (!w.spieler) return;
  if (takt % 40 === 15) { this.pruefeMeilensteine(); this.sieh(); }
  if (takt % 240 === 60) this.spielerMinute();
};
// Nester werden sichtbar, sobald ein eigenes Schiff in der Nähe vorbeikommt
Z.sieh = function () {
  const w = this.w;
  for (const n of w.stationen) if (n.typ === 'nest' && !n.entdeckt) for (const s of this.imSys[n.sys]) if (s.firma === w.spieler && !s.bahn && !s.dock && Math.hypot(s.x - n.x, s.y - n.y) < this.sicht(n.sys, 1700)) {
    n.entdeckt = true;
    this.melde('piraten', `„${s.name}“ hat in ${w.systeme[n.sys].name} etwas entdeckt, das auf keiner Karte steht: ein Piratennest.`, { sys: n.sys, ref: n.id, rang: 2, eigen: true });
    break;
  }
};
Z.spielerMinute = function () {
  const w = this.w, f = this.ich(), r = this.r;
  let u = 0; for (const s of this.meine()) u += D.SCHIFFE[s.typ].unterhalt;
  f.konto -= u; this.buche(f.id, 'unterhalt', -u);
  if (f.kredit > 0) {
    const zins = f.kredit * 0.0025; f.konto -= zins; this.buche(f.id, 'zinsen', -zins);
    if (f.konto > 20000) { const t = Math.min(f.kredit, (f.konto - 20000) * 0.05); f.kredit -= t; f.konto -= t; if (f.kredit < 1) { f.kredit = 0; this.melde('firma', 'Der Kredit ist abbezahlt.', { rang: 1, eigen: true }); } }
  }
  // Ertrag jeder eigenen Station mitschreiben: Einnahmen − Einkauf − Lohn, auch zwischen eigenen Werken gerechnet
  for (const st of this.meineStationen()) { st.bilanz = st.bilanz || []; st.bilanz.push(Math.round(st.ein - st.aus - (st.kosten || 0))); if (st.bilanz.length > 13) st.bilanz.shift(); }
  // Bilanz der letzten Minute wegschreiben
  let ein = 0, aus = 0;
  for (const k in f.fenster) { if (f.fenster[k] > 0) ein += f.fenster[k]; else aus -= f.fenster[k]; }
  f.minuten.push([Math.round(ein), Math.round(aus), Math.round(f.konto)]); if (f.minuten.length > 180) f.minuten.shift();
  f.schnitt = f.schnitt || {};
  for (const k of new Set(Object.keys(f.schnitt).concat(Object.keys(f.fenster)))) { f.schnitt[k] = (f.schnitt[k] || 0) * 0.85 + (f.fenster[k] || 0) * 0.15; if (Math.abs(f.schnitt[k]) < 0.5) delete f.schnitt[k]; }
  f.fenster = {};
  // Ruf heilt langsam, guter Ruf verblasst noch langsamer
  for (const q of w.firmen) if (q.id !== f.id && !q.tot && q.art !== 'piraten') { const b = this.bez(f.id, q.id); if (b < -0.2) this.setzeBez(f.id, q.id, Math.min(0, b + 0.25)); }
  // Bank: Wer ins Minus rutscht, bekommt Luft. Wer gar nichts mehr hat, einen alten Kurier.
  if (f.konto < 0) {
    f.minus = (f.minus || 0) + 1;
    if (f.minus >= 2) { const n = Math.max(R.notkredit, Math.ceil(-f.konto / 1000) * 1000 + 6000); f.kredit = (f.kredit || 0) + n; f.konto += n; f.minus = 0; this.melde('bank', `Das Konto war leer. Die Bank streckt ${SF.geld(n)} vor ${f.kredit > 30000 && this.meineStationen().length ? 'und rät, etwas zu verkaufen' : 'und behält dich im Auge'}.`, { rang: 2, eigen: true }); }
  } else f.minus = 0;
  const bestellt = w.werftreihe.some(b => b.firma === f.id);
  // Auch mit Geld auf dem Konto: Wen keine Werft mehr andocken lässt, der käme sonst nie wieder an ein Schiff
  if (!this.meine().length && !bestellt && (f.konto < 9000 || !w.stationen.some(q => q.typ === 'werft' && !q.bau && this.darfDocken(f.id, q)))) {
    const st = r.aus(w.stationen.filter(q => q.typ === 'handel' && !q.bau && this.darfDocken(f.id, q))) || w.stationen.find(q => q.typ === 'handel');
    if (st) { const s = this.neuesEigenes('kurier', st); f.konto = Math.max(f.konto, 1500); this.melde('bank', `Alles verloren, nur die Lizenz nicht. In ${w.systeme[st.sys].name} wartet ein alter Kurier: die „${s.name}“.`, { sys: st.sys, ref: s.id, rang: 2, eigen: true }); }
  }
  this.gebrauchtmarkt();
};
Z.stationJe = function (st) { const b = st.bilanz; return b && b.length > 1 ? (b[b.length - 1] - b[0]) / (b.length - 1) : null; };       // Cr je Minute, null = noch zu neu
Z.gebrauchtmarkt = function () {
  const w = this.w, r = this.r;
  w.gebraucht = (w.gebraucht || []).filter(a => a.bis > w.zeit && this.st.get(a.st));
  if (w.gebraucht.length >= 4 || !r.chance(0.22)) return;
  const st = r.aus(w.stationen.filter(q => q.typ === 'handel' && !q.bau)); if (!st) return;
  const typ = r.gewichtet(D.SCHIFF_LISTE, t => ({ kurier: 3, schuerfer: 3, frachter: 4, grossfrachter: 1, jaeger: 2, korvette: 0.7 })[t] || 0), T = D.SCHIFFE[typ];
  const huelle = r.von(0.35, 0.85);
  w.gebraucht.push({ id: w.nid++, typ, st: st.id, huelle: Math.round(huelle * 100) / 100, preis: Math.round(T.preis * (0.42 + huelle * 0.32) * r.von(0.92, 1.1) / 100) * 100, name: r.aus(D.NAMEN.schiffe[T.rolle]), fahrten: r.ganz(0, 30), bis: Math.round(w.zeit + r.von(500, 1100)) });
};
})(globalThis.SF = globalThis.SF || {});
