// Die Welt ohne Spieler: Jede Galaxie muss aufgehen, und über Stunden darf nichts aussterben, überlaufen oder kaputtgehen.
// SF_STUNDEN=8 node --test … rechnet länger.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { SF, partie, minuten, faul } = require('./hilfe.js');
const D = SF.daten, STUNDEN = +process.env.SF_STUNDEN || 2;

test('150 Galaxien: verbunden, vollständig, jeder Clan hat ein Nest, gleiche Saat ergibt dieselbe Welt', () => {
  for (let i = 0; i < 150; i++) {
    const w = SF.baueGalaxie('welt' + i, { haerte: ['ruhig', 'normal', 'rau'][i % 3] }), n = w.systeme.length;
    const da = new Set([0]), l = [0]; while (l.length) { const s = l.pop(); for (const t of w.tore) if (t.sys === s && !da.has(t.zu)) { da.add(t.zu); l.push(t.zu); } }
    assert.equal(da.size, n, `welt${i}: nicht alles erreichbar`);
    for (const typ of D.PRODUKTION) assert.ok(w.stationen.some(s => s.typ === typ), `welt${i}: ${typ} fehlt`);
    for (const g of D.ROHSTOFFE) assert.ok(w.felder.some(f => f.gut === g), `welt${i}: ${g} fehlt`);
    for (const f of w.firmen) if (f.art === 'piraten') assert.ok(w.stationen.some(s => s.typ === 'nest' && s.firma === f.id), `welt${i}: ${f.name} ohne Nest`);
    for (const a of w.stationen) for (const b of w.stationen) if (a.id < b.id && a.sys === b.sys) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 250, `welt${i}: ${a.name} und ${b.name} überlappen`);
    assert.deepEqual(faul(w), [], 'welt' + i);
  }
  assert.equal(JSON.stringify(SF.baueGalaxie('gleich', { haerte: 'normal' })), JSON.stringify(SF.baueGalaxie('gleich', { haerte: 'normal' })));
});

for (const [saat, haerte] of [['probe', 'normal'], ['gamma', 'rau'], ['delta', 'ruhig']]) test(`${STUNDEN} Stunden „${saat}“ (${haerte}): lebendig und stabil`, () => {
  const sim = partie(saat, { haerte, spieler: false, vorlauf: 0 }), w = sim.w; let max = 0, minStaat = 9, zerstoert = 0;
  const alt = sim.zerstoere.bind(sim); sim.zerstoere = (z, von) => { zerstoert++; return alt(z, von); };
  minuten(sim, STUNDEN * 60, i => { if (i % 240 === 0) { max = Math.max(max, w.schiffe.length); minStaat = Math.min(minStaat, sim.staaten().length); } });
  assert.deepEqual(faul(w), []);
  assert.ok(max < 340 && w.schiffe.length > 110, 'Schiffe ' + w.schiffe.length + ' max ' + max); assert.ok(minStaat >= 2, 'nur ein Staat übrig');
  assert.ok(w.stationen.length > 55 && w.stationen.length < 130, 'Stationen ' + w.stationen.length); for (const typ of D.PRODUKTION) assert.ok(w.stationen.some(s => s.typ === typ && !s.bau), typ + ' ausgestorben');
  for (const g of D.GUT_LISTE) { const l = w.stationen.filter(s => !s.bau && s._L && s._L[g]); assert.ok(l.some(s => (s.lager[g] || 0) > 1), g + ' ist überall leer'); }
  assert.ok(zerstoert > (haerte === 'ruhig' ? 2 : 10), 'es passiert nichts: ' + zerstoert); assert.ok(w.firmen.filter(f => f.art === 'konzern' && !f.tot).length >= 6, 'Konzerne sterben aus');
  const ew = w.stationen.filter(s => s.typ === 'habitat'); assert.ok(ew.length >= 6 && ew.every(s => s.einw > 0.1));
});
