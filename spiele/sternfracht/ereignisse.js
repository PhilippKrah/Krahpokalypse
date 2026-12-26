// Sternfracht – Kriege zwischen Staaten, Razzien gegen Piraten, Zufallsereignisse und Aufträge.
// Alles läuft alle zehn Sekunden einmal durch. Ziel ist ein Auf und Ab: lange Ruhe, dann passiert etwas, das man merkt.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme;
const Z = SF.Sim.prototype;

// ---------- Kriege ----------
const ANLAESSE = ['Es geht um ein versenktes Patrouillenboot.', 'Offiziell geht es um Zölle.', 'Ein Botschafter ist nicht zurückgekommen.', 'Der Streit um die Grenze ist zwanzig Jahre alt.', 'Beide sagen, der andere habe zuerst geschossen.', 'Auslöser war eine Karte mit der falschen Farbe.'];
const ZWISCHENFAELLE = ['Zollstreit', 'Schüsse an der Grenze', 'Ein Spion fliegt auf', 'Streit um Schürfrechte', 'Eine beleidigende Rede'];

Z.imKrieg = function (f) { return this.w.kriege.some(k => k.a === f || k.b === f); };
Z.staaten = function () { return this.w.firmen.filter(f => f.art === 'staat' && !f.tot); };
Z.systemeVon = function (f) { return this.w.systeme.filter(s => s.besitzer === f); };

Z.kriegSchritt = function () {
  const w = this.w, z = w.zeit, H = this.haerte, r = this.r, st = this.staaten(), g = w.regie;
  if (!g.naechsterKrieg) { g.naechsterKrieg = r.von(1500, 2500) / H.krieg; g.naechsteRazzia = r.von(1300, 2100); }
  let schlimm = null;
  for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
    const a = st[i], b = st[j];
    if (w.kriege.some(k => (k.a === a.id && k.b === b.id) || (k.a === b.id && k.b === a.id))) continue;
    let v = this.bez(a.id, b.id);
    v += (-10 - v) * 0.004 + r.von(-0.7, 0.7);
    if (r.chance(0.007 * H.krieg)) { const vor = v; v -= r.von(9, 20); this.melde('staat', `${r.aus(ZWISCHENFAELLE)}: ${a.kurz} und ${b.kurz} reden schlechter miteinander.`, { rang: vor >= -35 && v < -35 ? 1 : 0 }); }
    else if (r.chance(0.004)) { v += r.von(8, 18); this.melde('staat', `${a.kurz} und ${b.kurz} unterschreiben ein Handelsabkommen.`, { rang: 0 }); }
    this.setzeBez(a.id, b.id, v);
    if (!schlimm || v < schlimm.v) schlimm = { a, b, v };
  }
  if (schlimm && z > g.naechsterKrieg && w.kriege.length < (H.krieg > 1.5 ? 2 : 1)) {
    if (schlimm.v < -42) { if (r.chance(0.12)) this.erklaereKrieg(schlimm.a, schlimm.b); }
    else if (r.chance(0.03)) this.setzeBez(schlimm.a.id, schlimm.b.id, schlimm.v - 14);          // die Lage spitzt sich zu
  }
  for (const k of w.kriege.slice()) this.fuehreKrieg(k);
  if (z > g.naechsteRazzia) this.razzia();
};
Z.erklaereKrieg = function (a, b) {
  const w = this.w, z = w.zeit, r = this.r;
  if (r.chance(0.5)) { const t = a; a = b; b = t; }
  const k = { id: w.nid++, a: a.id, b: b.id, seit: z, bis: z + r.von(1100, 2000), verluste: {}, erobert: {}, naechster: { [a.id]: z + 45, [b.id]: z + 200 }, zielSys: -1 };
  w.kriege.push(k);
  this.setzeBez(a.id, b.id, -90);
  this.feindNeu();
  this.melde('krieg', `Krieg: ${a.kurz} gegen ${b.kurz}. ${r.aus(ANLAESSE)}`, { sys: b.heimat, rang: 2 });
  return k;
};
// Verteidigung eines Systems aus Sicht des Angreifers
Z.verteidigung = function (f, sysId) {
  let p = 0;
  for (const s of this.stSys[sysId]) if (s.firma === f && s.abwehr) p += this.kraftStation(s) * 0.8;
  p += this.kraftVon(this.imSys[sysId].filter(s => s.firma === f && s.rolle === 'polizei')) * 0.7;
  return p;
};
Z.fuehreKrieg = function (k) {
  const w = this.w, z = w.zeit, r = this.r, F = w.firmen;
  if (F[k.a].tot || F[k.b].tot) { w.kriege = w.kriege.filter(q => q !== k); this.feindNeu(); return; }
  const siege = (k.erobert[k.a] || []).length + (k.erobert[k.b] || []).length;
  const zug = w.verbaende && w.verbaende.some(v => (v.firma === k.a || v.firma === k.b) && v.zweck === 'erobern' && v.phase !== 'heim');
  if (!zug) k.zielSys = -1;
  if (!zug && (z > k.bis || siege >= 2 && r.chance(0.2))) { this.schliesseFrieden(k); return; }
  for (const [ich, er] of [[k.a, k.b], [k.b, k.a]]) {
    if (z < k.naechster[ich] || (w.verbaende || []).some(v => v.firma === ich && v.zweck === 'erobern')) continue;
    const flotte = w.schiffe.filter(s => s.firma === ich && s.rolle === 'flotte' && !s.verband && !s.rueckzug && !s.tot && s.huelle > D.SCHIFFE[s.typ].huelle * 0.7);
    if (!flotte.some(s => s.typ === 'zerstoerer')) { k.naechster[ich] = z + 45; continue; }
    const eigene = this.systemeVon(ich), wir = this.kraftVon(flotte);
    const ziele = this.systemeVon(er).map(s => {
      const st = this.stSys[s.id].filter(q => q.firma === er && !q.bau && (q.typ === 'militaer' || q.typ === 'habitat')).sort((x, y) => (x.typ === 'militaer' ? 0 : 1) - (y.typ === 'militaer' ? 0 : 1))[0];
      return { s, st, d: Math.min(99, ...eigene.map(q => this.spruenge[q.id][s.id])), v: this.verteidigung(er, s.id) };
    }).filter(q => q.st && q.d <= 5).sort((x, y) => x.v * (1 + x.d * 0.25) - y.v * (1 + y.d * 0.25));
    if (!ziele.length) { k.naechster[ich] = z + 120; continue; }
    const t = ziele[0];
    if (wir < t.v * 0.8 && !r.chance(0.08)) { k.naechster[ich] = z + 60; continue; }              // noch zu schwach, weiter rüsten
    const basis = w.stationen.find(s => s.firma === ich && s.typ === 'militaer' && s.sys === F[ich].heimat && !s.bau) || w.stationen.find(s => s.firma === ich && !s.bau);
    if (!basis) continue;
    const p = this.punktNeben(t.st, 1000);
    this.bildeVerband(ich, flotte, { zweck: 'erobern', phase: 'sammeln', basis: basis.id, st: t.st.id, sys: t.s.id, x: p.x, y: p.y, krieg: k.id });
    k.naechster[ich] = z + r.von(320, 520);
  }
};
// Flotte bricht auf: Der Gegner bekommt Wind davon und schickt ihr entgegen, was er hat
Z.nachAufbruch = function (v) {
  const w = this.w, F = w.firmen, k = w.kriege.find(q => q.id === v.krieg);
  if (v.zweck === 'razzia') { this.melde('kampf', `Razzia in ${w.systeme[v.sys].name}: Die Flotte (${F[v.firma].kurz}) rückt gegen ein Piratennest aus. Dort hausen: ${F[this.st.get(v.st) ? this.st.get(v.st).firma : v.firma].name}.`, { sys: v.sys, rang: 1 }); return; }
  if (!k) return;
  k.zielSys = v.sys;
  this.melde('krieg', `${F[v.firma].kurz}: Flotte unterwegs nach ${w.systeme[v.sys].name}.`, { sys: v.sys, rang: 1 });
  const er = k.a === v.firma ? k.b : k.a;
  const flotte = w.schiffe.filter(s => s.firma === er && s.rolle === 'flotte' && !s.verband && !s.rueckzug && !s.tot);
  if (flotte.length < 2 || this.kraftVon(flotte) < v.start * 0.3) return;
  const st = this.st.get(v.st), p = this.punktNeben(st, 450);
  const basis = w.stationen.find(s => s.firma === er && s.typ === 'militaer' && !s.bau);
  this.bildeVerband(er, flotte, { zweck: 'abwehr', phase: 'marsch', seitPhase: w.zeit, basis: basis ? basis.id : 0, st: v.st, sys: v.sys, x: p.x, y: p.y, krieg: k.id });
  const L = this.sf.get(w.verbaende[w.verbaende.length - 1].leiter);
  this.setzePlan(L, [['ort', v.sys, p.x, p.y]]); L.warte = 1;
};
Z.nachEroberung = function (st, alt, neu) {
  const k = this.w.kriege.find(q => (q.a === alt.id && q.b === neu.id) || (q.b === alt.id && q.a === neu.id));
  if (k) { (k.erobert[neu.id] = k.erobert[neu.id] || []).push(st.sys); k.bis = Math.min(k.bis + 200, k.seit + 2600); }
  if (this.nachEroberungSpieler) this.nachEroberungSpieler(st, alt, neu);
};
Z.schliesseFrieden = function (k) {
  const w = this.w, F = w.firmen, r = this.r, a = F[k.a], b = F[k.b];
  w.kriege = w.kriege.filter(q => q !== k);
  for (const v of (w.verbaende || []).filter(q => q.krieg === k.id)) v.zweck = 'abwehr';
  this.setzeBez(k.a, k.b, r.von(-26, -10));
  this.feindNeu();
  w.regie.naechsterKrieg = w.zeit + r.von(1500, 2900) / this.haerte.krieg;
  const gew = f => [...new Set(k.erobert[f] || [])].filter(s => w.systeme[s].besitzer === f).map(s => w.systeme[s].name);
  const ga = gew(k.a), gb = gew(k.b), teile = [];
  if (ga.length) teile.push(`${ga.join(' und ')} bleibt in der Hand des Siegers (${a.kurz}).`);
  if (gb.length) teile.push(`${gb.join(' und ')} bleibt in der Hand des Siegers (${b.kurz}).`);
  if (!teile.length) { const v = (k.verluste[k.a] || 0) + (k.verluste[k.b] || 0); teile.push(v > 60000 ? `Gewonnen hat niemand, verloren gingen Schiffe für ${SF.geld(v)}.` : 'Geschossen wurde kaum.'); }
  this.melde('krieg', `Frieden: ${a.kurz} und ${b.kurz} legen die Waffen nieder. ${teile.join(' ')}`, { sys: b.heimat, rang: 2 });
};

// Razzia: Ein Staat räumt ein Piratennest aus, wenn die Bande zu groß geworden ist
Z.razzia = function () {
  const w = this.w, z = w.zeit, r = this.r;
  w.regie.naechsteRazzia = z + 120;
  const nester = w.stationen.filter(s => s.typ === 'nest' && w.firmen[s.firma].art === 'piraten').sort((a, b) => (w.firmen[b.firma].macht || 1) - (w.firmen[a.firma].macht || 1));
  const n = nester[0];
  if (!n || (w.firmen[n.firma].macht || 1) < 3.2) return;
  const kand = this.staaten().filter(f => !this.imKrieg(f.id) && Math.min(99, ...this.systemeVon(f.id).map(s => this.spruenge[s.id][n.sys])) <= 4).sort((a, b) => b.konto - a.konto);
  for (const f of kand) {
    const flotte = w.schiffe.filter(s => s.firma === f.id && s.rolle === 'flotte' && !s.verband && !s.rueckzug && !s.tot && s.huelle > D.SCHIFFE[s.typ].huelle * 0.8);
    const basis = w.stationen.find(s => s.firma === f.id && s.typ === 'militaer' && !s.bau);
    if (!basis || !flotte.some(s => s.typ === 'zerstoerer') || this.kraftVon(flotte) < this.kraftStation(n) + 60) continue;
    n.entdeckt = true;
    const p = this.punktNeben(n, 1000);
    this.bildeVerband(f.id, flotte, { zweck: 'razzia', phase: 'sammeln', basis: basis.id, st: n.id, sys: n.sys, x: p.x, y: p.y });
    w.regie.naechsteRazzia = z + r.von(1500, 2600);
    return;
  }
};

// ---------- Highway-Störungen ----------
Z.bahnNeu = function (sysId) {
  SF.bahnZeiten(this.geo[sysId], this.w.systeme[sysId].stoerung);
  this.zeitCache.clear();
  this.wege = SF.torMatrix(this.w, this.geo, null, 100);
  this.wegeSicher = SF.torMatrix(this.w, this.geo, this.gefahr, 100);
  for (const s of this.imSys[sysId]) if (!s.bahn && s.weg && !s.sprung && s.ziel) s.weg = null;
};

// ---------- Ereignisse ----------
// Wie viele Sprünge ist das nächste Schiff oder die nächste Station des Spielers entfernt? Ohne Spieler: 2
Z.spielerNaehe = function (sysId) {
  const w = this.w;
  if (!w.spieler) return 2;
  let d = 9;
  for (const s of w.schiffe) if (s.firma === w.spieler) d = Math.min(d, this.spruenge[sysId][s.sys]);
  for (const s of w.stationen) if (s.firma === w.spieler) d = Math.min(d, this.spruenge[sysId][s.sys]);
  return d;
};
const STREIK = ['Die Schicht will Sonnenlicht im Vertrag.', 'Seit drei Wochen ist der Kaffee kalt.', 'Es geht um Lohn, wie immer.', 'Der Chef hat die Weihnachtsfeier gestrichen.', 'Die Kantine serviert nur noch Algen.'];
const FESTE = ['Gründungstag', 'Lichterfest', 'Karneval', 'Erntefest', 'Der hundertste Geburtstag der ältesten Bewohnerin'];
const EREIGNISSE = {
  sturm: {
    g: s => 1.1,
    los(s) {
      const w = s.w, sys = s.r.gewichtet(w.systeme.filter(q => q.bahn.kanten.length && !(q.sturm > w.zeit)), q => (q._m.sturm || 1) / (1 + s.spielerNaehe(q.id) * 0.4));
      if (!sys) return false;
      const bis = w.zeit + s.r.von(130, 230);
      sys.sturm = bis; sys.bahn.kanten.forEach((_, i) => { sys.stoerung[i] = bis; });
      s.bahnNeu(sys.id);
      s.melde('ereignis', `Sonnensturm in ${sys.name}: Der Highway ist gesperrt, alle fliegen im Normalraum. Kraftwerke laufen heiß.`, { sys: sys.id, rang: 1 });
      return true;
    }
  },
  luecke: {
    g: s => 0.7,
    los(s) {
      const w = s.w, sys = s.r.gewichtet(w.systeme.filter(q => q.bahn.kanten.length > 3 && !Object.keys(q.stoerung).length), q => 1 / (1 + s.spielerNaehe(q.id) * 0.4));
      if (!sys) return false;
      sys.stoerung[s.r.ganz(0, sys.bahn.kanten.length - 1)] = w.zeit + s.r.von(240, 420);
      s.bahnNeu(sys.id);
      s.melde('ereignis', `In ${sys.name} ist ein Stück Highway ausgefallen. Wer dort durch will, muss raus in den freien Raum.`, { sys: sys.id, rang: 1 });
      return true;
    }
  },
  missernte: {
    g: s => 0.9,
    los(s) {
      const w = s.w, farmen = w.stationen.filter(q => q.typ === 'farm' && !q.bau && !(q.plage > w.zeit));
      const f = s.r.gewichtet(farmen, q => 1 / (1 + s.spielerNaehe(q.sys) * 0.3)); if (!f) return false;
      const alle = farmen.filter(q => q.sys === f.sys || s.r.chance(0.25));
      for (const q of alle) q.plage = w.zeit + s.r.von(260, 420);
      s.melde('ereignis', `Schimmel in den Agrarkuppeln von ${w.systeme[f.sys].name}. ${alle.length > 1 ? alle.length + ' Kuppeln ernten' : 'Die Kuppel ' + f.name + ' erntet'} kaum noch, Nahrung wird teurer.`, { sys: f.sys, ref: f.id, rang: 1 });
      return true;
    }
  },
  streik: {
    g: s => 0.9,
    los(s) {
      const w = s.w, st = s.r.gewichtet(w.stationen.filter(q => D.STATIONEN[q.typ].raus && !q.bau && !(q.streik > w.zeit) && w.zeit - (q.gestreikt || -9999) > 3600), q => (q.stufe) / (1 + s.spielerNaehe(q.sys) * 0.3) * (w.firmen[q.firma].art === 'spieler' ? 0.35 : 1));
      if (!st) return false;
      st.streik = w.zeit + s.r.von(170, 300); st.gestreikt = w.zeit;
      s.melde('ereignis', `Streik: ${s.stName(st)} in ${w.systeme[st.sys].name} steht still. ${s.r.aus(STREIK)}`, { sys: st.sys, ref: st.id, rang: w.firmen[st.firma].art === 'spieler' ? 2 : 1, eigen: w.firmen[st.firma].art === 'spieler' });
      return true;
    }
  },
  fund: { g: s => 0.8, los(s) { return !!s.neuerFund(s.r.gewichtet(D.ROHSTOFFE, g => g === 'kristall' ? 2 : 1)); } },
  seuche: {
    g: s => 0.8,
    los(s) {
      const w = s.w, st = s.r.gewichtet(w.stationen.filter(q => q.typ === 'habitat' && !q.bau && !(q.seuche > w.zeit)), q => 1 / (1 + s.spielerNaehe(q.sys) * 0.4) * (q.versorgt && q.versorgt.medizin < 0.5 ? 2 : 1));
      if (!st) return false;
      st.seuche = w.zeit + 420; st.lager.medizin = Math.min(st.lager.medizin, st._L.medizin.kap * 0.15);
      s.melde('ereignis', `Fieber auf ${st.name} in ${w.systeme[st.sys].name}. Die Vorräte an Medizin reichen nicht.`, { sys: st.sys, ref: st.id, rang: 1 });
      s.eilauftrag(st, 'medizin', 420);
      return true;
    }
  },
  fest: {
    g: s => 0.7,
    los(s) {
      const w = s.w, st = s.r.gewichtet(w.stationen.filter(q => q.typ === 'habitat' && !q.bau && !(q.fest > w.zeit)), q => q.einw / (1 + s.spielerNaehe(q.sys) * 0.3));
      if (!st) return false;
      st.fest = w.zeit + 360; st.lager.konsum = Math.min(st.lager.konsum, st._L.konsum.kap * 0.3);
      s.melde('ereignis', `${s.r.aus(FESTE)} auf ${st.name} in ${w.systeme[st.sys].name}. Konsumgüter gehen weg wie nichts.`, { sys: st.sys, ref: st.id, rang: 1 });
      return true;
    }
  },
  wrack: {
    g: s => 1.1,
    los(s) {
      const w = s.w, sys = s.r.gewichtet(w.systeme, q => (D.SYSTEMARTEN[q.art].wild ? 1.5 : 0.7) * (q._m.bergung || 1) / (1 + s.spielerNaehe(q.id) * 0.5));
      const wi = s.r.z() * 6.28, d = s.r.von(1800, 3900), x = Math.cos(wi) * d, y = Math.sin(wi) * d, g = s.r.aus(['bauteile', 'elektronik', 'medizin', 'konsum', 'waffen', 'metall', 'kristall']);
      const n = s.r.ganz(2, 4), je = klemme(Math.round(s.r.von(1300, 2600) / G[g].preis), 8, 60);
      for (let i = 0; i < n; i++) s.treibgut(sys.id, x + s.r.von(-160, 160), y + s.r.von(-160, 160), g, je, undefined, 900);
      s.melde('ereignis', `In ${sys.name} treibt ein altes Wrack. An Bord: ${G[g].name}. Gehört niemandem mehr.`, { sys: sys.id, x: Math.round(x), y: Math.round(y), rang: 1 });
      return true;
    }
  },
  kopfgeld: {
    g: s => s.w.auftraege.some(a => a.art === 'kopf') ? 0 : 0.9,
    los(s) {
      const w = s.w, l = w.schiffe.filter(q => q.rolle === 'pirat' && !q.tot && q.siege > 0).sort((a, b) => b.siege - a.siege);
      const p = l[0] || s.r.aus(w.schiffe.filter(q => q.rolle === 'pirat' && !q.tot && q.typ !== 'jaeger'));
      if (!p) return false;
      const bonus = Math.round((D.SCHIFFE[p.typ].preis * 0.22 + Math.min(5, p.siege || 0) * 2000 + 3000) / 500) * 500;
      w.auftraege.push({ id: w.nid++, art: 'kopf', schiff: p.id, name: p.name, firma: p.firma, bonus, seit: Math.round(w.zeit), bis: Math.round(w.zeit + 1500) });
      s.melde('auftrag', `Kopfgeld auf die „${p.name}“ (${w.firmen[p.firma].name}): ${SF.geld(bonus)}. Zuletzt gesehen in ${w.systeme[p.sys].name}.`, { sys: p.sys, rang: 1, auftrag: 1 });
      return true;
    }
  }
};

Z.ereignisSchritt = function () {
  const w = this.w, z = w.zeit, g = w.regie;
  for (const s of w.systeme) {
    let neu = false;
    for (const k in s.stoerung) if (s.stoerung[k] <= z) { delete s.stoerung[k]; neu = true; }
    if (neu) this.bahnNeu(s.id);
  }
  this.auftragSchritt();
  if (z < g.naechstesEreignis) return;
  g.naechstesEreignis = z + this.r.von(190, 340);
  for (let i = 0; i < 4; i++) {
    const art = this.r.gewichtet(Object.keys(EREIGNISSE).filter(a => a !== g.letztes && a !== g.vorletztes), a => EREIGNISSE[a].g(this));
    if (art && EREIGNISSE[art].los(this)) { g.vorletztes = g.letztes; g.letztes = art; return; }
  }
};
SF.EREIGNISSE = EREIGNISSE;

// ---------- Aufträge ----------
// eil: Ware bis zu einem Zeitpunkt an eine Station bringen · kopf: ein bestimmtes Piratenschiff zerstören
Z.auftragSchritt = function () {
  const w = this.w, z = w.zeit;
  for (const a of w.auftraege.slice()) {
    const weg = a.art === 'eil' ? !this.st.get(a.st) : !this.sf.get(a.schiff);
    if (!weg && z < a.bis) continue;
    w.auftraege.splice(w.auftraege.indexOf(a), 1);
    if (a.art === 'eil' && a.da > 0 && !weg && this.auftragTeil) this.auftragTeil(a);
  }
  if (z < (w.regie.naechsterAuftrag || 600) || w.auftraege.filter(a => a.art === 'eil').length > 1) return;
  w.regie.naechsterAuftrag = z + this.r.von(330, 600);
  // Wo fehlt wirklich etwas? Je leerer und je näher am Spieler, desto eher
  const l = [];
  for (const st of w.stationen) {
    if (st.typ === 'nest' || st.typ === 'handel' || w.firmen[st.firma].art === 'spieler' || (w.spieler && !this.darfDocken(w.spieler, st))) continue;
    for (const g of st._nimmt) { const f = this.fuellung(st, g); if (f < 0.3) l.push({ st, g, p: (0.35 - f) * Math.sqrt(G[g].preis) / (1 + this.spielerNaehe(st.sys) * 0.5) }); }
  }
  const a = this.r.gewichtet(l, q => q.p);
  if (a) this.eilauftrag(a.st, a.g, 600);
};
Z.eilauftrag = function (st, g, frist) {
  const w = this.w;
  if (w.auftraege.some(a => a.st === st.id)) return null;
  // Menge passend zur Flotte des Spielers: schaffbar, aber nicht nebenbei
  let raum = 0; if (w.spieler) for (const s of w.schiffe) if (s.firma === w.spieler && D.SCHIFFE[s.typ].rolle === 'fracht') raum += D.SCHIFFE[s.typ].laderaum;
  const n = Math.round(klemme(Math.max(40, raum * 0.6), 40, Math.min(260, Math.max(40, st._L[g].kap * 0.7))) / 5) * 5;
  const bonus = Math.round((n * G[g].preis * 0.8 + 1200) / 100) * 100;
  const a = { id: w.nid++, art: 'eil', st: st.id, g, n, da: 0, bonus, seit: Math.round(w.zeit), bis: Math.round(w.zeit + frist) };
  w.auftraege.push(a);
  this.melde('auftrag', `Eilauftrag: ${this.stName(st)} in ${w.systeme[st.sys].name} braucht ${n} t ${G[g].name}. ${SF.geld(bonus)} extra, wenn es schnell geht.`, { sys: st.sys, ref: st.id, rang: 1, auftrag: a.id });
  return a;
};
})(globalThis.SF = globalThis.SF || {});
