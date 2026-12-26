// Gemeinsames für die Tests: lädt den Simulationskern (ohne Grafik) und baut Partien auf.
const pfad = require('path').join(__dirname, '..');
for (const f of ['daten', 'kern', 'galaxie', 'sim', 'ki', 'politik', 'kampf', 'ereignisse', 'spieler']) require(pfad + '/' + f + '.js');
const SF = globalThis.SF;
exports.SF = SF;
exports.minuten = (sim, n, je) => { const N = Math.round(n * 60 / SF.daten.REGELN.schritt); for (let i = 0; i < N; i++) { sim.schritt(); if (je && je(i) === true) return true; } return false; };
exports.partie = (saat, o) => {
  o = o || {};
  const w = SF.baueGalaxie(saat, { haerte: o.haerte || 'normal' }), sim = new SF.Sim(w);
  exports.minuten(sim, o.vorlauf === undefined ? 3 : o.vorlauf);
  if (o.spieler !== false) { sim.gruendeSpieler({ name: 'Probe & Co.' }); if (o.konto) sim.ich().konto = o.konto; }
  return sim;
};
// Findet alles, was in einem Spielstand nichts zu suchen hat: NaN, unendlich, undefined, Funktionen
exports.faul = w => {
  const l = [];
  const geh = (o, p, t) => { if (l.length > 5 || t > 12) return; if (typeof o === 'number') { if (!Number.isFinite(o)) l.push(p + '=' + o); } else if (typeof o === 'function') l.push(p + ' Funktion'); else if (o && typeof o === 'object') for (const k in o) if (k[0] !== '_') geh(o[k], p + '.' + k, t + 1); };
  geh(w, 'w', 0);
  return l;
};
// Eigene Flotte an einer Station
exports.flotte = (sim, st, typen) => typen.map(t => sim.neuesEigenes(t, st));
exports.station = (sim, f) => sim.w.stationen.find(f);
