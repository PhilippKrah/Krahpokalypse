// Was der Spieler tun kann: handeln, kaufen, bauen, kämpfen, plündern, erobern, sich freikaufen.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { SF, partie, minuten, flotte, faul } = require('./hilfe.js');
const D = SF.daten;

test('Gründung: ein Kurier am Dock, Startgeld, freier Handel bringt Gewinn', () => {
  const sim = partie('kauz', { vorlauf: 8 }), f = sim.ich(), s = sim.meine()[0];
  assert.equal(sim.meine().length, 1); assert.equal(s.typ, 'kurier'); assert.ok(s.dock); assert.equal(f.konto, D.REGELN.startGeld);
  sim.befiehl(s, { art: 'handel' }); minuten(sim, 15);
  const bar = f.konto + Object.keys(s.ladung).reduce((q, g) => q + s.ladung[g] * D.GUETER[g].preis, 0);
  assert.ok(bar > D.REGELN.startGeld * 1.5, 'Vermögen ' + bar); assert.ok(f.meilensteine.geschaeft); assert.ok(s.fahrten > 3);
});

test('Einmaliges Geschäft: kaufen, liefern, danach wartet das Schiff', () => {
  const sim = partie('lachs'), f = sim.ich(), s = sim.meine()[0], T = D.SCHIFFE[s.typ];
  const a = sim.geschaefte({ sys: s.sys, x: s.x, y: s.y, firma: s.firma, platz: T.laderaum, geld: f.konto, radius: 2, v: T.v }, 1)[0];
  assert.ok(a && a.gewinn > 0);
  sim.befiehl(s, { art: 'route', von: a.a.id, nach: a.b.id, g: a.g, n: a.n, einmal: true });
  assert.ok(minuten(sim, 12, () => !s.auftrag), 'nicht fertig geworden'); assert.ok(f.konto > D.REGELN.startGeld); assert.equal(sim.ladungSumme(s), 0);
  assert.ok(sim.w.meldungen.some(m => m.art === 'schiff' && m.ref === s.id));
});

test('Schiffe: neu bestellen, gebraucht kaufen, verkaufen', () => {
  const sim = partie('dachs', { konto: 90000 }), f = sim.ich(), w = sim.w;
  const werft = w.stationen.find(q => q.typ === 'werft');
  assert.equal(sim.kaufeSchiff('zerstoerer', werft).ok, false);
  assert.equal(sim.kaufeSchiff('frachter', w.stationen.find(q => q.typ === 'handel')).ok, false);
  const vor = f.konto; assert.ok(sim.kaufeSchiff('frachter', werft, { auftrag: { art: 'handel' } }).ok); assert.equal(f.konto, vor - 18000);
  assert.ok(minuten(sim, 25, () => sim.meine().length === 2), 'kein Stapellauf'); assert.ok(f.meilensteine.zwei);
  const neu = sim.meine().find(s => s.typ === 'frachter'); assert.equal(neu.auftrag.art, 'handel');
  while (!(w.gebraucht || []).length) sim.gebrauchtmarkt();
  const a = w.gebraucht[0], k = f.konto, r = sim.kaufeGebraucht(a.id); assert.ok(r.ok, r.text); assert.equal(f.konto, k - a.preis); assert.equal(r.schiff.firma, w.spieler);
  assert.equal(sim.kaufeGebraucht(a.id).ok, false);
  const s = r.schiff, p = sim.verkaufspreis(s); assert.ok(p > 0 && p < D.SCHIFFE[s.typ].preis); const v = f.konto; assert.ok(sim.verkaufeSchiff(s).ok); assert.equal(f.konto, v + p); minuten(sim, 0.1); assert.ok(!sim.sf.has(s.id));
});

test('Schürfen auf eigene Rechnung lohnt sich ungefähr so wie ein Kurier', () => {
  let summe = 0;
  for (const saat of ['mine1', 'mine2', 'mine3']) {
    const sim = partie(saat, { konto: 50000, vorlauf: 8 }), k = sim.meine()[0], [s] = flotte(sim, sim.st.get(k.dock), ['schuerfer']); let n = 0;
    const alt = sim.nachVerkauf.bind(sim); sim.nachVerkauf = (q, ...o) => { if (q === s) n += o[3]; return alt(q, ...o); };
    sim.befiehl(s, { art: 'abbau' }); minuten(sim, 40); summe += n / 40; assert.ok(sim.ich().meilensteine.schuerf);
  }
  assert.ok(summe / 3 > 150, 'nur ' + Math.round(summe / 3) + ' Cr je Minute');
});

test('Station bauen, beliefern, betreiben, ausbauen, bewaffnen, verkaufen', () => {
  const sim = partie('fuchs', { konto: 400000, haerte: 'ruhig' }), f = sim.ich(), w = sim.w, s0 = sim.meine()[0];
  const sys = w.systeme.find(q => q.art === 'kern' && (q.besitzer < 0 || sim.bez(f.id, q.besitzer) >= -10)); let ort = null;
  for (let i = 0; i < 4000 && !ort; i++) { const a = i * 2.4, r = 700 + i; const x = Math.cos(a) * r % 4500, y = Math.sin(a) * r % 4500; if (!sim.pruefeBauplatz(sys.id, x, y)) ort = [x, y]; }
  assert.ok(ort, 'kein Bauplatz'); assert.equal(sim.baueStation('farm', sys.id, 0, 0).ok, false);
  const r = sim.baueStation('farm', sys.id, ort[0], ort[1]); assert.ok(r.ok, r.text); const st = r.station;
  assert.equal(sim.baueStation('farm', sys.id, ort[0], ort[1]).ok, false, 'zweimal am selben Platz');
  const [a, b] = flotte(sim, sim.st.get(s0.dock) || w.stationen.find(q => q.typ === 'handel'), ['frachter', 'frachter']);
  sim.befiehl(a, { art: 'versorgen', st: st.id }); sim.befiehl(b, { art: 'versorgen', st: st.id });
  assert.ok(minuten(sim, 45, () => !st.bau), 'Bau nicht fertig, Material ' + JSON.stringify(st.lager)); minuten(sim, 1); assert.ok(f.meilensteine.grundstein);
  minuten(sim, 25); assert.ok(st.aus > 0 || st.lager.nahrung > 0 || a.fahrten + b.fahrten > 4, 'Kuppel arbeitet nicht');
  const k = f.konto; assert.ok(sim.ruesteStation(st).ok); assert.equal(st.abwehr, 1); assert.ok(f.konto < k);
  assert.ok(sim.baueEigeneAus(st).ok); assert.ok(st.bau && st.bau.ausbau); assert.equal(sim.baueEigeneAus(st).ok, false); assert.ok(minuten(sim, 60, () => !st.bau), 'Ausbau hängt'); assert.equal(st.stufe, 2);
  const v = f.konto, q = sim.verkaufeStation(st); assert.ok(q.ok, q.text); assert.ok(f.konto > v); assert.notEqual(st.firma, w.spieler); minuten(sim, 3); assert.deepEqual(faul(w), []);
});

test('Fremde Station übernehmen: nur mit Ruf oder aus dem Zwangsverkauf', () => {
  const sim = partie('eule', { konto: 900000 }), f = sim.ich(), w = sim.w, st = w.stationen.find(q => D.STATIONEN[q.typ].raus && w.firmen[q.firma].art === 'konzern' && !q.bau && !q.verkauf);
  assert.equal(sim.kaufeStation(st).ok, false); sim.setzeBez(f.id, st.firma, 40); const p = sim.uebernahmePreis(st).preis, k = f.konto; const r = sim.kaufeStation(st); assert.ok(r.ok, r.text); assert.equal(st.firma, w.spieler); assert.ok(f.konto <= k - p + 20000);
  const st2 = w.stationen.find(q => q.typ === 'farm' && q.firma !== w.spieler && !q.bau); st2.verkauf = { preis: 20000, bis: w.zeit + 300, von: st2.firma }; sim.setzeBez(f.id, st2.firma, 0); assert.ok(sim.kaufeStation(st2).ok); assert.ok(f.meilensteine.schnapp);
  minuten(sim, 5); assert.deepEqual(faul(w), []);
});

test('Überfall: Ladung erbeuten, Ruf verlieren, Strafe zahlen', () => {
  const sim = partie('elster', { vorlauf: 6, konto: 200000 }), f = sim.ich(), w = sim.w;
  const sys = w.systeme.filter(q => q.besitzer < 0).sort((a, b) => sim.imSys[b.id].length - sim.imSys[a.id].length)[0] || w.systeme[0];
  const st = w.stationen.find(q => q.sys === sys.id && q.typ !== 'nest'), l = flotte(sim, st, ['korvette', 'korvette', 'korvette']);
  for (const s of l) sim.befiehl(s, { art: 'ueberfall', sys: sys.id });
  assert.ok(minuten(sim, 30, () => (f.stat.beute || 0) > 0), 'keine Beute verkauft');
  const boese = w.firmen.filter(q => q.art !== 'piraten' && q.id !== f.id && !q.tot && sim.bez(f.id, q.id) < -5); assert.ok(boese.length, 'Ruf unverändert');
  const x = boese[0], k = f.konto = 5e6, preis = sim.strafe(x.id); assert.ok(preis > 0); assert.ok(sim.zahleStrafe(x.id).ok); assert.equal(sim.bez(f.id, x.id), 0); assert.equal(f.konto, k - preis); assert.ok(!sim.istFeind(f.id, x.id));
  assert.equal(sim.zahleStrafe(x.id).ok, false);
});

const flottenprobe = (saat, art, je) => {
  const sim = partie(saat, { konto: 500000 }), w = sim.w, ziel = w.stationen.find(q => D.STATIONEN[q.typ].raus && !q.bau && w.systeme[q.sys].besitzer < 0 && !sim.stSys[q.sys].some(z => z.typ === 'militaer') && q.abwehr < 2) || w.stationen.find(q => D.STATIONEN[q.typ].raus && !q.bau && q.abwehr < 2);
  const st = w.stationen.find(q => q.sys === ziel.sys && q.id !== ziel.id && q.typ !== 'nest') || w.stationen.find(q => q.typ === 'handel');
  const l = flotte(sim, st, ['zerstoerer', 'zerstoerer', 'korvette', 'korvette', 'korvette']);
  sim.befiehl(l[0], { art, ziel: ziel.id }); for (const s of l.slice(1)) sim.befiehl(s, s.typ === 'zerstoerer' ? { art, ziel: ziel.id } : { art: 'begleiten', schiff: l[0].id });
  return je(sim, w, ziel, l);
};
test('Station plündern: Lager bricht auf, Beute wird eingesammelt', () => flottenprobe('marder', 'pluendern', (sim, w, ziel, l) => {
  assert.ok(minuten(sim, 25, () => !!ziel.gepluendert), 'nicht geplündert, Hülle ' + ziel.huelle); minuten(sim, 1.5); assert.ok(sim.st.has(ziel.id), 'Station steht noch');
  assert.ok(l.every(s => s.tot || s.feind !== ziel.id), 'schießt weiter'); assert.ok(!l[0].auftrag || l[0].auftrag.art !== 'pluendern'); minuten(sim, 10); assert.ok((sim.ich().stat.beute || 0) > 0, 'keine Beute verkauft');
}));
test('Station erobern: sie gehört danach dem Spieler', () => flottenprobe('marder', 'erobern', (sim, w, ziel) => {
  assert.ok(minuten(sim, 25, () => ziel.firma === w.spieler), 'nicht erobert, Hülle ' + ziel.huelle); assert.ok(sim.ich().meilensteine.uebernahme); minuten(sim, 5); assert.deepEqual(faul(w), []);
}));
test('Station zerstören: sie verschwindet, niemand schießt ins Leere', () => flottenprobe('marder', 'angriff', (sim, w, ziel, l) => {
  assert.ok(minuten(sim, 25, () => !sim.st.has(ziel.id)), 'steht noch, Hülle ' + ziel.huelle); minuten(sim, 2); assert.ok(l.every(s => s.tot || s.feind !== ziel.id));
}));

test('Kampfschiffe: begleiten, bewachen, jagen', () => {
  const sim = partie('hornisse', { konto: 300000, haerte: 'rau' }), w = sim.w, k = sim.meine()[0], st = sim.st.get(k.dock);
  const [a, b, c, d] = flotte(sim, st, ['jaeger', 'korvette', 'korvette', 'korvette']);
  sim.befiehl(k, { art: 'handel' }); sim.befiehl(a, { art: 'begleiten', schiff: k.id }); sim.befiehl(b, { art: 'bewachen', st: st.id }); sim.befiehl(c, { art: 'jagd' }); sim.befiehl(d, { art: 'jagd' });
  minuten(sim, 12); assert.ok(a.tot || k.tot || a.folgt === k.id); if (!a.tot && !k.tot && !k.dock && !k.bahn) assert.ok(a.sys === k.sys);
  assert.ok(b.tot || b.sys === st.sys);
  minuten(sim, 25); assert.ok(sim.ich().stat.piraten > 0 || c.tot || d.tot, 'Jäger haben nichts gefunden'); assert.deepEqual(faul(w), []);
});

test('Piratenjagd: zwei Jäger werden gestellt, einer Übermacht weicht die Korvette aus', () => {
  for (const [rotte, stark] of [[['jaeger', 'jaeger'], false], [['korvette', 'korvette', 'jaeger', 'jaeger'], true]]) {
    const sim = partie('habicht', { konto: 300000 }), w = sim.w, clan = w.firmen.find(q => q.art === 'piraten'), sys = w.systeme.find(q => !sim.stSys[q.id].some(z => z.abwehr)) || w.systeme[0];
    const [s] = flotte(sim, w.stationen.find(q => q.typ === 'handel'), ['korvette']); sim.befiehl(s, { art: 'jagd' });
    w.schiffe = w.schiffe.filter(q => q === s || SF.daten.SCHIFFE[q.typ].rolle !== 'kampf'); sim.sf = new Map(w.schiffe.map(q => [q.id, q])); w.verbaende = [];
    const o = { dock: 0, sys: sys.id, warte: 60 }; Object.assign(s, o, { x: 3300, y: 3300, px: 3300, py: 3300, plan: [], ziel: null, weg: null, bahn: 0 });
    const l = rotte.map((typ, i) => { const p = SF.neuesSchiff(w, typ, clan.id, 'pirat', sys.id, 4050, 3300 + i * 40, sim.r, { dock: 0, warte: 60, heimat: 0 }); sim.sf.set(p.id, p); return p; }); sim.sortiereSchiffe();
    minuten(sim, 0.1); assert.ok(sim.istFeind(s.firma, clan.id)); assert.equal(!!s.meidet, stark, 'weicht aus: ' + !!s.meidet); assert.ok(s.feind, 'hat die Rotte nicht bemerkt');
    if (stark) assert.ok(/stark/.test(s.hinweis)); else { minuten(sim, 3); assert.ok(!s.tot, 'verloren gegen zwei Jäger'); assert.ok((s.siege || 0) > 0 || l.some(p => p.tot), 'kein Treffer'); }
  }
});

test('Geld: Kredit, Tilgung, Schutzgeld, Notkredit, neuer Kurier nach Totalverlust', () => {
  const sim = partie('hamster'), f = sim.ich(), w = sim.w;
  assert.ok(sim.nimmKredit(10000).ok); assert.equal(f.kredit, 10000); assert.equal(sim.nimmKredit(1e7).ok, false); assert.ok(sim.tilge(4000).ok); assert.equal(f.kredit, 6000);
  const clan = w.firmen.find(q => q.art === 'piraten'); f.konto = 50000; assert.ok(sim.zahleSchutzgeld(clan.id).ok); assert.ok(sim.geschuetzt(clan.id));
  f.konto = -5000; minuten(sim, 3.2); assert.ok(f.konto > 0, 'kein Notkredit');
  f.konto = 10; f.kredit = 0; for (const s of sim.meine()) sim.zerstoere(s, { firma: clan.id }); f.konto = 10; minuten(sim, 2.2); assert.equal(sim.meine().length, 1, 'kein neuer Kurier'); assert.ok(f.konto >= 1400);
});

test('Wildes Drauflosklicken: beliebige Befehle bringen nichts zum Absturz', () => {
  for (const saat of ['chaos', 'wirbel']) {
    const sim = partie(saat, { konto: 400000, haerte: 'rau' }), w = sim.w, r = new SF.Zufall(saat);
    flotte(sim, sim.st.get(sim.meine()[0].dock), ['frachter', 'schuerfer', 'korvette', 'korvette', 'zerstoerer', 'jaeger', 'grossfrachter']);
    minuten(sim, 50, i => {
      if (i % 90) return;
      const l = sim.meine(); if (!l.length) return;
      const s = r.aus(l), st = r.aus(w.stationen), st2 = r.aus(w.stationen), sch = r.aus(w.schiffe), g = r.aus(D.GUT_LISTE), f = r.aus(w.felder), sys = r.ganz(0, w.systeme.length - 1), ort = { sys, x: r.ganz(-4000, 4000), y: r.ganz(-4000, 4000) };
      sim.befiehl(s, r.aus([null, { art: 'handel' }, { art: 'route', von: st.id, nach: st2.id, g }, { art: 'route', von: st.id, nach: st2.id, g, einmal: true, n: 20 }, { art: 'versorgen', st: st.id }, { art: 'abbau' }, { art: 'abbau', feld: f && f.id }, { art: 'flieg', st: st.id }, Object.assign({ art: 'flieg' }, ort), { art: 'halt' }, { art: 'verkaufen' },
        Object.assign({ art: 'bergen' }, ort), { art: 'begleiten', schiff: sch.id }, { art: 'bewachen', st: st.id }, Object.assign({ art: 'bewachen' }, ort), { art: 'jagd' }, { art: 'jagd', schiff: sch.id }, { art: 'angriff', ziel: sch.id }, { art: 'angriff', ziel: st.id }, { art: 'erobern', ziel: st.id }, { art: 'pluendern', ziel: st.id }, { art: 'ueberfall', sys }]));
      if (r.chance(0.12)) sim.kaufeSchiff(r.aus(D.SCHIFF_LISTE), r.aus(w.stationen.filter(q => q.typ === 'werft')));
      if (r.chance(0.08)) sim.verkaufeSchiff(s);
      if (r.chance(0.08)) sim.baueStation(r.aus(D.BAUBAR), ort.sys, ort.x, ort.y);
      if (r.chance(0.05)) sim.kaufeStation(st);
      const m = sim.meineStationen(); if (m.length && r.chance(0.1)) r.aus([() => sim.baueEigeneAus(m[0]), () => sim.ruesteStation(m[0]), () => sim.verkaufeStation(m[0])])();
      const fa = r.aus(w.firmen); if (r.chance(0.06) && fa.id !== w.spieler) { sim.zahleStrafe(fa.id); if (fa.art === 'piraten') sim.zahleSchutzgeld(fa.id); }
    });
    assert.deepEqual(faul(w), [], saat); assert.ok(sim.meine().length || w.werftreihe.some(b => b.firma === w.spieler) || w.stationen.some(q => q.typ === 'werft' && !q.bau && sim.darfDocken(w.spieler, q)) || !minuten(sim, 2.2) && sim.meine().length, 'kommt an kein Schiff mehr'); assert.ok(sim.staaten().length >= 2);
  }
});
