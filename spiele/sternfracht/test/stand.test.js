// Spielstand: mitten im Geschehen als Text ablegen, wieder laden, weiterspielen.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { SF, partie, minuten, faul, flotte } = require('./hilfe.js');

test('Speichern und Laden alle paar Minuten, eine Stunde lang', () => {
  let sim = partie('speicher', { haerte: 'rau', konto: 300000 }); const st = sim.st.get(sim.meine()[0].dock), l = flotte(sim, st, ['frachter', 'schuerfer', 'korvette', 'korvette', 'jaeger']);
  sim.befiehl(l[0], { art: 'handel' }); sim.befiehl(l[1], { art: 'abbau' }); sim.befiehl(l[2], { art: 'jagd' }); sim.befiehl(l[3], { art: 'bewachen', st: st.id }); sim.befiehl(l[4], { art: 'begleiten', schiff: l[0].id });
  const typen = {};
  for (let i = 0; i < 15; i++) {
    minuten(sim, 4 + (i % 3) * 0.13);
    const text = sim.sichere(), neu = JSON.parse(text); assert.deepEqual(faul(neu), []); assert.ok(text.length < 600000, 'zu groß: ' + text.length);
    const n = sim.w.schiffe.length, f = sim.ich(), konto = f.konto; sim = new SF.Sim(neu);
    assert.equal(sim.w.schiffe.length, n); assert.ok(Math.abs(sim.ich().konto - konto) < 0.01); assert.equal(sim.ich().name, 'Probe & Co.');
    for (const s of sim.meine()) if (s.auftrag) typen[s.auftrag.art] = 1;
  }
  assert.ok(Object.keys(typen).length >= 3, 'Aufträge gehen beim Laden verloren'); minuten(sim, 5); assert.ok(sim.ich().konto !== 0);
});
