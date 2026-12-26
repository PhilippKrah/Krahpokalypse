// Spieltempo: Ein Spieler, der sein Geld vernünftig ausgibt, muss vorankommen – vom Kurier zur Reederei zur eigenen Station.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { SF, partie, minuten, faul } = require('./hilfe.js');
const D = SF.daten;

for (const saat of ['alpha', 'omega']) test(`Aufstieg in vier Spielstunden („${saat}“)`, () => {
  const sim = partie(saat, { vorlauf: 8 }), w = sim.w, f = sim.ich(), r = new SF.Zufall(saat + 'bot'), marke = {};
  const wert = () => Math.round(sim.firmenWert(f)); sim.befiehl(sim.meine()[0], { art: 'handel' });
  minuten(sim, 240, i => {
    if (i % 40) return;
    const l = sim.meine(), st = sim.meineStationen(), min = w.zeit / 60 - 8;
    if (l.length >= 2 && !marke.zwei) marke.zwei = min; if (l.length >= 5 && !marke.fuenf) marke.fuenf = min; if (st.some(s => !s.bau) && !marke.station) marke.station = min;
    for (const s of l) if (!s.auftrag && s.typ !== 'schuerfer') sim.befiehl(s, { art: 'handel' }); else if (!s.auftrag) sim.befiehl(s, { art: 'abbau' });
    if (w.werftreihe.some(b => b.firma === f.id)) return;                        // erst abwarten, was schon bestellt ist
    const werft = w.stationen.filter(q => q.typ === 'werft' && !q.bau && sim.darfDocken(f.id, q)); if (!werft.length) return;
    const typ = ['kurier', 'kurier', 'schuerfer', 'frachter', 'frachter', 'frachter'][l.length];
    if (typ && f.konto > D.SCHIFFE[typ].preis + 1200 * l.length) sim.kaufeSchiff(typ, r.aus(werft));
    else if (l.length >= 6 && st.length < 2 && f.konto > 95000) {
      const typ = Object.keys(D.STATIONEN).filter(t => ['farm', 'huette', 'eiswerk', 'raffinerie'].includes(t)).sort((a, b) => sim.aussicht(b) - sim.aussicht(a))[0], nah = w.systeme.filter(q => sim.gefahr[q.id] < 0.5 && (q.besitzer < 0 || sim.bez(f.id, q.besitzer) >= -10));
      for (let k = 0; k < 60; k++) { const s = r.aus(nah), a = r.z() * 6.28, d = r.von(900, 4300), q = sim.baueStation(typ, s.id, Math.cos(a) * d, Math.sin(a) * d); if (q.ok) { const fr = l.filter(x => x.typ === 'frachter'); fr.slice(0, 2).forEach(x => sim.befiehl(x, { art: 'versorgen', st: q.station.id })); break; } }
    }
  });
  assert.deepEqual(faul(w), []);
  assert.ok(marke.zwei < 30, 'zweites Schiff erst nach ' + marke.zwei); assert.ok(marke.fuenf < 110, 'fünftes Schiff erst nach ' + marke.fuenf); assert.ok(marke.station < 200, 'erste Station erst nach ' + marke.station);
  assert.ok(wert() > 90000, 'Firmenwert nur ' + wert()); assert.ok((f.kredit || 0) < 40000, 'Schulden ' + f.kredit);
});
