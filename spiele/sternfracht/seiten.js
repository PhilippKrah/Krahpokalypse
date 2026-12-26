// Sternfracht – Oberfläche, Teil 2: die Seiten. Listen, Inspektoren für jedes Ding auf der Karte, Kauf, Bau, Befehle.
//
// Eine Seite: { titel(p), unter(p), bild(p), html(p), wahl(p): Auswahl auf der Karte, gibt(p): existiert das Ding noch?, reiter }
// Wer eine Seite ergänzt, liefert nur Text; das Auffrischen erledigt U.zeichne(). Handlungen stehen in U.tat.
(function (SF) {
'use strict';
const D = SF.daten, R = D.REGELN, G = D.GUETER, klemme = SF.klemme, U = SF.ui, F = U.f, S = U.seiten, esc = F.esc, sym = U.sym;
let lager = {};                                     // zuletzt berechnete Geschäfte, siehe U.geschaefte
const T = s => D.SCHIFFE[s.typ], ST = s => D.STATIONEN[s.typ], rolle = s => T(s).rolle, sp = () => U.sim.w.spieler;
const MARKE = { fracht: 'dreieck', bergbau: 'raute', kampf: 'keil' };
const FELD = { erz: 'Erzfeld', eis: 'Eisfeld', gas: 'Gaswolke', kristall: 'Kristallfeld' };

// ---------- Bausteine ----------
const punkt = f => `<i class="punkt" style="--f:${SF.hex(f.farbe)}"></i>`;
const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const fName = f => esc(f.kurz && f.kurz.length < f.name.length ? f.kurz : f.name);
const stName = st => ST(st).name + ' ' + esc(st.name);
const sysName = i => esc(U.sim.w.systeme[i].name);
const gutSym = g => sym(SF.symbolVon[g], G[g].farbe);
const balken = (v, f) => `<div class="balken"><i style="width:${Math.round(klemme(v, 0, 1) * 1000) / 10}%${f ? ';--f:' + f : ''}"></i></div>`;
const knopf = (name, a, d, kl, icon) => `<button class="kn ${kl || ''}" data-a="${a}"${Object.keys(d || {}).map(k => ` data-${k}="${esc(d[k])}"`).join('')}>${icon ? sym(icon) : ''}<span>${name}</span></button>`;
// o: { a, d, bild, titel, unter, rechts, k, kl }
const zeile = o => { const inhalt = `${o.bild ? `<span class="zs${o.wartet ? ' wartet' : ''}">${o.bild}</span>` : ''}<span class="zt"><b>${o.titel}</b>${o.unter ? `<small>${o.unter}</small>` : ''}</span>${o.rechts ? `<span class="zr">${o.rechts}</span>` : ''}`, k = o.k !== undefined ? ` data-k="${o.k}"` : ''; return o.a ? `<button class="zeile ${o.kl || ''}"${k} data-a="${o.a}"${Object.keys(o.d || {}).map(q => ` data-${q}="${esc(o.d[q])}"`).join('')}>${inhalt}</button>` : `<div class="zeile ${o.kl || ''}"${k}>${inhalt}</div>`; };
const liste = l => `<div class="liste">${l.join('')}</div>`;
const lnk = (text, art, id) => `<button class="lnk" data-a="ding" data-art="${art}" data-id="${id}">${text}</button>`;
const schiffBild = s => sym(MARKE[rolle(s)], U.sim.w.firmen[s.firma].farbe);
const stBild = st => sym(SF.symbolVon[st.typ], U.sim.w.firmen[st.firma].farbe);
const rest = bis => F.dauer(bis - U.sim.w.zeit);
const firmaZeile = f => { const eigen = f.id === sp(), b = eigen ? 0 : U.sim.bez(sp(), f.id); return zeile({ a: eigen ? 'seite' : 'seite', d: eigen ? { s: 'firma' } : { s: 'fremdfirma', id: f.id }, bild: sym(f.art === 'staat' ? 'fahne' : f.art === 'piraten' ? 'totenkopf' : 'koffer', f.farbe), titel: esc(f.name), unter: eigen ? 'Das bist du' : rufText(f, b), rechts: eigen ? '' : `<span class="${b <= -5 ? 'schlecht' : b >= 25 ? 'gut' : 'leise'}">Ruf ${Math.round(b)}</span>` }); };
const rufText = (f, b) => { const z = U.sim; if (f.art === 'piraten') return z.geschuetzt(f.id) ? `Hat Schutzgeld bekommen, noch ${rest(z.ich().schutz[f.id])}` : b >= 20 ? 'Lässt dich in Ruhe' : 'Greift an, wenn es sich lohnt'; if (z.istFeind(sp(), f.id)) return 'Schießt auf dich'; return b < R.rufHafenZu ? 'Häfen sind für dich gesperrt' : b < -5 ? 'Misstrauisch' : b < 25 ? 'Neutral' : b < 60 ? 'Schätzt dich' : 'Freund des Hauses'; };
const rufBalken = b => `<div class="ruf" role="img" aria-label="Ruf ${Math.round(b)}"><i style="${b < 0 ? 'right:50%' : 'left:50%'};width:${Math.abs(b) / 2}%;background:${b < 0 ? 'var(--schlecht)' : 'var(--gut)'}"></i></div>`;

// ---------- Kurven ----------
const breite = () => Math.max(240, (document.getElementById('inhalt').clientWidth || 360) - 28);
// Kleine Kurve in Listen: Verlauf gedämpft, letzter Punkt betont
const kleinKurve = (l, farbe) => { l = l.slice(-40); if (l.length < 2) return '<svg class="fk"></svg>'; const a = Math.min(...l), b = Math.max(...l), h = Math.max(b - a, 0.12), m = (a + b) / 2, y = v => 11 - (v - m) / h * 16, x = i => 2 + i / (l.length - 1) * 55; return `<svg class="fk" viewBox="0 0 62 22" aria-hidden="true"><path d="M${l.map((v, i) => x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('L')}" fill="none" stroke="#5d6f92" stroke-width="1.6" stroke-linejoin="round"/><circle cx="57" cy="${y(l[l.length - 1]).toFixed(1)}" r="3" fill="${farbe}"/></svg>`; };
const rundeTeiler = (a, b, n) => { const d = (b - a) / n || 1, p = Math.pow(10, Math.floor(Math.log10(d))), q = d / p, s = (q > 5 ? 10 : q > 2 ? 5 : q > 1 ? 2 : 1) * p, l = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9; v += s) l.push(Math.round(v * 1e6) / 1e6); return l; };
// Verlauf als Linie. werte: Zahlen, text(v): Beschriftung, wann(i): Zeitpunkt
function linie(werte, o) {
  if (werte.length < 2) return '<p class="leise klein">Hier entsteht ein Verlauf, sobald etwas Zeit vergangen ist.</p>';
  const W = breite(), H = o.h || 112, L = 46, a0 = Math.min(...werte, o.von === undefined ? Infinity : o.von), b0 = Math.max(...werte, o.bis === undefined ? -Infinity : o.bis), luft = (b0 - a0 || Math.abs(b0) || 1) * 0.08, a = a0 - luft, b = b0 + luft, x = i => L + i / (werte.length - 1) * (W - L - 6), y = v => 8 + (b - v) / (b - a) * (H - 16);
  const t = rundeTeiler(a, b, 3), pf = werte.map((v, i) => x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('L'), n = werte.length - 1;
  return `<div class="kurve" data-l="${L}" data-r="6" data-werte="${esc(JSON.stringify(werte.map((v, i) => [o.text(v), o.wann(i)])))}"><svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.name}">${t.map(v => `<line x1="${L}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#1f2b45"/><text x="${L - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${o.achse(v)}</text>`).join('')}<path d="M${pf}L${x(n)} ${H - 8}L${L} ${H - 8}Z" fill="${o.farbe}" opacity=".1"/><path d="M${pf}" fill="none" stroke="${o.farbe}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><line class="faden" y1="4" y2="${H - 4}" stroke="#6f82a8"/><circle cx="${x(n)}" cy="${y(werte[n])}" r="4.5" fill="${o.farbe}" stroke="var(--blatt)" stroke-width="2"/></svg><span class="zeig"></span></div>`;
}
// Gewinn und Verlust je Minute als Säulen um die Nulllinie
function saeulen(werte, o) {
  if (werte.length < 3) return '<p class="leise klein">Nach ein paar Minuten steht hier, was du je Minute verdienst.</p>';
  const W = breite(), H = 104, L = 46, b = Math.max(100, ...werte), a = Math.min(0, ...werte), y = v => 6 + (b - v) / (b - a) * (H - 12), je = (W - L) / werte.length, br = Math.min(20, Math.max(1.5, je - 2)), t = rundeTeiler(a, b, 3);
  return `<div class="kurve" data-l="${L}" data-r="0" data-saeulen="1" data-werte="${esc(JSON.stringify(werte.map((v, i) => [F.plus(v) + ' Cr', o.wann(i)])))}"><svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.name}">${t.map(v => `<line x1="${L}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v === 0 ? '#3a4a6c' : '#1f2b45'}"/><text x="${L - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${F.kurz(v)}</text>`).join('')}${werte.map((v, i) => { const h = Math.abs(y(v) - y(0)); if (h < 0.5) return ''; const x = L + i * je + (je - br) / 2, r = Math.min(br / 2, 4, h), y0 = y(0), y1 = y(v), s = v > 0 ? 1 : -1; return `<path d="M${x.toFixed(1)} ${y0.toFixed(1)}V${(y1 + s * r).toFixed(1)}q0 ${-s * r} ${r} ${-s * r}h${(br - 2 * r).toFixed(1)}q${r} 0 ${r} ${s * r}V${y0.toFixed(1)}Z" fill="${v > 0 ? 'var(--gut)' : 'var(--schlecht)'}"/>`; }).join('')}<line class="faden" y1="2" y2="${H - 2}" stroke="#6f82a8"/></svg><span class="zeig"></span></div>`;
}

// ---------- Was tut ein Schiff gerade? ----------
U.dingName = (art, o) => art === 'station' ? o.name : art === 'schiff' ? o.name : art === 'feld' ? FELD[o.gut] : art === 'tor' ? 'Tor nach ' + U.sim.w.systeme[o.zu].name : art === 'behaelter' ? 'Treibgut' : art === 'bahn' ? 'Highway' : o.name || '';
const st = id => U.sim.st.get(id);
const stKurz = id => { const q = st(id); return q ? esc(q.name) : 'eine Station, die es nicht mehr gibt'; };
// Kampfschiffe sagen zuerst, wozu sie unterwegs sind
const dienst = (s, text) => { const a = s.firma === sp() && s.auftrag && { jagd: 'Jagt Piraten', bewachen: 'Auf Wache', ueberfall: 'Auf der Lauer', angriff: 'Im Angriff', erobern: 'Im Angriff', pluendern: 'Auf Beutezug' }[s.auftrag.art]; return a ? a + ': ' + text : text[0].toUpperCase() + text.slice(1); };
U.lage = function (s) {
  const z = U.sim, p = s.plan[0], q = s.plan[1];
  if (s.meidet) return 'Weicht einer Übermacht aus';
  if (s.feind) { const f = z.sf.get(s.feind) || z.st.get(s.feind); return f ? `Im Kampf mit „${esc(f.name)}“` : 'Im Kampf'; }
  if (s.flucht) return 'Auf der Flucht';
  if (s.rueckzug) return 'Zieht sich zur Reparatur zurück';
  if (s.folgt) { const f = z.sf.get(s.folgt); if (f) return `Fliegt mit „${esc(f.name)}“`; }
  if (!p) return s.dock ? `Liegt in ${stKurz(s.dock)}` : s.auftrag ? 'Unterwegs' : `Wartet in ${sysName(s.sys)}`;
  switch (p[0]) {
    case 'zu': {
      if (s.dock && s.dock !== p[1] && s.warte > 0) return q && q[0] === 'verk' ? `Lädt ${G[q[2]].name} in ${stKurz(s.dock)}` : `Legt ab in ${stKurz(s.dock)}`;
      if (q && q[0] === 'kauf') return `Holt ${G[q[2]].name} von ${stKurz(p[1])}`;
      if (q && q[0] === 'verk') return `Bringt ${F.zahl(z.ladungSumme(s) || q[3])} t ${G[q[2]].name} nach ${stKurz(p[1])}`;
      return `Fliegt nach ${stKurz(p[1])}`;
    }
    case 'kauf': return `Lädt ${G[p[2]].name} in ${stKurz(p[1])}`;
    case 'verk': return `Entlädt ${G[p[2]].name} in ${stKurz(p[1])}`;
    case 'feld': { const f = z.felder.get(p[1]); return f ? `Fliegt zum ${FELD[f.gut]} in ${sysName(f.sys)}`.replace('zum Gaswolke', 'zur Gaswolke') : 'Sucht ein Feld'; }
    case 'abbau': { const f = z.felder.get(p[1]); return f ? `Schürft ${G[f.gut].name} in ${sysName(f.sys)}` : 'Schürft'; }
    case 'ort': return dienst(s, s.sys === p[1] ? `kreuzt in ${sysName(s.sys)}` : `fliegt nach ${sysName(p[1])}`);
    case 'warte': return dienst(s, s.dock ? `wartet in ${stKurz(s.dock)}` : `hält Position in ${sysName(s.sys)}`);
    case 'bergen': return 'Sammelt Treibgut ein';
  }
  return 'Unterwegs';
};
// Restzeit bis zum nächsten Halt, entlang des geplanten Wegs
U.ankunft = function (s) {
  const z = U.sim, v = T(s).v; if (!s.ziel) return 0;
  if (!s.weg) return z.zeitVon(s.sys, s.x, s.y, s.ziel, v);
  let t = 0, x = s.x, y = s.y; const geo = z.geo[s.sys], P = {};
  for (let i = 0; i < s.weg.length; i++) {
    const b = s.weg[i];
    if (b[0] === 'p') { t += Math.hypot(b[1] - x, b[2] - y) / v; x = b[1]; y = b[2]; }
    else if (b[0] === 'b') { const k = geo.kanten[b[1]]; t += (k.len - (i ? 0 : s.bp || 0)) / R.vBahn; SF.bahnPunkt(k, k.len, b[2], P, 0); x = P.x; y = P.y; }
    else if (b[0] === 't') { const u = z.tore.get(z.tore.get(b[1]).ziel); return t + R.sprung + z.zeitVon(u.sys, u.x, u.y, s.ziel, v); }
  }
  return t;
};
U.auftragText = function (a) {
  if (!a) return 'Kein Auftrag';
  const z = U.sim, ziel = a.ziel && (z.sf.get(a.ziel) || z.st.get(a.ziel));
  switch (a.art) {
    case 'handel': return 'Handelt frei';
    case 'route': return `Feste Route: ${G[a.g].name}, ${stKurz(a.von)} → ${stKurz(a.nach)}`;
    case 'geschaeft': return `Bringt einmal ${a.ware.map(q => G[q[0]].name).join(', ')} nach ${stKurz(a.nach)}`;
    case 'versorgen': return `Versorgt ${stKurz(a.st)}`;
    case 'abbau': return a.st ? `Schürft für ${stKurz(a.st)}` : a.feld ? 'Schürft in einem festen Feld' : 'Schürft, wo es sich lohnt';
    case 'flieg': return a.st ? `Fliegt nach ${stKurz(a.st)}` : `Fliegt nach ${sysName(a.sys)}`;
    case 'halt': return 'Hält an'; case 'verkaufen': return 'Verkauft die Ladung'; case 'bergen': return 'Sammelt Treibgut ein';
    case 'begleiten': { const f = z.sf.get(a.schiff); return f ? `Begleitet „${esc(f.name)}“` : 'Begleitet'; }
    case 'bewachen': return `Bewacht ${a.st ? stKurz(a.st) : sysName(a.sys)}`;
    case 'jagd': { const f = a.schiff && z.sf.get(a.schiff); return f ? `Jagt „${esc(f.name)}“` : 'Jagt Piraten'; }
    case 'angriff': return ziel ? `Greift „${esc(ziel.name)}“ an` : 'Greift an'; case 'erobern': return ziel ? `Erobert ${esc(ziel.name)}` : 'Erobert'; case 'pluendern': return ziel ? `Plündert ${esc(ziel.name)}` : 'Plündert';
    case 'ueberfall': return `Lauert Frachtern in ${sysName(a.sys)} auf`;
  }
  return '';
};
const gleich = (a, b) => !!a && !!b && a.art === b.art && ['st', 'ziel', 'schiff', 'feld', 'sys', 'von', 'nach', 'g'].every(k => (a[k] || 0) === (b[k] || 0));
U.befiehl = function (s, a, text) {
  U.sim.befiehl(s, a); U.aktiv = s.id; lager = {};
  const e = U.oben(); if (!(e && U.groesse !== 'zu' && e.s === 'schiff' && +e.p.id === s.id)) U.sag(text || `„${s.name}“: ${U.auftragText(a).replace(/&amp;/g, '&').replace(/&#39;/g, "'")}`);          // auf der Schiffsseite steht es ohnehin
  SF.ton('ok'); U.zeichne(); U.bereiche();
};

// ---------- Was kann man mit einem Ding anstellen? ----------
// Liefert Befehle für eigene Schiffe: { id, name, sym, passt(schiff), auftrag(schiff), gewalt, braucht: Schiffstyp zum Kaufen }
U.befehle = function (art, o) {
  const z = U.sim, l = [], K = s => rolle(s) === 'kampf', Fr = s => rolle(s) === 'fracht', B = s => rolle(s) === 'bergbau', neu = (id, name, sy, passt, auftrag, x) => l.push(Object.assign({ id, name, sym: sy, passt, auftrag }, x));
  if (art === 'station') {
    const eigen = o.firma === sp(), darf = z.darfDocken(sp(), o), Q = ST(o);
    if (eigen) {
      neu('versorgen', o.bau ? 'Baustelle beliefern' : 'Versorgen', 'kiste', Fr, () => ({ art: 'versorgen', st: o.id }), { braucht: 'frachter' });
      if (!o.bau && Object.keys(Q.rein || {}).some(g => G[g].stufe === 0)) neu('schuerfen', 'Rohstoff schürfen', 'bohrer', B, () => ({ art: 'abbau', st: o.id }), { braucht: 'schuerfer' });
    }
    if (darf) neu('hin', 'Hinfliegen', 'folgen', () => true, () => ({ art: 'flieg', st: o.id }));
    neu('bewachen', 'Bewachen', 'schild', K, () => ({ art: 'bewachen', st: o.id }), { braucht: 'korvette' });
    if (!eigen) {
      neu('pluendern', 'Lager plündern', 'greifer', K, () => ({ art: 'pluendern', ziel: o.id }), { gewalt: true, braucht: 'korvette' });
      if (!o.bau) neu('erobern', 'Erobern', 'fahne', s => s.typ === 'zerstoerer', () => ({ art: 'erobern', ziel: o.id }), { gewalt: true, braucht: 'zerstoerer' });
      neu('angriff', 'Zerstören', 'fadenkreuz', K, () => ({ art: 'angriff', ziel: o.id }), { gewalt: true, braucht: 'zerstoerer' });
    }
  } else if (art === 'schiff') {
    if (o.firma === sp()) { if (!K(o)) neu('begleiten', 'Geleitschutz geben', 'begleit', s => K(s) && s.id !== o.id, () => ({ art: 'begleiten', schiff: o.id }), { braucht: 'korvette' }); else neu('begleiten', 'Anschließen', 'begleit', s => K(s) && s.id !== o.id && o.folgt !== s.id, () => ({ art: 'begleiten', schiff: o.id })); }
    else if (z.w.firmen[o.firma].art === 'piraten') neu('jagd', 'Jagen', 'fadenkreuz', K, () => ({ art: 'jagd', schiff: o.id }), { braucht: 'korvette' });
    else neu('angriff', 'Angreifen', 'fadenkreuz', K, () => ({ art: 'angriff', ziel: o.id }), { gewalt: true, braucht: 'korvette' });
  } else if (art === 'feld') neu('schuerfen', 'Hier schürfen', 'bohrer', B, () => ({ art: 'abbau', feld: o.id }), { braucht: 'schuerfer' });
  else if (art === 'behaelter') neu('bergen', 'Einsammeln', 'greifer', s => z.freierRaum(s) >= 1 || s.plan.length > 0, () => ({ art: 'bergen', sys: o.sys, x: o.x, y: o.y }));
  else if (art === 'system') { neu('streife', 'Patrouillieren', 'schild', K, () => { const k = z.geo[o.id].knoten[0] || { x: 900, y: 900 }; return { art: 'bewachen', sys: o.id, x: Math.round(k.x), y: Math.round(k.y) }; }, { braucht: 'korvette' }); neu('auflauern', 'Frachtern auflauern', 'totenkopf', K, () => ({ art: 'ueberfall', sys: o.id }), { gewalt: true, braucht: 'korvette' }); }
  return l;
};
const befehlKnoepfe = (art, o, gewalt) => { const l = U.befehle(art, o).filter(b => !!b.gewalt === !!gewalt); return l.length ? `<div class="raster">${l.map(b => { const n = U.sim.meine().filter(s => gleich(s.auftrag || s.dauer, b.auftrag(s))).length; return `<button class="kn ${gewalt ? 'rot' : ''} ${n ? 'an' : ''}" data-a="befehlAn" data-art="${art}" data-id="${o.id}" data-b="${b.id}">${sym(b.sym)}<span>${b.name}${n > 1 ? ` <small>${n}</small>` : ''}</span></button>`; }).join('')}</div>` : ''; };

// Wer soll es tun?
S.schiffwahl = {
  gibt: p => !!U.ding(p.art, p.id) && !!U.befehle(p.art, U.ding(p.art, p.id)).find(b => b.id === p.b), wahl: p => ({ art: p.art, id: p.id }),
  titel: p => U.befehle(p.art, U.ding(p.art, p.id)).find(b => b.id === p.b).name, unter: p => esc(U.dingName(p.art, U.ding(p.art, p.id))),
  html(p) {
    const z = U.sim, o = U.ding(p.art, p.id), b = U.befehle(p.art, o).find(q => q.id === p.b), ort = p.art === 'system' ? { sys: o.id, x: 0, y: 0 } : o;
    const zeit = s => z.zeitVon(s.sys, s.x, s.y, ort, T(s).v), l = U.ordne('wahl', z.meine().filter(b.passt), s => (s.id === U.aktiv ? -1e6 : 0) + (s.auftrag ? 500 : 0) + zeit(s));
    const folge = b.gewalt ? gewaltFolgen(p.art, o, b.id) : '';
    return `${folge ? `<p class="warn klein">${folge}</p>` : ''}${l.length ? liste(l.map(s => { const an = gleich(s.auftrag, b.auftrag(s)) || gleich(s.dauer, b.auftrag(s)); return zeile({ k: s.id, a: 'befehlSchiff', d: { schiff: s.id }, kl: an ? 'an' : '', bild: schiffBild(s), wartet: !s.auftrag, titel: esc(s.name), unter: an ? U.lage(s) : U.auftragText(s.auftrag), rechts: an ? sym('haken', 'var(--ich)') : F.dauer(zeit(s)) }); })) : `<p>Dafür fehlt dir ein ${{ frachter: 'Frachter', schuerfer: 'Schürfer', korvette: 'Kampfschiff', zerstoerer: 'Zerstörer' }[b.braucht] || 'freies Schiff'}.</p>`}${b.braucht ? `<div class="reihe">${knopf(T({ typ: b.braucht }).name + ' dafür kaufen', 'seite', { s: 'schifftyp', typ: b.braucht, auftrag: JSON.stringify(b.auftrag({})) }, l.length ? '' : 'haupt')}</div>` : ''}`;
  }
};
function gewaltFolgen(art, o, id) {
  const z = U.sim, f = art === 'system' ? null : z.w.firmen[o.firma], b = z.w.systeme[art === 'system' ? o.id : o.sys].besitzer, l = [];
  if (f && f.art === 'piraten') return art === 'station' ? 'Ein Nest wehrt sich mit allem, was es hat.' : '';
  if (f) l.push(fName(f)); if (b >= 0 && (!f || b !== f.id)) l.push(fName(z.w.firmen[b]));
  return `Das kostet Ruf${l.length ? ' bei ' + l.join(' und ') : ''}${art === 'system' ? ' und bei jedem, den du ausraubst' : ''}. Wer dir zu lange böse ist, sperrt seine Häfen und schießt.`;
}
Object.assign(U.tat, {
  befehlAn(d) {
    const o = U.ding(d.art, d.id), b = U.befehle(d.art, o).find(q => q.id === d.b), l = U.sim.meine().filter(b.passt);
    if (l.length === 1 && !b.gewalt && !gleich(l[0].auftrag, b.auftrag(l[0]))) { U.befiehl(l[0], b.auftrag(l[0])); return; }
    U.oeffne('schiffwahl', { art: d.art, id: d.art === 'planet' ? d.id : +d.id, b: d.b });
  },
  befehlSchiff(d) { const p = U.oben().p, s = U.ding('schiff', d.schiff), b = U.befehle(p.art, U.ding(p.art, p.id)).find(q => q.id === p.b), a = b.auftrag(s); if (gleich(s.auftrag, a) || gleich(s.dauer, a)) U.befiehl(s, null, `„${s.name}“ wartet auf Befehle`); else U.befiehl(s, a); }
});

// ---------- Flotte ----------
const schiffZeile = s => {
  const h = s.huelle / T(s).huelle, je = s.gewinn / Math.max(1, (U.sim.w.zeit - s.seit) / 60);
  return zeile({ k: s.id, a: 'ding', d: { art: 'schiff', id: s.id }, bild: schiffBild(s), wartet: !s.auftrag, titel: esc(s.name), unter: (s.hinweis && !s.feind ? `<span class="warn">${s.hinweis}</span>` : !s.auftrag ? `<span class="warn">Wartet auf Befehle</span> · ${s.dock ? stKurz(s.dock) : sysName(s.sys)}` : U.lage(s)) + (h < 0.7 ? ` · <span class="schlecht">Hülle ${F.prozent(h)}</span>` : ''), rechts: rolle(s) === 'kampf' ? (s.siege ? `${anzahl(s.siege, 'Sieg', 'Siege')}` : '') : s.gewinn > 1 ? `${F.je(je)}` : '' });
};
S.flotte = {
  titel: () => 'Flotte', reiter: 'flotte', unter: () => { const l = U.sim.meine(), u = l.reduce((q, s) => q + T(s).unterhalt, 0); return `${anzahl(l.length, 'Schiff', 'Schiffe')}, Unterhalt ${F.zahl(u)} Cr/min`; },
  html(p) {
    const z = U.sim, alle = z.meine(), arten = ['fracht', 'bergbau', 'kampf'].filter(r => alle.some(s => rolle(s) === r));
    const l = U.ordne('flotte', alle.filter(s => !p.teil || p.teil === 'alle' || rolle(s) === p.teil), s => (s.auftrag ? 10 : 0) + ({ fracht: 0, bergbau: 1, kampf: 2 })[rolle(s)] + s.id / 1e9), frei = alle.filter(s => !s.auftrag && rolle(s) === 'fracht');
    const reihe = z.w.werftreihe.filter(b => b.firma === sp());
    return `<div class="reihe" style="margin-top:4px">${knopf('Schiff kaufen', 'seite', { s: 'kaufen' }, 'haupt', 'plus')}</div>${alle.length > 7 && arten.length > 1 ? `<div class="wahl">${[['alle', 'Alle']].concat(arten.map(r => [r, { fracht: 'Fracht', bergbau: 'Bergbau', kampf: 'Kampf' }[r]])).map(([r, n]) => `<button data-a="teil" data-t="${r}" class="${(p.teil || 'alle') === r ? 'an' : ''}">${n}</button>`).join('')}</div>` : ''}${frei.length > 1 ? `<div class="reihe">${knopf(`${frei.length} Wartende frei handeln lassen`, 'alleHandeln', {})}</div>` : ''}${liste(l.map(schiffZeile))}${reihe.length ? `<h3>In der Werft</h3>${liste(reihe.map((b, i) => { const q = z.st.get(b.st); return zeile({ k: 'w' + i, bild: sym('kran', '#8ae6ff'), titel: D.SCHIFFE[b.typ].name, unter: b.los ? `${esc(q.name)} in ${sysName(q.sys)}` : `Wartet in ${esc(q.name)}${b.fehlt ? ': ' + G[b.fehlt].name + ' fehlt' : ''}`, rechts: b.los ? F.dauer(b.rest / (z.w.systeme[q.sys]._m.werft || 1)) : '' }); }))}` : ''}`;
  }
};
U.tat.alleHandeln = () => { let n = 0; for (const s of U.sim.meine()) if (!s.auftrag && rolle(s) === 'fracht') { U.sim.befiehl(s, { art: 'handel' }); n++; } U.ordnung = {}; U.antwort({ ok: true, text: `${n === 1 ? '1 Schiff handelt' : n + ' Schiffe handeln'} jetzt frei` }); };

// ---------- Geschäfte ----------
// Von Hand ausgesuchte Geschäfte dürfen weiter reichen als das, was ein unerfahrener Kapitän von selbst findet
const weit = s => Math.max(3, U.sim.stufe(s) + 1);
U.geschaefte = function (s, o, n) {
  const k = s.id + JSON.stringify(o || {}), jetzt = performance.now(), a = lager[k];
  if (a && a.sim === U.sim && jetzt - a.t < (a.l.length ? 9000 : 2500)) return a.l;
  const f = U.sim.ich(), l = U.sim.bestesGeschaeft(Object.assign({ sys: s.sys, x: s.x, y: s.y, firma: s.firma, platz: T(s).laderaum, geld: Math.max(0, f.konto), radius: weit(s), v: T(s).v }, o), 60), aus = [], paar = new Set();
  for (const q of l) { const w = q.a.id + '_' + q.b.id; if (q.summe < 30 || paar.has(w)) continue; paar.add(w); aus.push(q); if (aus.length >= (n || 12)) break; }
  if (Object.keys(lager).length > 30) lager = {};
  lager[k] = { t: jetzt, l: aus, sim: U.sim };
  return aus;
};
const ware = a => [[a.g, a.n]].concat(a.plus.map(x => [x.g, x.n]));
const geschaeftZeile = (a, s, tat) => { const w = ware(a), z = U.sim; return zeile({ k: a.a.id + '_' + a.b.id + a.g, a: tat || 'geschaeft', d: { schiff: s.id, von: a.a.id, nach: a.b.id, g: a.g, ware: JSON.stringify(w) }, bild: gutSym(a.g), titel: w.map(([g, n]) => `${n} t ${G[g].name}`).join(', '), unter: `${esc(a.a.name)} → ${esc(a.b.name)}${a.a.sys !== a.b.sys ? ' in ' + sysName(a.b.sys) : ''}${a.gefahr > 0.9 ? ' · <span class="warn">gefährlich</span>' : ''}`, rechts: `<span class="gut">+${F.zahl(a.summe)} Cr</span><small>${F.dauer(a.zeitGesamt)}</small>` }); };
S.geschaefte = {
  reiter: 'markt', gibt: p => !!U.ding('schiff', p.schiff) && (!p.von || !!st(p.von)) && (!p.nach || !!st(p.nach)), wahl: p => ({ art: 'schiff', id: p.schiff }),
  titel: p => p.g ? G[p.g].name + (p.von ? ' ab ' + stKurz(p.von) : p.nach ? ' für ' + stKurz(p.nach) : '') : 'Geschäfte', unter: p => { const s = U.ding('schiff', p.schiff); return `Für „${esc(s.name)}“, ${T(s).laderaum} t Laderaum`; },
  html(p) {
    const s = U.ding('schiff', p.schiff), o = {}; if (p.g) o.gut = p.g; if (p.von) o.vonStation = p.von; if (p.nach) o.zuStation = p.nach; if (p.g || p.von || p.nach) o.radius = 99;
    const l = U.geschaefte(s, o, 14);
    return schiffChips(s, 'geschaefte') + (l.length ? liste(l.map(a => geschaeftZeile(a, s))) : `<p class="leise">${U.sim.ich().konto < 200 ? 'Ohne Geld keine Ware. Ein Kredit steht unter Firma.' : 'Gerade lohnt sich hier nichts. Preise ändern sich mit jeder Lieferung.'}</p>`);
  }
};
// Für welches Schiff? Nur, wenn es mehrere gibt
const schiffChips = s => { const l = U.sim.meine().filter(q => rolle(q) === 'fracht'); return l.length > 1 ? `<div class="wahl">${U.ordne('chips', l, q => (q.id === s.id ? -2 : q.auftrag ? 1 : 0)).slice(0, 14).map(q => `<button data-a="fuerSchiff" data-id="${q.id}" class="${q.id === s.id ? 'an' : ''}">${sym('dreieck', q.auftrag ? '#74839f' : 'var(--ich)')}${esc(q.name)}</button>`).join('')}</div>` : ''; };
const lader = () => { const l = U.sim.meine().filter(s => rolle(s) === 'fracht'); return l.find(s => s.id === U.aktiv) || l.find(s => !s.auftrag) || l[0] || null; };
Object.assign(U.tat, {
  fuerSchiff(d) { const e = U.oben(); U.aktiv = +d.id; if (e.p.schiff) e.p.schiff = +d.id; U.waehleAus(); U.zeichne(); },
  geschaeft(d) { const s = U.ding('schiff', d.schiff), a = { art: 'geschaeft', von: +d.von, nach: +d.nach, ware: JSON.parse(d.ware) }; U.zeige('schiff', s.id, { statt: U.oben().s !== 'schiff' && U.oben().s !== 'markt', flug: true }); U.befiehl(s, a); }
});

// ---------- Schiff ----------
const ladung = s => { const l = Object.keys(s.ladung).filter(g => s.ladung[g] >= 1); return l.length ? `<div class="chips">${l.map(g => `<span class="chip">${gutSym(g)}${F.zahl(s.ladung[g])} t ${G[g].name}</span>`).join('')}</div>` : ''; };
const werte = s => { const t = T(s), z = U.sim, voll = z.ladungSumme(s), h = s.huelle / t.huelle; return `<div class="werte">${t.laderaum > 20 ? `<span>Laderaum</span>${balken(voll / t.laderaum)}<span class="z">${F.zahl(voll)} / ${t.laderaum} t</span>` : ''}<span>Hülle</span>${balken(h, h < 0.4 ? 'var(--schlecht)' : h < 0.75 ? 'var(--warn)' : 'var(--gut)')}<span class="z">${F.prozent(h)}</span><span>Schild</span>${balken(s.schild / t.schild, 'var(--licht)')}<span class="z">${F.prozent(s.schild / t.schild)}</span></div>`; };
S.schiff = {
  gibt: p => !!U.ding('schiff', p.id), wahl: p => ({ art: 'schiff', id: p.id }), offen: p => { const s = U.ding('schiff', p.id); if (s && s.firma === sp()) U.aktiv = s.id; },
  bild: p => schiffBild(U.ding('schiff', p.id)), titel: p => '„' + esc(U.ding('schiff', p.id).name) + '“',
  unter: p => { const s = U.ding('schiff', p.id), f = U.sim.w.firmen[s.firma]; return s.firma === sp() ? `${T(s).name} · ${esc(s.kapitaen)}, Stufe ${U.sim.stufe(s)}` : `${T(s).name} · ${fName(f)}`; },
  html(p) {
    const s = U.ding('schiff', p.id), z = U.sim, f = z.w.firmen[s.firma], eigen = s.firma === sp(), an = U.ankunft(s), ort = s.dock ? `Am Dock in ${sysName(s.sys)}` : s.bahn ? `Auf dem Highway in ${sysName(s.sys)}` : `In ${sysName(s.sys)}`;
    const kopf = `<div class="lage"><b>${U.lage(s)}</b><small>${ort}${an > 1 ? ` · noch ${F.dauer(an)}` : ''}</small>${s.hinweis && eigen ? `<small class="warn">${s.hinweis}</small>` : ''}${werte(s)}${ladung(s)}</div>`;
    return eigen ? kopf + eigenesSchiff(s) : kopf + fremdesSchiff(s, f);
  }
};
function eigenesSchiff(s) {
  const z = U.sim, a = s.auftrag, d = s.dauer, r = rolle(s), eigeneSt = z.meineStationen(), kn = [], voll = z.ladungSumme(s) >= 1, t = T(s), stufe = z.stufe(s), wert = z.verkaufspreis(s), dock = st(s.dock), darf = dock && ['werft', 'handel'].includes(dock.typ);
  const dazu = (id, name, sy, an) => kn.push(`<button class="kn ${an ? 'an' : ''}" data-a="auftrag" data-id="${s.id}" data-b="${id}">${sym(sy)}<span>${name}</span></button>`), ist = art => (a && a.art === art) || (d && d.art === art);
  if (r === 'fracht') { dazu('handel', 'Frei handeln', 'kreis', ist('handel')); dazu('geschaefte', 'Geschäft aussuchen', 'tausch', a && a.art === 'geschaeft'); dazu('route', 'Feste Route', 'route', ist('route')); if (eigeneSt.length) dazu('versorgen', 'Station versorgen', 'station', ist('versorgen')); }
  if (r === 'bergbau') { dazu('abbau', 'Frei schürfen', 'bohrer', ist('abbau') && !(d || a).feld && !(d || a).st); dazu('feld', 'Feld aussuchen', 'brocken', ist('abbau') && (d || a).feld); if (eigeneSt.some(q => Object.keys(ST(q).rein || {}).some(g => G[g].stufe === 0))) dazu('fuerst', 'Für eigenes Werk', 'station', ist('abbau') && (d || a).st); }
  if (r === 'kampf') { dazu('jagd', 'Piraten jagen', 'fadenkreuz', ist('jagd')); if (z.meine().length > 1) dazu('begleiten', 'Begleiten', 'begleit', ist('begleiten')); dazu('bewachen', 'Ort bewachen', 'schild', ist('bewachen')); dazu('angriff', 'Angreifen', 'fahne', a && ['angriff', 'erobern', 'pluendern'].includes(a.art)); dazu('ueberfall', 'Frachtern auflauern', 'totenkopf', ist('ueberfall')); }
  if (voll && !a) dazu('verkaufen', 'Ladung verkaufen', 'muenze');
  dazu('flieg', 'Hinfliegen', 'folgen', a && a.art === 'flieg'); if (a) dazu('halt', 'Anhalten', 'pause', a.art === 'halt');
  const geleit = z.meine().filter(q => q.folgt === s.id), naechste = R.erfahrung[stufe], vorschlag = !a && r === 'fracht' ? U.geschaefte(s, {}, 12).slice(0, 3) : [], rf = d && d.art === 'route' && d.rueck;
  return `${vorschlag.length ? `<h3>Lohnende Geschäfte in der Nähe</h3>${liste(vorschlag.map(q => geschaeftZeile(q, s)))}` : ''}<h3>Auftrag <small>${a ? U.auftragText(a) : ''}</small></h3>${rf ? `<p class="klein">Rückfracht: ${G[d.rueck].name} <button class="lnk" data-a="ohneRueck" data-id="${s.id}">weglassen</button></p>` : ''}<div class="raster">${kn.join('')}</div>${geleit.length ? `<h3>Geleitschutz</h3>${liste(geleit.map(schiffZeile))}` : ''}<h3>Schiff</h3><table class="tab">${r !== 'kampf' ? `<tr><td>Verdient</td><td>${F.cr(s.gewinn)}, ${F.je(s.gewinn / Math.max(1, (z.w.zeit - s.seit) / 60))}</td></tr>` : `<tr><td>Siege</td><td>${s.siege || 0}</td></tr>`}<tr><td>Erfahrung</td><td>${anzahl(s.fahrten, 'Fahrt', 'Fahrten')}${naechste ? `, Stufe ${stufe + 1} ab ${naechste}` : ''}</td></tr>${r === 'fracht' ? `<tr><td>Reichweite beim freien Handel</td><td>${anzahl(stufe, 'Sprung', 'Sprünge')}</td></tr>` : ''}<tr><td>Tempo · Unterhalt</td><td>${t.v} · ${t.unterhalt} Cr/min</td></tr></table><div class="reihe">${knopf('Umbenennen', 'taufe', { art: 'schiff', id: s.id }, '', 'stift')}<button class="kn" data-a="verkaufeSchiff" data-id="${s.id}" ${darf ? '' : 'disabled'}><span>Verkaufen <small>${F.kurz(wert)}</small></span></button></div>${darf ? '' : '<p class="klein leise">Verkaufen geht am Handelsposten oder an einer Werft.</p>'}${s.chronik.length ? `<h3>Logbuch</h3><table class="tab">${s.chronik.slice().reverse().map(([t0, x]) => `<tr><td>${esc(x)}</td><td class="leise">${F.vor(t0)}</td></tr>`).join('')}</table>` : ''}`;
}
function fremdesSchiff(s, f) {
  const z = U.sim, t = T(s), kopf = z.w.auftraege.find(a => a.art === 'kopf' && a.schiff === s.id), g = befehlKnoepfe('schiff', s, true), b = befehlKnoepfe('schiff', s, false);
  return `${kopf ? `<p class="warn">Auf dieses Schiff steht ein Kopfgeld: ${F.cr(kopf.bonus)}, noch ${rest(kopf.bis)}.</p>` : ''}${b}${liste([firmaZeile(f)])}<table class="tab"><tr><td>Kapitän</td><td>${esc(s.kapitaen)}</td></tr><tr><td>Laderaum · Tempo</td><td>${t.laderaum} t · ${t.v}</td></tr><tr><td>Feuerkraft</td><td>${F.zahl(t.schaden / t.takt)} je Sekunde</td></tr>${s.siege ? `<tr><td>Siege</td><td>${s.siege}</td></tr>` : ''}</table>${g ? `<h3>Mit Gewalt</h3>${g}<p class="klein leise">${gewaltFolgen('schiff', s)}</p>` : ''}`;
}
// Befehle von der Schiffsseite aus: erst was, dann wohin
U.tat.auftrag = function (d) {
  const s = U.ding('schiff', d.id), z = U.sim, los = (a, t) => U.befiehl(s, a, t), wahl = o => U.zielwahl(o), name = `„${esc(s.name)}“`;
  switch (d.b) {
    case 'handel': return los({ art: 'handel' }); case 'geschaefte': return U.oeffne('geschaefte', { schiff: s.id }); case 'route': return U.oeffne('route', { schiff: s.id });
    case 'abbau': return los({ art: 'abbau' }); case 'jagd': return los({ art: 'jagd' }); case 'halt': return los({ art: 'halt' }); case 'verkaufen': return los({ art: 'verkaufen' });
    case 'versorgen': case 'fuerst': { const l = z.meineStationen().filter(q => d.b === 'versorgen' || (!q.bau && Object.keys(ST(q).rein || {}).some(g => G[g].stufe === 0))), auf = q => d.b === 'versorgen' ? { art: 'versorgen', st: q.id } : { art: 'abbau', st: q.id }; if (l.length === 1) return los(auf(l[0])); return U.oeffne('stationswahl', { schiff: s.id, b: d.b }); }
    case 'feld': return wahl({ titel: 'Welches Feld?', text: `${name} schürft dort, bis du etwas anderes sagst.`, filter: art => art === 'feld', beiZiel: (art, o) => los({ art: 'abbau', feld: o.id }) });
    case 'flieg': return wahl({ titel: 'Wohin?', text: `Station oder freien Raum antippen. ${name} fliegt hin und wartet.`, ort: true, filter: (art, o) => art === 'station' && z.darfDocken(sp(), o), beiZiel: (art, o, ort) => los(art === 'station' ? { art: 'flieg', st: o.id } : Object.assign({ art: 'flieg' }, ort)) });
    case 'begleiten': return wahl({ titel: 'Wen begleiten?', text: 'Eines deiner Schiffe antippen.', filter: (art, o) => art === 'schiff' && o.firma === sp() && o.id !== s.id && o.folgt !== s.id, beiZiel: (art, o) => los({ art: 'begleiten', schiff: o.id }) });
    case 'bewachen': return wahl({ titel: 'Was bewachen?', text: 'Station oder Stelle im Raum antippen.', ort: true, filter: art => art === 'station', beiZiel: (art, o, ort) => los(art === 'station' ? { art: 'bewachen', st: o.id } : Object.assign({ art: 'bewachen' }, ort)) });
    case 'angriff': return wahl({ titel: 'Wen angreifen?', text: 'Fremdes Schiff oder fremde Station antippen.', filter: (art, o) => (art === 'schiff' || art === 'station') && o.firma !== sp(), beiZiel(art, o, ort, x, y) { if (art === 'schiff') return los({ art: z.w.firmen[o.firma].art === 'piraten' ? 'jagd' : 'angriff', [z.w.firmen[o.firma].art === 'piraten' ? 'schiff' : 'ziel']: o.id }); U.menue(esc(o.name), U.befehle('station', o).filter(b => b.gewalt && b.passt(s)).map(b => ({ name: b.name, sym: b.sym, tat: () => los(b.auftrag(s)) })), x, y); } });
    case 'ueberfall': return wahl({ titel: 'In welchem System?', text: `${name} sucht sich dort Frachter mit guter Ladung. Das kostet Ruf.`, ort: true, filter: () => false, beiZiel: (art, o, ort) => los({ art: 'ueberfall', sys: ort.sys }) });
  }
};
Object.assign(U.tat, {
  ohneRueck(d) { const s = U.ding('schiff', d.id); if (s.dauer) s.dauer.rueck = null; if (s.auftrag) s.auftrag.rueck = null; U.antwort({ ok: true, text: 'Fährt ohne Rückfracht' }); },
  async taufe(d) { const o = U.ding(d.art, d.id), n = await U.frage({ titel: 'Neuer Name', eingabe: o.name, laenge: 24, knoepfe: [['Abbrechen', null], ['Übernehmen', true, 'haupt']] }); if (n) { o.name = n; U.zeichne(); } },
  async verkaufeSchiff(d) { const s = U.ding('schiff', d.id), z = U.sim; if (z.meine().length === 1 && !z.w.werftreihe.some(b => b.firma === sp()) && !await U.frage({ titel: 'Dein letztes Schiff verkaufen?', text: 'Ohne Schiff verdienst du nichts.', knoepfe: [['Behalten', false, 'haupt'], ['Verkaufen', true, 'rot']] })) return; const e = z.verkaufeSchiff(s); if (U.antwort(e)) z.raeumeTote(); U.zeichne(); }
});
S.stationswahl = {
  gibt: p => !!U.ding('schiff', p.schiff), wahl: p => ({ art: 'schiff', id: p.schiff }), titel: p => p.b === 'versorgen' ? 'Welche Station versorgen?' : 'Für welches Werk?', unter: p => '„' + esc(U.ding('schiff', p.schiff).name) + '“',
  html(p) { const l = U.sim.meineStationen().filter(q => p.b === 'versorgen' || (!q.bau && Object.keys(ST(q).rein || {}).some(g => G[g].stufe === 0))); return liste(U.ordne('stw', l, q => (q.not ? 0 : 1)).map(q => zeile({ k: q.id, a: 'stationGewaehlt', d: { schiff: p.schiff, st: q.id, b: p.b }, bild: stBild(q), titel: stName(q), unter: (U.stationsNot(q) ? `<span class="warn">${U.stationsNot(q)}</span>` : 'Läuft') + ' · ' + sysName(q.sys), rechts: `${anzahl(versorger(q).length, 'Schiff', 'Schiffe')}` }))); }
};
U.tat.stationGewaehlt = d => { const s = U.ding('schiff', d.schiff); U.zurueck(); U.befiehl(s, d.b === 'versorgen' ? { art: 'versorgen', st: +d.st } : { art: 'abbau', st: +d.st }); };

// ---------- Feste Route: von wo, was, wohin ----------
S.route = {
  gibt: p => !!U.ding('schiff', p.schiff) && (!p.von || !!st(p.von)), wahl: p => p.von ? { art: 'station', id: p.von } : { art: 'schiff', id: p.schiff },
  titel: p => p.g ? `${G[p.g].name} wohin?` : p.von ? `Was von ${stKurz(p.von)}?` : 'Feste Route', unter: p => `Für „${esc(U.ding('schiff', p.schiff).name)}“, immer hin und zurück`,
  html(p) {
    const z = U.sim, s = U.ding('schiff', p.schiff), F0 = z.ich(), basis = { firma: s.firma, platz: T(s).laderaum, geld: Math.max(2000, F0.konto), v: T(s).v };
    if (!p.von) { const l = U.geschaefte(s, { radius: Math.max(2, weit(s)) }, 8); return `<div class="reihe" style="margin-top:4px">${knopf('Startstation auf der Karte wählen', 'routeKarte', { schiff: s.id }, 'haupt', 'route')}</div>${z.meineStationen().length ? `<h3>Ab eigener Station</h3>${liste(z.meineStationen().filter(q => q._gibt.length).map(q => zeile({ k: 'e' + q.id, a: 'routeVon', d: { schiff: s.id, von: q.id }, bild: stBild(q), titel: stName(q), unter: q._gibt.map(g => G[g].name).join(', ') })))}` : ''}<h3>Zurzeit gute Strecken</h3>${l.length ? liste(l.map(a => geschaeftZeile(a, s, 'routeFix'))) : '<p class="leise">Hier in der Nähe gerade keine.</p>'}`; }
    const von = st(p.von), o = Object.assign({ sys: von.sys, x: von.x, y: von.y, vonStation: von.id, radius: 99 }, basis);
    if (!p.g) { const eigen = von.firma === sp(), je = {}; for (const g of von._gibt) { const b = eigen ? null : z.geschaefte(Object.assign({ gut: g }, o), 1)[0]; je[g] = b ? b.gewinn / b.zeit * 60 : 0; } return liste(U.ordne('gut' + von.id, von._gibt.map(id => ({ id })), q => eigen ? 0 : -je[q.id]).map(({ id: g }) => zeile({ k: g, a: 'routeGut', d: { g }, bild: gutSym(g), titel: G[g].name, unter: `${F.zahl(von.lager[g] || 0)} t vorrätig`, rechts: eigen ? 'eigene Ware' : je[g] ? `<span class="gut">bis +${F.zahl(je[g])}/min</span>` : '<span class="leise">lohnt nicht</span>' }))); }
    const ziele = z.abn[p.g].filter(q => q.id !== von.id && z.darfDocken(sp(), q)).map(q => { const n = Math.min(T(s).laderaum, q._L[p.g].kap * 0.5), zeit = 2 * z.reisezeit(von, q) * (0.35 + 65 / T(s).v) + 8 + n / 11, g = von.firma === sp() || q.firma === sp() ? n * z.preisVerkauf(q, p.g, n) : n * (z.preisVerkauf(q, p.g, n) - z.preisKauf(von, p.g, n)); return { id: q.id, q, je: g / zeit * 60, zeit, eigen: q.firma === sp() }; }).sort((a, b) => (b.eigen - a.eigen) || b.je - a.je).slice(0, 14);
    return ziele.length ? liste(ziele.map(a => zeile({ k: a.id, a: 'routeFix', d: { schiff: s.id, von: von.id, nach: a.id, g: p.g }, bild: stBild(a.q), titel: stName(a.q), unter: `${sysName(a.q.sys)} · ${fName(z.w.firmen[a.q.firma])} · ${F.dauer(a.zeit)} hin und zurück`, rechts: a.eigen ? '<span class="gut">eigene</span>' : `<span class="${a.je > 0 ? 'gut' : 'schlecht'}">${F.je(a.je)}</span>` }))) : '<p class="leise">Das kauft zurzeit niemand.</p>';
  }
};
Object.assign(U.tat, {
  routeKarte(d) { U.zielwahl({ titel: 'Wo wird geladen?', text: 'Station antippen, die etwas verkauft.', filter: (art, o) => art === 'station' && o._gibt.length > 0 && U.sim.darfDocken(sp(), o), beiZiel: (art, o) => U.oeffne('route', { schiff: +d.schiff, von: o.id }) }); },
  routeVon(d) { U.oeffne('route', { schiff: +d.schiff, von: +d.von }); }, routeGut(d) { const p = U.oben().p; U.oeffne('route', { schiff: p.schiff, von: p.von, g: d.g }); },
  routeFix(d) {
    const z = U.sim, s = U.ding('schiff', d.schiff), a = st(+d.von), b = st(+d.nach), a0 = { art: 'route', von: a.id, nach: b.id, g: d.g };
    // Passende Rückfracht gleich mitgeben: was dort zu haben ist und hier gebraucht wird
    let best = null, bw = 8; for (const g of b._gibt) if (g !== d.g && a._L[g] && a._L[g].rein) { const n = Math.min(T(s).laderaum, b.lager[g] || 0), w = a.firma === sp() ? n * G[g].preis * 0.4 : n * (z.preisVerkauf(a, g, n) - z.preisKauf(b, g, n)); if (w > bw * 10) { bw = w / 10; best = g; } }
    if (best) a0.rueck = best;
    while (U.oben() && U.oben().s === 'route') U.stapel.pop();
    U.zeige('schiff', s.id, { statt: U.oben() && U.oben().s === 'schiff', flug: true }); U.befiehl(s, a0);
  }
});

// ---------- Schiffe kaufen ----------
S.kaufen = {
  titel: () => 'Schiff kaufen', reiter: 'flotte', unter: () => `Auf dem Konto: ${F.cr(U.sim.ich().konto)}`,
  html() {
    const z = U.sim, g = (z.w.gebraucht || []).filter(a => z.st.get(a.st));
    return `${g.length ? `<h3>Gebraucht, sofort zu haben</h3>${liste(g.map(a => zeile({ k: a.id, a: 'gebraucht', d: { id: a.id }, kl: a.preis > z.ich().konto ? 'aus' : '', bild: sym(MARKE[D.SCHIFFE[a.typ].rolle], '#c9d4e3'), titel: `${D.SCHIFFE[a.typ].name} „${esc(a.name)}“`, unter: `Hülle ${F.prozent(a.huelle)}, ${anzahl(a.fahrten, 'Fahrt', 'Fahrten')} · ${stKurz(a.st)} in ${sysName(z.st.get(a.st).sys)}`, rechts: F.zahl(a.preis) + ' Cr' })))}` : ''}<h3>Neu aus der Werft</h3>${liste(D.SCHIFF_LISTE.map(t => { const Q = D.SCHIFFE[t]; return zeile({ k: t, a: 'seite', d: { s: 'schifftyp', typ: t }, kl: Q.preis > z.ich().konto ? 'aus' : '', bild: sym(MARKE[Q.rolle], 'var(--ich)'), titel: Q.name, unter: Q.zweck, rechts: `${F.zahl(Q.preis)} Cr<small>${Q.rolle === 'kampf' ? F.zahl(Q.schaden / Q.takt) + ' Schaden/s' : Q.laderaum + ' t'}</small>` }); }))}`;
  }
};
const DANACH = { fracht: [['{"art":"handel"}', 'Frei handeln'], ['', 'Warten']], bergbau: [['{"art":"abbau"}', 'Frei schürfen'], ['', 'Warten']], kampf: [['{"art":"jagd"}', 'Piraten jagen'], ['', 'Warten']] };
S.schifftyp = {
  reiter: 'flotte', titel: p => D.SCHIFFE[p.typ].name, unter: p => F.cr(D.SCHIFFE[p.typ].preis), bild: p => sym(MARKE[D.SCHIFFE[p.typ].rolle], 'var(--ich)'),
  html(p) {
    const z = U.sim, Q = D.SCHIFFE[p.typ], f = z.ich(), ort = z.meine()[0], w = z.werftFuer(sp(), p.typ, ort ? ort.sys : f.heimat), wahl = p.auftrag && !DANACH[Q.rolle].some(q => q[0] === p.auftrag) ? [[p.auftrag, U.auftragText(JSON.parse(p.auftrag))]].concat(DANACH[Q.rolle]) : DANACH[Q.rolle], auf = p.auftrag === undefined ? (p.auftrag = wahl[0][0]) : p.auftrag;
    const ruf = w && p.typ === 'zerstoerer' && w.firma !== sp() && z.bez(sp(), w.firma) < R.rufZerstoerer, fehlt = w && w.firma !== sp() ? Q.preis - f.konto : 0;
    return `<p>${Q.zweck}</p><table class="tab"><tr><td>Laderaum</td><td>${Q.laderaum} t</td></tr><tr><td>Tempo</td><td>${Q.v}</td></tr><tr><td>Hülle · Schild</td><td>${F.zahl(Q.huelle)} · ${F.zahl(Q.schild)}</td></tr><tr><td>Feuerkraft</td><td>${F.zahl(Q.schaden / Q.takt)} je Sekunde, Reichweite ${Q.reichweite}</td></tr>${Q.abbau ? `<tr><td>Schürfleistung</td><td>${F.zahl(Q.abbau * 60)} t/min</td></tr>` : ''}<tr><td>Unterhalt</td><td>${Q.unterhalt} Cr/min</td></tr></table>${w ? `<h3>Nach dem Stapellauf</h3><div class="wahl">${wahl.map(([a, n]) => `<button data-a="danach" data-auf="${esc(a)}" class="${a === auf ? 'an' : ''}">${n}</button>`).join('')}</div><div class="reihe"><button class="kn haupt" data-a="kaufeSchiff" data-typ="${p.typ}" data-st="${w.id}" ${fehlt > 0 || ruf ? 'disabled' : ''}>${ruf ? `Erst ab Ruf ${R.rufZerstoerer} bei ${fName(z.w.firmen[w.firma])}` : fehlt > 0 ? `Es fehlen ${F.cr(fehlt)}` : `Kaufen für ${F.cr(Q.preis)}`}</button></div><p class="klein leise">Werft ${lnk(esc(w.name), 'station', w.id)} in ${sysName(w.sys)}, fertig in etwa ${F.dauer(z.wartezeit(w, p.typ))}.</p>` : '<p class="warn">Zurzeit lässt dich keine Werft andocken.</p>'}`;
  }
};
Object.assign(U.tat, {
  danach(d) { U.oben().p.auftrag = d.auf; U.zeichne(); },
  kaufeSchiff(d) { const a = U.oben().p.auftrag; U.antwort(U.sim.kaufeSchiff(d.typ, st(+d.st), a ? { auftrag: JSON.parse(a) } : {})); },
  gebraucht(d) { const e = U.sim.kaufeGebraucht(+d.id); if (U.antwort(e)) U.zeige('schiff', e.schiff.id, { statt: true, flug: true }); }
});

// ---------- Eigene Stationen ----------
const versorger = q => U.sim.meine().filter(s => { const a = s.dauer || s.auftrag; return a && a.st === q.id && (a.art === 'versorgen' || a.art === 'abbau'); });
// Woran hakt es? Leerer Text heißt: läuft
U.stationsNot = function (q) {
  const z = U.sim, L = q._L; if (!L) return '';
  if (q.bau) { const f = []; for (const g in q.bau.material) if (q.bau.material[g] - (q.lager[g] || 0) > 0.5) f.push(g); return f.length && !versorger(q).length ? 'Baustelle wartet auf Material' : ''; }
  if (z.w.zeit - (q.treffer || -99) < 20) return 'Unter Beschuss';
  if (q.streik > z.w.zeit) return 'Streik'; if (q.plage > z.w.zeit) return 'Schimmel in den Kuppeln';
  if (!ST(q).raus) return '';
  for (const g in ST(q).rein) if ((q.lager[g] || 0) < L[g].kap * 0.04) return G[g].name + ' fehlt';
  for (const g in ST(q).raus) if ((q.lager[g] || 0) > L[g].kap * 0.97) return 'Lager voll, niemand holt ab';
  return '';
};
S.stationen = {
  titel: () => 'Stationen', reiter: 'stationen', unter: () => { const n = U.sim.meineStationen().length; return n ? `${n} eigene` : 'Noch keine eigene'; },
  html() {
    const z = U.sim, l = z.meineStationen(), v = z.w.stationen.filter(q => q.verkauf && q.firma !== sp()), billig = Math.min(...D.BAUBAR.map(t => z.bauKosten(t, true)));
    return `<div class="reihe" style="margin-top:4px">${knopf('Station bauen', 'seite', { s: 'bauen' }, 'haupt', 'kran')}</div>${l.length ? liste(U.ordne('st', l, q => (q.not ? 0 : 1) + q.id / 1e9).map(q => { const n = U.stationsNot(q), je = z.stationJe(q); return zeile({ k: q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: (n ? `<span class="warn">${n}</span>` : q.bau ? `Im Bau, ${F.prozent(bauStand(q))}` : `Läuft mit ${F.prozent(q.ausl)}`) + ' · ' + sysName(q.sys), rechts: q.bau && !q.bau.ausbau ? '' : je === null ? '<span class="leise">neu</span>' : `<span class="${je < 0 ? 'schlecht' : 'gut'}">${F.je(je)}</span>` }); })) : `<p class="leise">Eine Station verdient Tag und Nacht, solange jemand sie beliefert. Die günstigste kostet mit Material rund ${F.cr(Math.round(billig / 1000) * 1000)}.</p>`}${v.length ? `<h3>Aus Zwangsverkäufen</h3>${liste(v.map(q => zeile({ k: 'v' + q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: `${fName(z.w.firmen[q.firma])} braucht Geld · noch ${rest(q.verkauf.bis)}`, rechts: F.cr(q.verkauf.preis) })))}` : ''}`;
  }
};
const bauStand = q => !(q.bau.da >= 0.995) ? (q.bau.da || 0) * 0.5 : 0.5 + 0.5 * (1 - q.bau.rest / q.bau.dauer);

// ---------- Station ----------
S.station = {
  gibt: p => !!U.ding('station', p.id), wahl: p => ({ art: 'station', id: p.id }), bild: p => stBild(st(p.id)),
  titel: p => esc(st(p.id).name), unter: p => { const q = st(p.id); return `${ST(q).name}${q.stufe > 1 ? ' Stufe ' + q.stufe : ''} in ${sysName(q.sys)}${q.firma === sp() ? '' : ' · ' + fName(U.sim.w.firmen[q.firma])}`; },
  html(p) { const q = st(p.id); return q.firma === sp() ? eigeneStation(q) : fremdeStation(q); }
};
// Lager mit Füllstand und Preis am Dock
function lagerZeilen(q) {
  const z = U.sim, L = q._L, eigen = q.firma === sp(), l = Object.keys(L).sort((a, b) => (L[b].raus && !L[b].rein ? 1 : 0) - (L[a].raus && !L[a].rein ? 1 : 0) || G[a].stufe - G[b].stufe);
  return l.map(g => {
    const n = q.lager[g] || 0, v = n / L[g].kap, knapp = L[g].rein && !L[g].raus && v < 0.12, kauft = L[g].rein, gibt = L[g].raus, pk = kauft ? z.dockPreis(q, g, 0, false) : 0, pv = gibt ? z.dockPreis(q, g, 0, true) : 0, soll = q.bau && q.bau.material[g];
    return `<button class="lager" data-k="${g}" data-a="gutort" data-st="${q.id}" data-g="${g}">${gutSym(g)}<span><span class="ln"><span>${G[g].name}</span><small>${F.zahl(n)} / ${F.zahl(soll || L[g].kap)} t</small></span>${balken(n / (soll || L[g].kap), knapp ? 'var(--warn)' : gibt && !kauft ? 'var(--gut)' : SF.hex(SF.mische(G[g].farbe, 0x5d6f92, 0.35)))}</span><span class="lp">${kauft && gibt ? `${F.zahl(pk)} – ${F.zahl(pv)}<small>An- und Verkauf</small>` : `${F.zahl(kauft ? pk : pv)} Cr<small>${kauft ? (eigen ? 'braucht' : 'kauft') : (eigen ? 'liefert' : 'verkauft')}</small>`}</span></button>`;
  }).join('');
}
function ereignisse(q) {
  const w = U.sim.w, l = [];
  if (q.streik > w.zeit) l.push(`Streik, noch ${rest(q.streik)}`); if (q.seuche > w.zeit) l.push(`Fieber, noch ${rest(q.seuche)}: Medizin wird dringend gebraucht`); if (q.fest > w.zeit) l.push(`Fest, noch ${rest(q.fest)}: Konsumgüter gehen weg wie nichts`); if (q.plage > w.zeit) l.push(`Schimmel in den Kuppeln, noch ${rest(q.plage)}`);
  const a = w.auftraege.find(k => k.art === 'eil' && k.st === q.id); if (a) l.push(`Eilauftrag: ${F.zahl(Math.max(0, a.n - a.da))} t ${G[a.g].name} in ${rest(a.bis)}, dafür ${F.cr(a.bonus)} extra`);
  return l.map(t => `<small class="warn">${t}</small>`).join('');
}
function eigeneStation(q) {
  const z = U.sim, w = z.w, Q = ST(q), not = U.stationsNot(q), je = z.stationJe(q), v = versorger(q), B = q.bau, f = z.ich(), k = z.ausbauKosten(q), A = D.ABWEHR[q.abwehr + 1], preis = Math.round(z.stationWert(q) * 0.6 / 100) * 100;
  const lage = B ? (!(B.da >= 0.995) ? `${B.ausbau ? 'Ausbau' : 'Baustelle'}: Material fehlt noch` : `Wird gebaut, noch ${F.dauer(B.rest)}`) : not || (Q.raus ? `Läuft mit ${F.prozent(q.ausl)}` : 'In Betrieb');
  return `<div class="lage"><b class="${not ? 'warn' : ''}">${lage}</b><small>${je === null || (B && !B.ausbau) ? Q.zweck : `Ertrag ${F.je(je)}, Lohnkosten schon abgezogen`}</small>${ereignisse(q)}${B ? `<div class="werte"><span>Bau</span>${balken(bauStand(q), 'var(--warn)')}<span class="z">${F.prozent(bauStand(q))}</span></div>` : ''}${q.huelle < Q.huelle * 0.98 && !(B && !B.ausbau) ? `<div class="werte"><span>Hülle</span>${balken(q.huelle / Q.huelle, 'var(--schlecht)')}<span class="z">${F.prozent(q.huelle / Q.huelle)}</span></div>` : ''}</div>${befehlKnoepfe('station', q)}<h3>${B ? 'Material' : 'Lager'}</h3>${lagerZeilen(q)}${v.length ? `<h3>Fahren für ${esc(q.name)}</h3>${liste(v.map(schiffZeile))}` : ''}${!B ? `<h3>Ausbauen</h3><div class="raster">${q.stufe < 3 && Q.raus || q.typ === 'handel' && q.stufe < 3 ? `<button class="kn" data-a="ausbau" data-id="${q.id}" ${f.konto < k.geld ? 'disabled' : ''}>${sym('kran')}<span>Stufe ${q.stufe + 1}<br><small>${F.cr(k.geld)} und Material</small></span></button>` : ''}${A ? `<button class="kn" data-a="ruesten" data-id="${q.id}" ${f.konto < A.preis ? 'disabled' : ''}>${sym('schild')}<span>${A.name[0].toUpperCase() + A.name.slice(1)}<br><small>${F.cr(A.preis)}</small></span></button>` : ''}</div>` : ''}<h3>Verwaltung</h3><div class="raster">${!B ? `<button class="kn ${q.nurEigene ? 'an' : ''}" data-a="nurEigene" data-id="${q.id}">${sym(q.nurEigene ? 'haken' : 'anker')}<span>Nur eigene Schiffe</span></button>` : ''}${knopf('Umbenennen', 'taufe', { art: 'station', id: q.id }, '', 'stift')}${knopf(`${B && !B.ausbau ? 'Aufgeben' : 'Verkaufen'} <small>${F.kurz(preis)}</small>`, 'verkaufeStation', { id: q.id }, '', 'muenze')}</div>${q.nurEigene ? '<p class="klein leise">Fremde Händler holen und bringen hier nichts mehr.</p>' : ''}`;
}
function fremdeStation(q) {
  const z = U.sim, w = z.w, Q = ST(q), f = w.firmen[q.firma], darf = z.darfDocken(sp(), q), u = z.uebernahmePreis(q), reihe = w.werftreihe.filter(b => b.st === q.id), ich = z.ich(), b = z.bez(sp(), q.firma);
  let hab = ''; if (q.typ === 'habitat' && !q.bau) hab = `<div class="werte"><span>Versorgung</span>${balken(q.ausl, q.ausl < 0.5 ? 'var(--schlecht)' : q.ausl < 0.75 ? 'var(--warn)' : 'var(--gut)')}<span class="z">${F.prozent(q.ausl)}</span></div>`;
  const lage = q.bau ? `${q.bau.ausbau ? 'Wird ausgebaut' : 'Im Bau'}, ${F.prozent(bauStand(q))}` : q.typ === 'habitat' ? `${(q.einw || 0).toFixed(1).replace('.', ',')} Millionen Einwohner` : Q.raus ? `Läuft mit ${F.prozent(q.ausl)}` : reihe.length && q.typ === 'werft' ? `${anzahl(reihe.length, 'Schiff', 'Schiffe')} in Auftrag` : Q.zweck;
  const schaden = q.huelle < Q.huelle * 0.98 && !(q.bau && !q.bau.ausbau) ? `<div class="werte"><span>Hülle</span>${balken(q.huelle / Q.huelle, 'var(--schlecht)')}<span class="z">${F.prozent(q.huelle / Q.huelle)}</span></div>` : '', gew = befehlKnoepfe('station', q, true);
  return `<div class="lage"><b>${lage}</b>${lage === Q.zweck ? '' : `<small>${Q.zweck}</small>`}${ereignisse(q)}${darf || q.typ === 'nest' ? '' : '<small class="schlecht">Du darfst hier nicht andocken</small>'}${hab}${schaden}</div>${q.verkauf ? `<p class="warn">Steht zum Verkauf: ${fName(f)} braucht Geld. Noch ${rest(q.verkauf.bis)}.</p><div class="reihe"><button class="kn haupt" data-a="uebernimm" data-id="${q.id}" ${ich.konto < u.preis ? 'disabled' : ''}>${ich.konto < u.preis ? `Kostet ${F.cr(u.preis)}` : `Kaufen für ${F.cr(u.preis)}`}</button></div>` : ''}${q.typ === 'werft' && darf && !q.bau ? `<div class="reihe">${knopf('Schiff bestellen', 'seite', { s: 'kaufen' }, 'haupt', 'plus')}</div>` : ''}${befehlKnoepfe('station', q)}${q.typ !== 'nest' ? `<h3>${q.bau ? 'Material' : 'Lager'} <small>antippen zeigt passende Geschäfte</small></h3>${lagerZeilen(q)}` : ''}<h3>Besitzer</h3>${liste([firmaZeile(f)])}${q.abwehr ? `<p class="klein leise">Bewaffnet: ${D.ABWEHR[q.abwehr].name}, Reichweite ${D.ABWEHR[q.abwehr].reichweite}.</p>` : ''}${u && !q.verkauf ? `<h3>Übernehmen</h3><p class="klein leise">${fName(f)} verkauft für ${F.cr(u.preis)}, aber nur an Leute mit Ruf ab ${u.ruf}. Deiner: ${Math.round(b)}.</p>${b >= u.ruf ? `<div class="reihe"><button class="kn" data-a="uebernimm" data-id="${q.id}" ${ich.konto < u.preis ? 'disabled' : ''}>Kaufen für ${F.cr(u.preis)}</button></div>` : ''}` : ''}${gew ? `<h3>Mit Gewalt</h3>${gew}<p class="klein leise">${gewaltFolgen('station', q)}</p>` : ''}`;
}
Object.assign(U.tat, {
  gutort(d) { const q = st(+d.st), g = d.g, L = q._L[g], s = lader(); if (!s || (L.raus && q.firma === sp()) || !U.sim.darfDocken(sp(), q)) { U.oeffne('gut', { g }); return; } U.oeffne('geschaefte', L.raus && !(L.rein && (q.lager[g] || 0) < L.kap * 0.4) ? { schiff: s.id, g, von: q.id } : { schiff: s.id, g, nach: q.id }); },
  ausbau(d) { U.antwort(U.sim.baueEigeneAus(st(+d.id))); }, ruesten(d) { U.antwort(U.sim.ruesteStation(st(+d.id))); },
  nurEigene(d) { const q = st(+d.id); q.nurEigene = !q.nurEigene; U.antwort({ ok: true, text: q.nurEigene ? 'Nur noch eigene Schiffe' : 'Offen für alle' }); },
  async verkaufeStation(d) { const q = st(+d.id); if (await U.frage({ titel: `${stName(q)} abgeben?`, text: 'Käufer zahlen etwa 60 % vom Wert. Schiffe, die sie versorgen, bleiben bei dir.', knoepfe: [['Behalten', false], ['Verkaufen', true, 'rot']] })) U.antwort(U.sim.verkaufeStation(q)); },
  uebernimm(d) { U.antwort(U.sim.kaufeStation(st(+d.id))); }
});

// ---------- Bauen ----------
// Die Aussicht bewegt sich zwischen etwa −1,4 und +0,3; ab 0,15 baut sofort ein Konzern
const gefragt = a => a > -0.08 ? ['sehr gefragt', 'gut'] : a > -0.42 ? ['gefragt', 'gut'] : a > -0.85 ? ['verkauft sich', ''] : ['genug davon da', 'warn'];
// Ertrag je Minute bei voller Arbeit, mit eigenen Frachtern und Preisen von heute
const ertrag = typ => { const Q = D.STATIONEN[typ], m = U.sim.w.markt; if (!Q.raus) return 0; let n = -Q.lohn * R.eigenLohn; for (const g in Q.raus) n += Q.raus[g] * G[g].preis * m[g].index; for (const g in Q.rein) n -= Q.rein[g] * G[g].preis * klemme(m[g].index, 0.7, 1.4) * 0.92; return n; };
S.bauen = {
  titel: () => 'Station bauen', reiter: 'stationen', unter: () => `Auf dem Konto: ${F.cr(U.sim.ich().konto)}`,
  html: () => liste(U.ordne('bau', D.BAUBAR.map(id => ({ id })), q => -U.sim.aussicht(q.id)).map(({ id }) => { const Q = D.STATIONEN[id], a = gefragt(U.sim.aussicht(id)), k = U.sim.bauKosten(id, true); return zeile({ k: id, a: 'seite', d: { s: 'bautyp', typ: id }, kl: U.sim.rohbau(id, true) > U.sim.ich().konto ? 'aus' : '', bild: sym(SF.symbolVon[id], 'var(--ich)'), titel: Q.name, unter: Q.raus ? `${Object.keys(Q.raus).map(g => G[g].name).join(', ')}: <span class="${a[1]}">${a[0]}</span>` : 'Kauft und verkauft alles', rechts: `${F.kurz(k)} Cr<small>${Q.raus ? 'bis ' + F.je(ertrag(id)) : ''}</small>` }); }))
};
S.bautyp = {
  reiter: 'stationen', titel: p => D.STATIONEN[p.typ].name, bild: p => sym(SF.symbolVon[p.typ], 'var(--ich)'), unter: p => `Mit Material rund ${F.cr(Math.round(U.sim.bauKosten(p.typ, true) / 100) * 100)}`,
  html(p) {
    const z = U.sim, Q = D.STATIONEN[p.typ], f = z.ich(), preis = z.rohbau(p.typ, true), fehlt = preis - f.konto, rezept = (r, v) => Object.keys(r).map(g => `<span class="chip">${gutSym(g)}${v}${r[g]} t ${G[g].name}</span>`).join('');
    return `<p>${Q.zweck}</p>${Q.raus ? `<h3>Je Minute <small>bei voller Arbeit bis ${F.je(ertrag(p.typ))}</small></h3><div class="chips" style="margin-top:0">${rezept(Q.rein, '−')}${rezept(Q.raus, '+')}</div>` : ''}<h3>Kosten</h3><table class="tab"><tr><td>Bauplatz und Rohbau, sofort</td><td>${F.cr(preis)}</td></tr>${Object.keys(Q.material).map(g => `<tr><td>${Q.material[g]} t ${G[g].name}, wird geliefert</td><td>rund ${F.zahl(Q.material[g] * G[g].preis * 1.35)}</td></tr>`).join('')}<tr><td>Löhne je Minute</td><td>${F.zahl(Q.lohn * R.eigenLohn)}</td></tr></table><div class="reihe"><button class="kn haupt" data-a="standort" data-typ="${p.typ}" ${fehlt > 0 ? 'disabled' : ''}>${fehlt > 0 ? `Es fehlen ${F.cr(fehlt)}` : 'Standort aussuchen'}</button></div>`;
  }
};
const BAU = { plan: null, plaetze: [], i: 0 };
function bauSetze(sys, x, y) {
  const z = U.sim, w = z.w, b = w.systeme[sys].besitzer, grund = b >= 0 && z.bez(sp(), b) < R.rufBauen ? `${w.firmen[b].kurz} gibt dir hier keine Genehmigung` : z.pruefeBauplatz(sys, x, y);
  U.bild.bauplan = { typ: BAU.typ, sys, x, y, grund }; U.modusZeichne();
}
function bauVorschlag(sys) { const z = U.sim, p = SF.findeBauplatz(z.w, sys, BAU.typ, new SF.Zufall(Math.floor(performance.now())), z.geo[sys]); if (!p) { U.sag('In diesem System ist kein Platz mehr', 'nein'); return false; } bauSetze(sys, Math.round(p.x), Math.round(p.y)); U.bild.fliegeZu({ sys, x: p.x, y: p.y }, U.breit() ? 0.075 : 0.062); return true; }
// Was spricht für dieses System?
function bauVorteil(typ, sys) {
  const z = U.sim, s = z.w.systeme[sys], Q = D.STATIONEN[typ], l = [];
  if (typ === 'kraftwerk') l.push(`Sternenlicht ${F.prozent(s.sonne.licht * (s._m.energie || 1))}`);
  for (const g of Object.keys(Q.rein || {})) if (G[g].stufe === 0 && z.w.felder.some(f => f.sys === sys && f.gut === g)) l.push(`${FELD[g]} im System`);
  for (const g of Object.keys(Q.rein || {})) if (G[g].stufe > 0 && z.verk[g].some(q => q.sys === sys)) l.push(`${G[g].name} von nebenan`);
  for (const g of Object.keys(Q.raus || {})) if (z.abn[g].some(q => q.sys === sys && !(q._L[g].raus))) l.push('Abnehmer im System');
  if (typ === 'handel') { const n = z.stSys[sys].filter(q => q.typ !== 'nest').length, t = z.w.tore.filter(q => q.sys === sys).length; l.push(n ? `${anzahl(n, 'Station', 'Stationen')} als Kundschaft` : 'Noch keine Kundschaft', `${anzahl(t, 'Tor', 'Tore')}`); if (z.stSys[sys].some(q => q.typ === 'handel')) l.push('<span class="warn">Konkurrenz vor Ort</span>'); }
  if (typ === 'farm' && s._m.nahrung) l.push(s._m.name); if ((typ === 'chips' || typ === 'pharma') && s._m.tueftler) l.push(s._m.name); if (typ === 'handel' && s._m.handel) l.push(s._m.name);
  if (z.gefahr[sys] > 0.7) l.push('<span class="warn">gefährliche Gegend</span>');
  return l.length ? l.slice(0, 4).join(' · ') : 'Nichts Besonderes, aber Platz';
}
Object.assign(U.tat, {
  standort(d) {
    const z = U.sim, w = z.w, haupt = w.firmen.filter(f => f.art === 'staat' && !f.tot).map(f => f.heimat), nah = z.meine()[0] ? z.meine()[0].sys : z.ich().heimat; if (!haupt.length) haupt.push(0);
    BAU.typ = d.typ; BAU.i = 0;
    BAU.plaetze = w.systeme.filter(q => q.besitzer < 0 || z.bez(sp(), q.besitzer) >= R.rufBauen).map(q => ({ id: q.id, p: SF.neigung(w, q, d.typ, z.spruenge, haupt) - z.gefahr[q.id] * 1.6 - z.spruenge[q.id][nah] * 0.25 })).filter(q => q.p > -50).sort((a, b) => b.p - a.p).slice(0, 6).map(q => q.id);
    if (!BAU.plaetze.length) { U.sag('Nirgendwo gibt es eine Genehmigung', 'nein'); return; }
    U.modusAn({
      html() { const b = U.bild.bauplan, Q = D.STATIONEN[BAU.typ]; return b ? `<b>${Q.name} in ${sysName(b.sys)}</b><p>${b.grund ? `<span class="schlecht">${esc(b.grund)}</span>` : bauVorteil(BAU.typ, b.sys)}</p><div class="reihe"><button class="kn" data-a="modusEnde">Abbrechen</button><button class="kn" data-a="bauWeiter">Anderer Ort</button><button class="kn haupt" data-a="bauHier" ${b.grund ? 'disabled' : ''}>Bauen</button></div>` : ''; },
      tipp(l, px, py, welt) { const s = U.bild.systemBei(welt.x, welt.y); if (!s) return; if (U.bild.kam.z < 0.0135) bauVorschlag(s.id); else bauSetze(s.id, Math.round(welt.x - s.x), Math.round(welt.y - s.y)); }
    });
    if (!bauVorschlag(BAU.plaetze[0])) U.tat.bauWeiter();
  },
  bauWeiter() { for (let n = 0; n < BAU.plaetze.length; n++) { BAU.i = (BAU.i + 1) % BAU.plaetze.length; if (bauVorschlag(BAU.plaetze[BAU.i])) return; } },
  bauHier() { const b = U.bild.bauplan, e = U.sim.baueStation(BAU.typ, b.sys, b.x, b.y); if (!e.ok) { U.antwort(e); return; } U.modusAus(); U.antwort(e); U.oeffne('stationen', {}, { wurzel: true }); U.zeige('station', e.station.id, {}); }
});

// ---------- Markt ----------
const preisText = i => { const p = Math.round((i - 1) * 100); return p > 4 ? `<span class="warn">+${p} %</span>` : p < -4 ? `<span class="gut">−${-p} %</span>` : '<span class="leise">normal</span>'; };
const vorrat = m => m.ab < 0.22 ? 'knapp' : m.ab < 0.4 ? 'gefragt' : m.ab > 0.78 ? 'reichlich' : 'ausreichend';
S.markt = {
  titel: () => 'Markt', reiter: 'markt', unter: () => 'Knappes wird teuer, Volles wird billig',
  html() {
    const z = U.sim, m = z.w.markt, s = lader(), l = s ? U.geschaefte(s, {}, 12).slice(0, 4) : [];
    return `${s ? `<h3>Lohnende Geschäfte <small>für „${esc(s.name)}“</small></h3>${schiffChips(s)}${l.length ? liste(l.map(a => geschaeftZeile(a, s))) : '<p class="leise">Gerade lohnt sich in der Nähe nichts.</p>'}<div class="reihe">${knopf('Alle Geschäfte', 'seite', { s: 'geschaefte', schiff: s.id })}</div>` : ''}<h3>Güter <small>Preis gegen Normalpreis</small></h3>${liste(D.GUT_LISTE.map(g => zeile({ k: g, a: 'seite', d: { s: 'gut', g }, bild: gutSym(g), titel: G[g].name, unter: `${['Rohstoff', 'Grundstoff', 'Ware', 'Endprodukt'][G[g].stufe]}, ${vorrat(m[g])}`, rechts: `<span style="display:flex;align-items:center;gap:10px">${kleinKurve(m[g].verlauf, '#e9effb')}<span style="min-width:62px">${F.zahl(G[g].preis * m[g].index)} Cr<small>${preisText(m[g].index)}</small></span></span>` })))}`;
  }
};
S.gut = {
  reiter: 'markt', titel: p => G[p.g].name, bild: p => gutSym(p.g), unter: p => { const m = U.sim.w.markt[p.g]; return `${F.zahl(G[p.g].preis * m.index)} Cr je Tonne, ${vorrat(m)}`; },
  html(p) {
    const z = U.sim, w = z.w, m = w.markt[p.g], g = p.g, s = lader(), nah = s || z.meine()[0], sp0 = nah ? z.spruenge[nah.sys] : null, weg = q => sp0 ? (sp0[q.sys] ? ` · ${anzahl(sp0[q.sys], 'Sprung', 'Sprünge')}` : ' · im selben System') : '';
    const verk = z.verk[g].filter(q => q.typ !== 'nest' && !q._L[g].rein || q.typ === 'handel').sort((a, b) => z.dockPreis(a, g, 0, true) - z.dockPreis(b, g, 0, true)).slice(0, 5), abn = z.abn[g].filter(q => q.typ !== 'nest').sort((a, b) => z.dockPreis(b, g, 0, false) - z.dockPreis(a, g, 0, false)).slice(0, 5);
    const ant = Object.entries(m.anteil || {}).filter(q => w.firmen[q[0]] && !w.firmen[q[0]].tot).sort((a, b) => b[1] - a[1]), preis = m.verlauf.map(v => v * G[g].preis), stz = (q, kauf) => zeile({ k: (kauf ? 'k' : 'v') + q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: sysName(q.sys) + weg(q), rechts: `${F.zahl(z.dockPreis(q, g, 0, kauf))} Cr<small>${kauf ? F.zahl(q.lager[g]) + ' t da' : F.zahl(q._L[g].kap - (q.lager[g] || 0)) + ' t Platz'}</small>` });
    const macht = t => Object.keys(D.STATIONEN).filter(k => D.STATIONEN[k][t] && D.STATIONEN[k][t][g]).map(k => D.STATIONEN[k].name);
    return `<h3>Preis, letzte ${Math.max(1, preis.length)} Minuten</h3>${linie(preis, { name: 'Preisverlauf ' + G[g].name, farbe: '#7fb4ff', text: v => F.zahl(v) + ' Cr', achse: v => F.zahl(v), wann: i => i === preis.length - 1 ? 'jetzt' : `vor ${preis.length - 1 - i} min` })}<p class="klein leise">Hergestellt: ${F.zahl(m.prodR)} t/min. Verbraucht: ${F.zahl(m.verbrR)} t/min. ${G[g].stufe ? 'Kommt aus: ' + macht('raus').join(', ') + '.' : 'Kommt aus Feldern.'} ${macht('rein').length ? 'Geht in: ' + macht('rein').join(', ') + (D.STATIONEN.habitat.bedarf[g] ? ', Habitat' : '') + '.' : 'Geht in: Habitate, Werften und Flotte.'}</p>${s ? `<div class="reihe">${knopf('Geschäfte damit', 'seite', { s: 'geschaefte', schiff: s.id, g }, 'haupt', 'tausch')}</div>` : ''}<h3>Am billigsten bei</h3>${verk.length ? liste(verk.map(q => stz(q, true))) : '<p class="leise">Zurzeit verkauft das niemand.</p>'}<h3>Zahlt am meisten</h3>${abn.length ? liste(abn.map(q => stz(q, false))) : '<p class="leise">Zurzeit kauft das niemand.</p>'}${G[g].stufe && ant.length ? `<h3>Wer stellt es her?</h3><table class="tab">${ant.slice(0, 5).map(([id, v]) => `<tr><td>${punkt(w.firmen[id])}${esc(w.firmen[id].name)}</td><td>${F.prozent(v)}</td></tr>`).join('')}</table>` : ''}`;
  }
};

// ---------- Welt ----------
const TEILE = [['maechte', 'Mächte'], ['auftraege', 'Aufträge'], ['systeme', 'Systeme'], ['nachrichten', 'Nachrichten']];
let rangliste = { t: -99, l: [] };
const raenge = () => { if (U.uhr - rangliste.t > 3 || rangliste.sim !== U.sim) { const z = U.sim; rangliste = { t: U.uhr, sim: z, l: z.w.firmen.filter(f => (f.art === 'konzern' || f.art === 'spieler') && !f.tot).map(f => ({ f, w: z.firmenWert(f) })).sort((a, b) => b.w - a.w) }; } return rangliste.l; };
S.welt = {
  titel: () => 'Welt', reiter: 'welt', unter: () => { const w = U.sim.w, k = w.kriege[0]; return k ? `Krieg: ${fName(w.firmen[k.a])} gegen ${fName(w.firmen[k.b])}` : 'Zurzeit herrscht Frieden'; },
  html(p) {
    const z = U.sim, w = z.w, teil = p.teil || (p.teil = 'maechte'), kopf = `<div class="wahl fest">${TEILE.map(([t, n]) => `<button data-a="teil" data-t="${t}" class="${t === teil ? 'an' : ''}">${n}${t === 'auftraege' && w.auftraege.length ? ` ${w.auftraege.length}` : ''}</button>`).join('')}</div>`;
    if (teil === 'maechte') {
      const staaten = w.firmen.filter(f => f.art === 'staat' && !f.tot), pir = w.firmen.filter(f => f.art === 'piraten' && !f.tot), l = raenge(), platz = l.findIndex(q => q.f.id === sp()), top = l.slice(0, 8); if (platz >= 8) top.push(l[platz]);
      return `${kopf}<h3>Staaten</h3>${liste(staaten.map(f => { const n = z.systemeVon(f.id).length, k = w.kriege.filter(q => q.a === f.id || q.b === f.id).map(q => fName(w.firmen[q.a === f.id ? q.b : q.a])), b = z.bez(sp(), f.id); return zeile({ k: f.id, a: 'seite', d: { s: 'fremdfirma', id: f.id }, bild: sym('fahne', f.farbe), titel: esc(f.name), unter: `${anzahl(n, 'System', 'Systeme')}${k.length ? ` · <span class="schlecht">Krieg mit ${k.join(', ')}</span>` : ''}`, rechts: `<span class="${b <= -5 ? 'schlecht' : b >= 25 ? 'gut' : ''}">${Math.round(b)}</span><small>Ruf</small>` }); }))}<h3>Unternehmen nach Wert</h3>${liste(top.map(q => { const i = l.indexOf(q), ich = q.f.id === sp(); return zeile({ k: q.f.id, a: 'seite', d: ich ? { s: 'firma' } : { s: 'fremdfirma', id: q.f.id }, kl: ich ? 'an' : '', bild: `<span class="z" style="font-weight:650;color:${SF.hex(q.f.farbe)}">${i + 1}</span>`, titel: esc(q.f.name), unter: ich ? 'Das bist du' : `${w.stationen.filter(s => s.firma === q.f.id).length} Stationen`, rechts: F.kurz(q.w) + ' Cr' }); }))}<h3>Piraten</h3>${liste(pir.map(f => { const n = w.stationen.filter(s => s.firma === f.id && s.typ === 'nest' && s.entdeckt).length, b = z.bez(sp(), f.id); return zeile({ k: f.id, a: 'seite', d: { s: 'fremdfirma', id: f.id }, bild: sym('totenkopf', f.farbe), titel: esc(f.name), unter: n ? `${n} ${n === 1 ? 'Nest' : 'Nester'} bekannt` : 'Versteck unbekannt', rechts: `${Math.round(b)}<small>Ruf</small>` }); }))}`;
    }
    if (teil === 'auftraege') {
      const l = w.auftraege.slice().sort((a, b) => a.bis - b.bis);
      return kopf + (l.length ? liste(l.map(a => { if (a.art === 'eil') { const q = z.st.get(a.st); return zeile({ k: a.id, a: 'eilauftrag', d: { id: a.id }, bild: gutSym(a.g), titel: `${F.zahl(a.n)} t ${G[a.g].name} nach ${esc(q.name)}`, unter: `${sysName(q.sys)}${a.da > 0 ? ` · ${F.zahl(a.da)} t sind da` : ''} · noch ${rest(a.bis)}`, rechts: `<span class="gut">+${F.zahl(a.bonus)} Cr</span><small>zum Preis dazu</small>` }); } const q = z.sf.get(a.schiff); return zeile({ k: a.id, a: 'kopfgeld', d: { id: a.id }, bild: sym('totenkopf', '#ff7a6c'), titel: `Kopfgeld: „${esc(a.name)}“`, unter: `${q ? T(q).name + ', zuletzt in ' + sysName(q.sys) : ''} · noch ${rest(a.bis)}`, rechts: `<span class="gut">+${F.zahl(a.bonus)} Cr</span>` }); })) : '<p class="leise">Zurzeit braucht niemand Hilfe. Aufträge kommen, wenn irgendwo etwas fehlt oder ein Pirat zu bekannt wird.</p>');
    }
    if (teil === 'systeme') { const nah = z.meine()[0] ? z.meine()[0].sys : z.ich().heimat; return kopf + liste(w.systeme.slice().sort((a, b) => z.spruenge[nah][a.id] - z.spruenge[nah][b.id] || a.id - b.id).map(s => { const b = s.besitzer, g = z.gefahr[s.id], n = z.stSys[s.id].filter(q => q.typ !== 'nest' || q.entdeckt).length; return zeile({ k: s.id, a: 'ding', d: { art: 'system', id: s.id }, bild: sym('stern', D.SYSTEMARTEN[s.art].farbe), titel: esc(s.name), unter: `${D.SYSTEMARTEN[s.art].name} · ${b >= 0 ? fName(w.firmen[b]) : 'niemandes Gebiet'}`, rechts: `<span class="${g > 0.9 ? 'schlecht' : g > 0.45 ? 'warn' : 'leise'}">${gefahrText(g)}</span><small>${anzahl(n, 'Station', 'Stationen')}</small>` }); })); }
    const l = w.meldungen.filter(m => m.rang >= 1).slice(-70).reverse(); if (!p.nurEigene) p.nurEigene = 0;
    const l2 = p.nurEigene ? l.filter(m => m.eigen) : l;
    return `${kopf}<div class="wahl"><button data-a="nurEigeneN" class="${p.nurEigene ? 'an' : ''}">${sym('koffer')}Nur eigene Firma</button></div>${l2.length ? liste(l2.map(m => zeile({ k: m.id, a: 'meldung', d: { id: m.id }, bild: U.meldungSym(m), titel: `<span style="font-weight:${m.eigen || m.rang > 1 ? 600 : 450};white-space:normal">${esc(m.text)}</span>`, unter: F.vor(m.t) + (m.sys !== undefined && m.sys >= 0 ? ' · ' + sysName(m.sys) : '') }))) : '<p class="leise">Noch nichts.</p>'}`;
  }
};
const gefahrText = g => g > 1.3 ? 'sehr gefährlich' : g > 0.9 ? 'gefährlich' : g > 0.45 ? 'unruhig' : 'ruhig';
Object.assign(U.tat, {
  nurEigeneN() { const p = U.oben().p; p.nurEigene = p.nurEigene ? 0 : 1; U.zeichne(); },
  eilauftrag(d) { const a = U.sim.w.auftraege.find(q => q.id === +d.id), s = lader(); if (!a) return; if (s) U.oeffne('geschaefte', { schiff: s.id, g: a.g, nach: a.st }); else U.zeige('station', a.st, { flug: true }); },
  kopfgeld(d) { const a = U.sim.w.auftraege.find(q => q.id === +d.id); if (a) U.zeige('schiff', a.schiff, { flug: true }); }
});

// ---------- Andere Firmen ----------
S.fremdfirma = {
  reiter: 'welt', gibt: p => { const f = U.sim.w.firmen[p.id]; return f && !f.tot; }, bild: p => { const f = U.sim.w.firmen[p.id]; return sym(f.art === 'staat' ? 'fahne' : f.art === 'piraten' ? 'totenkopf' : 'koffer', f.farbe); },
  titel: p => esc(U.sim.w.firmen[p.id].name), unter: p => { const f = U.sim.w.firmen[p.id]; return { staat: 'Staat', konzern: 'Unternehmen', piraten: 'Piraten', frei: 'Freie Händler' }[f.art] || ''; },
  html(p) {
    const z = U.sim, w = z.w, f = w.firmen[p.id], b = z.bez(sp(), f.id), sch = w.schiffe.filter(s => s.firma === f.id && !s.tot), sts = w.stationen.filter(s => s.firma === f.id && (s.typ !== 'nest' || s.entdeckt)), str = f.art === 'piraten' ? 0 : z.strafe(f.id), sg = z.schutzgeld(), ich = z.ich(), kr = w.kriege.find(k => k.a === f.id || k.b === f.id), n = f.verlauf.length;
    const zahl = r => sch.filter(s => rolle(s) === r).length;
    return `<div class="lage"><b>${rufText(f, b)}</b>${rufBalken(b)}<small>Ruf ${Math.round(b)} von 100</small></div>${kr ? `<p class="schlecht">Im Krieg mit ${fName(w.firmen[kr.a === f.id ? kr.b : kr.a])} seit ${F.dauer(w.zeit - kr.seit)}.</p>` : ''}${str ? `<div class="reihe"><button class="kn haupt" data-a="strafe" data-id="${f.id}" ${ich.konto < str ? 'disabled' : ''}>Strafe zahlen: ${F.cr(str)}</button></div><p class="klein leise">Danach steht dein Ruf hier wieder bei null.</p>` : ''}${f.art === 'piraten' && !z.geschuetzt(f.id) && b < 20 ? `<div class="reihe"><button class="kn" data-a="schutzgeld" data-id="${f.id}" ${ich.konto < sg ? 'disabled' : ''}>Schutzgeld zahlen: ${F.cr(sg)}</button></div><p class="klein leise">Bringt dreißig Minuten Ruhe vor ${esc(f.name)}.</p>` : ''}${f.art !== 'frei' ? `<div class="kacheln"><div class="kachel"><small>${f.art === 'staat' ? 'Staatskasse' : 'Kasse'}</small><b>${F.kurz(f.konto)} Cr</b></div><div class="kachel"><small>Gesamtwert</small><b>${F.kurz(z.firmenWert(f))} Cr</b></div></div>` : ''}${n > 3 ? `<h3>Wert im Verlauf</h3>${linie(f.verlauf, { name: 'Wert von ' + f.name, farbe: '#7fb4ff', h: 96, text: v => F.cr(v), achse: v => F.kurz(v), wann: i => i === n - 1 ? 'zuletzt' : F.dauer((n - 1 - i) / (n - 1) * (w.zeit - (f.seit || 0))) + ' her' })}` : ''}<table class="tab"><tr><td>Frachter</td><td>${zahl('fracht')}</td></tr><tr><td>Schürfer</td><td>${zahl('bergbau')}</td></tr><tr><td>Kampfschiffe</td><td>${zahl('kampf')}</td></tr></table>${f.art !== 'piraten' ? `<div class="reihe">${knopf('Handelswege zeigen', 'wege', { id: f.id }, '', 'route')}</div>` : ''}${sts.length ? `<h3>Stationen</h3>${liste(sts.slice(0, 30).map(q => zeile({ k: q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: sysName(q.sys), rechts: q.bau ? 'im Bau' : q.verkauf ? '<span class="warn">zu verkaufen</span>' : ST(q).raus ? F.prozent(q.ausl) : '' })))}` : ''}`;
  }
};
Object.assign(U.tat, {
  strafe(d) { U.antwort(U.sim.zahleStrafe(+d.id)); }, schutzgeld(d) { U.antwort(U.sim.zahleSchutzgeld(+d.id)); },
  wege(d) { const b = U.bild; b.ebenen.routen = true; b.ebenen.gefahr = false; b.route = +d.id; document.getElementById('k-ebenen').classList.add('an'); b.zeigeGalaxie(); if (!U.breit() && U.groesse === 'voll') U.setzeGroesse('halb'); U.sag(`Handelswege: ${U.sim.w.firmen[+d.id].name}`); }
});

// ---------- Eigene Firma ----------
// Einzelne Minuten springen mit jeder Lieferung. Ab einer Viertelstunde fasst eine Säule deshalb drei zusammen, immer dieselben drei.
function gruppen(min, vorher) {
  const je = min.length < 15 ? 1 : 3, l = [];
  min.forEach((q, i) => { const k = Math.floor((vorher + i) / je); let g = l[l.length - 1]; if (!g || g.k !== k) l.push(g = { k, v: 0, n: 0 }); g.v = (g.v * g.n + q[0] - q[1]) / (g.n + 1); g.n++; g.bis = i + 1; });
  return l;
}
// Nur was laufend anfällt – dieselben Posten, aus denen SF.laufend den Schnitt bildet
const POSTEN = { verkauf: 'Verkäufe', einkauf: 'Einkäufe', lohn: 'Löhne', unterhalt: 'Unterhalt der Schiffe', steuern: 'Steuern aus Habitaten', auftraege: 'Aufträge', kopfgeld: 'Kopfgelder', reparatur: 'Reparaturen', zinsen: 'Zinsen' };
S.firma = {
  reiter: 'firma', bild: () => sym('koffer', 'var(--ich)'), titel: () => esc(U.sim.ich().name), unter: () => { const f = U.sim.ich(); return `Gegründet ${F.vor(f.seit)}`; },
  html() {
    const z = U.sim, w = z.w, f = z.ich(), l = raenge(), platz = l.findIndex(q => q.f.id === f.id) + 1, min = f.minuten.slice(-60), n = min.length, gr = gruppen(min, Math.round((w.zeit - f.seit) / 60) - n), rahmen = z.kreditRahmen(), posten = Object.keys(POSTEN).filter(k => Math.abs((f.schnitt || {})[k] || 0) >= 1).sort((a, b) => Math.abs(f.schnitt[b]) - Math.abs(f.schnitt[a])), offen = D.MEILENSTEINE.filter(m => !f.meilensteine[m.id]), da = D.MEILENSTEINE.length - offen.length, wert = z.firmenWert(f), stufen = [5000, 10000, 25000, 50000, 100000, 250000].filter(q => q <= rahmen).slice(-2);
    return `<div class="kacheln"><div class="kachel"><small>Firmenwert</small><b>${F.kurz(wert)} Cr</b><span>Platz ${platz} von ${l.length}</span></div><div class="kachel"><small>Konto</small><b class="${f.konto < 0 ? 'schlecht' : ''}">${F.kurz(f.konto)} Cr</b><span>${n ? F.je(SF.laufend(f)) + ' im Schnitt' : ''}</span></div></div><h3>Gewinn je Minute <small>${n > 2 ? `letzte ${n} Minuten` : ''}</small></h3>${saeulen(gr.map(q => q.v), { name: 'Gewinn je Minute', wann: i => i === gr.length - 1 ? 'zuletzt' : `vor ${n - gr[i].bis} min` })}${posten.length ? `<table class="tab">${posten.map(k => `<tr><td>${POSTEN[k]}</td><td>${F.plus(f.schnitt[k])}</td></tr>`).join('')}<tr class="summe"><td>Im Schnitt je Minute</td><td>${F.plus(SF.laufend(f))}</td></tr></table>` : ''}${f.verlauf.length > 3 ? `<h3>Firmenwert im Verlauf</h3>${linie(f.verlauf, { name: 'Firmenwert', farbe: 'var(--ich)', h: 104, text: v => F.cr(v), achse: v => F.kurz(v), wann: i => i === f.verlauf.length - 1 ? 'zuletzt' : F.dauer((f.verlauf.length - 1 - i) / (f.verlauf.length - 1) * (w.zeit - f.seit)) + ' her' })}` : ''}<h3>Kredit <small>${f.kredit ? `${F.cr(f.kredit)} offen, ${F.zahl(f.kredit * 0.0025)} Cr Zinsen je Minute` : 'schuldenfrei'}</small></h3><div class="raster">${stufen.map(q => knopf(`${F.kurz(q)} Cr leihen`, 'kredit', { n: q }, '', 'muenze')).join('')}${f.kredit ? `<button class="kn" data-a="tilge" ${f.konto < 1 ? 'disabled' : ''}>${sym('haken')}<span>${f.konto >= f.kredit ? 'Alles tilgen' : 'Tilgen, so weit es geht'}</span></button>` : ''}</div><h3>Meilensteine <small>${da} von ${D.MEILENSTEINE.length}</small></h3>${offen.slice(0, 3).map(stein).join('')}<div class="reihe">${knopf('Alle Meilensteine', 'seite', { s: 'steine' })}${knopf('Spiel', 'seite', { s: 'spiel' }, '', 'einstellung')}</div>`;
  }
};
const stein = m => { const t = U.sim.ich().meilensteine[m.id]; return `<div class="stern ${t ? 'da' : ''}" data-k="${m.id}">${sym(t ? 'stern' : 'sternleer')}<span><b>${m.name}</b><small>${m.text}</small></span><span class="z">${t ? F.dauer(t - U.sim.ich().seit) : m.bonus ? '+' + F.zahl(m.bonus) + ' Cr' : ''}</span></div>`; };
S.steine = { reiter: 'firma', titel: () => 'Meilensteine', unter: () => `${Object.keys(U.sim.ich().meilensteine).length} von ${D.MEILENSTEINE.length} geschafft`, html: () => D.MEILENSTEINE.map(stein).join('') };
Object.assign(U.tat, { kredit(d) { U.antwort(U.sim.nimmKredit(+d.n)); }, tilge() { U.antwort(U.sim.tilge(U.sim.ich().kredit)); } });

// ---------- System und was darin herumfliegt ----------
S.system = {
  gibt: p => !!U.ding('system', p.id), wahl: p => ({ art: 'system', id: p.id }), bild: p => sym('stern', D.SYSTEMARTEN[U.ding('system', p.id).art].farbe), titel: p => esc(U.ding('system', p.id).name), unter: p => D.SYSTEMARTEN[U.ding('system', p.id).art].name,
  html(p) {
    const z = U.sim, w = z.w, s = w.systeme[p.id], A = D.SYSTEMARTEN[s.art], M = D.MERKMALE[s.merkmal], g = z.gefahr[s.id], b = s.besitzer, sts = z.stSys[s.id].filter(q => q.typ !== 'nest' || q.entdeckt || q.firma === sp()), krieg = w.kriege.find(k => k.zielSys === s.id), stoer = Object.values(s.stoerung);
    return `<div class="lage"><b>${A.text}</b><small>${b >= 0 ? 'Gehört ' + fName(w.firmen[b]) : 'Gehört niemandem'} · <span class="${g > 0.9 ? 'schlecht' : g > 0.45 ? 'warn' : 'gut'}">${gefahrText(g)}</span></small>${krieg ? '<small class="schlecht">Hier wird gekämpft</small>' : ''}${s.sturm > w.zeit ? `<small class="warn">Sonnensturm: Highway gesperrt, noch ${rest(s.sturm)}</small>` : stoer.length ? `<small class="warn">Ein Stück Highway ist ausgefallen, noch ${rest(Math.max(...stoer))}</small>` : ''}</div>${M ? `<p><b>${M.name}.</b> <span class="leise">${M.text}</span></p>` : ''}<div class="reihe">${knopf('Heranzoomen', 'flug', { art: 'system', id: s.id }, 'haupt', 'folgen')}</div><h3>Tore führen nach</h3><div class="wahl">${w.tore.filter(t => t.sys === s.id).map(t => `<button data-a="ding" data-art="system" data-id="${t.zu}">${sym('tor')}${sysName(t.zu)}</button>`).join('')}</div>${sts.length ? `<h3>Stationen <small>${sts.length}</small></h3>${liste(sts.map(q => zeile({ k: q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: q.firma === sp() ? 'Gehört dir' : fName(w.firmen[q.firma]), rechts: q.bau ? 'im Bau' : q.verkauf ? '<span class="warn">zu verkaufen</span>' : '' })))}` : ''}<h3>Rohstoffe</h3>${liste(w.felder.filter(f => f.sys === s.id).map(f => zeile({ k: 'f' + f.id, a: 'ding', d: { art: 'feld', id: f.id }, bild: gutSym(f.gut), titel: FELD[f.gut], unter: esc(f.name || ''), rechts: `${F.zahl(f.menge)} t` })))}<h3>Deine Schiffe</h3>${befehlKnoepfe('system', s)}${befehlKnoepfe('system', s, true)}`;
  }
};
S.stern = {
  gibt: p => !!U.ding('system', p.id), wahl: p => ({ art: 'stern', id: p.id }), titel: p => p.id !== undefined && U.ding('system', p.id).sonne.art === 'loch' ? 'Schwarzes Loch' : 'Stern ' + esc(U.ding('system', p.id).name), unter: p => SF.STERNE[U.ding('system', p.id).sonne.art].name, bild: () => sym('stern', '#ffd46b'),
  html(p) { const s = U.ding('system', p.id), l = s.sonne.licht * (s._m.energie || 1), n = U.sim.stSys[s.id].filter(q => q.typ === 'kraftwerk').length; return `<div class="lage"><b>${s.sonne.art === 'loch' ? 'Licht kommt hier nur herein.' : `Sonnenkraftwerke liefern hier ${F.prozent(l)}.`}</b><small>${n ? `${n} ${n === 1 ? 'Kraftwerk nutzt' : 'Kraftwerke nutzen'} das schon` : 'Bisher nutzt es niemand'}</small></div><div class="reihe">${knopf('Zum System ' + esc(s.name), 'ding', { art: 'system', id: s.id, flug: 0 })}</div>`; }
};
const PLANET = { terra: ['Erdähnlich', 'Wasser, Luft, Wetter. Hier stehen die Leute Schlange für eine Wohnung im Habitat darüber.'], ozean: ['Wasserwelt', 'Kein Land, nur Wellen. Wer hier landet, schwimmt.'], wueste: ['Wüstenplanet', 'Der Sand kommt in jede Dichtung. Auch in den Kaffee.'], fels: ['Felsplanet', 'Krater neben Krater. Wer hier wohnt, wohnt darunter.'], lava: ['Glutwelt', 'Die Oberfläche ist seit gestern neu.'], eis: ['Eisplanet', 'Minus zweihundert Grad, dafür kein Schneematsch.'], gas: ['Gasriese', 'Kein Boden, nur immer dichtere Wolken.'] };
S.planet = {
  gibt: p => !!U.ding('planet', p.id), wahl: p => ({ art: 'planet', id: p.id }), titel: p => esc(U.ding('planet', p.id).name), unter: p => PLANET[U.ding('planet', p.id).art][0], bild: () => sym('galaxie', '#9aa9c7'),
  html(p) { const o = U.ding('planet', p.id), sy = +p.id.split(':')[0], h = U.sim.stSys[sy].filter(q => q.typ !== 'nest' && Math.hypot(q.x - o.x, q.y - o.y) < o.r + 900); return `<div class="lage"><b>${PLANET[o.art][1]}</b></div>${h.length ? `<h3>In der Umlaufbahn</h3>${liste(h.map(q => zeile({ k: q.id, a: 'ding', d: { art: 'station', id: q.id }, bild: stBild(q), titel: stName(q), unter: fName(U.sim.w.firmen[q.firma]) })))}` : ''}<div class="reihe">${knopf('Zum System ' + sysName(sy), 'ding', { art: 'system', id: sy, flug: 0 })}</div>`; }
};
S.feld = {
  gibt: p => !!U.ding('feld', p.id), wahl: p => ({ art: 'feld', id: p.id }), bild: p => gutSym(U.ding('feld', p.id).gut), titel: p => FELD[U.ding('feld', p.id).gut], unter: p => { const f = U.ding('feld', p.id); return `${f.name ? esc(f.name) + ' in ' : ''}${sysName(f.sys)}`; },
  html(p) { const z = U.sim, f = U.ding('feld', p.id), n = z.w.schiffe.filter(s => s.abbau === f.id && !s.tot).length, m = z.w.markt[f.gut]; return `<div class="lage"><b>${F.zahl(f.menge)} t ${G[f.gut].name}</b><small>${f.fund ? 'Ein Neufund, der irgendwann leer ist' : 'Füllt sich langsam nach'}${n ? ` · ${n} Schürfer bei der Arbeit` : ''}</small>${`<div class="werte"><span>Vorrat</span>${balken(f.menge / f.max, SF.hex(G[f.gut].farbe))}<span class="z">${F.prozent(f.menge / f.max)}</span></div>`}</div>${befehlKnoepfe('feld', f)}<p class="leise klein">Abnehmer zahlen zurzeit im Schnitt ${F.zahl(G[f.gut].preis * m.index)} Cr je Tonne.</p><div class="reihe">${knopf(G[f.gut].name + ' am Markt', 'seite', { s: 'gut', g: f.gut }, '', 'markt')}</div>`; }
};
S.tor = {
  gibt: p => !!U.ding('tor', p.id), wahl: p => ({ art: 'tor', id: p.id }), bild: () => sym('tor', '#8ae6ff'), titel: p => 'Tor nach ' + sysName(U.ding('tor', p.id).zu), unter: p => 'Hyperraumtor in ' + sysName(U.ding('tor', p.id).sys),
  html(p) { const z = U.sim, t = U.ding('tor', p.id), s = z.w.systeme[t.zu]; return `<div class="lage"><b>Der Sprung nach ${esc(s.name)} dauert keine zwei Sekunden.</b><small>${D.SYSTEMARTEN[s.art].name} · ${s.besitzer >= 0 ? fName(z.w.firmen[s.besitzer]) : 'niemandes Gebiet'} · ${gefahrText(z.gefahr[s.id])}</small></div><div class="reihe">${knopf('Hindurch', 'ding', { art: 'system', id: t.zu }, 'haupt', 'weiter')}</div>`; }
};
S.bahn = {
  gibt: p => !!U.ding('bahn', p.id), wahl: p => ({ art: 'bahn', id: p.id }), bild: () => sym('route', '#6fe0ff'), titel: () => 'Highway', unter: p => sysName(+p.id.split(':')[0]),
  html(p) { const z = U.sim, [sy, i] = p.id.split(':').map(Number), s = z.w.systeme[sy], aus = s.stoerung[i], n = z.imSys[sy].filter(q => q.bahn).length; return `<div class="lage"><b class="${aus ? 'warn' : ''}">${aus ? `Gesperrt, noch ${rest(aus)}` : `Tempo ${R.vBahn} für alle, vom Kurier bis zum Zerstörer`}</b><small>${aus ? 'Wer hier durch will, fliegt durch den freien Raum' : `${n} ${n === 1 ? 'Schiff ist' : 'Schiffe sind'} gerade in ${esc(s.name)} darauf unterwegs`}. Auf dem Highway kann niemand angreifen, an den Auffahrten schon.</small></div><div class="reihe">${knopf('Zum System ' + esc(s.name), 'ding', { art: 'system', id: sy, flug: 0 })}</div>`; }
};
S.behaelter = {
  gibt: p => !!U.ding('behaelter', p.id), wahl: p => ({ art: 'behaelter', id: p.id }), bild: p => gutSym(U.ding('behaelter', p.id).gut), titel: () => 'Treibgut', unter: p => sysName(U.ding('behaelter', p.id).sys),
  html(p) { const b = U.ding('behaelter', p.id), m = U.sim.w.markt[b.gut]; return `<div class="lage"><b>${F.zahl(b.menge)} t ${G[b.gut].name}</b><small>Etwa ${F.cr(b.menge * G[b.gut].preis * m.index)} wert, gehört dem, der zuerst kommt. Noch ${rest(b.bis)}.</small></div>${befehlKnoepfe('behaelter', b)}`; }
};
})(globalThis.SF = globalThis.SF || {});
