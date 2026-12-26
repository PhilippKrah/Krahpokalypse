// Sternfracht – Oberfläche, Teil 1: der Rahmen. Blatt, Bereiche, Meldungen, Zielwahl, Kontextmenü, Tippen auf der Karte.
//
// Die Inhalte stehen in seiten.js: Eine Seite ist { titel, html, … }, html() liefert Text. morph() gleicht das Dokument
// daran an, ohne es neu aufzubauen – sonst gingen beim Auffrischen (viermal je Sekunde) Tipps und Rollposition verloren.
// Jeder Knopf trägt data-a="name" und ruft U.tat[name](dataset) auf; es gibt nur einen einzigen Klick-Empfänger.
(function (SF) {
'use strict';
const D = SF.daten, G = D.GUETER, klemme = SF.klemme;
const $ = id => document.getElementById(id);
const U = SF.ui = { sim: null, bild: null, stapel: [], groesse: 'zu', aktiv: 0, modus: null, seiten: {}, tat: {}, tempo: 1, tempoVor: 1, ungelesen: 0, uhr: 0 };

// ---------- Einstellungen (nur dieses Gerät) ----------
U.optionen = { ton: true, bremse: true, sparsam: false };
try { Object.assign(U.optionen, JSON.parse(localStorage.getItem('sternfracht.optionen') || '{}')); } catch (e) { /* dann eben die Vorgaben */ }
U.merke = function () { try { localStorage.setItem('sternfracht.optionen', JSON.stringify(U.optionen)); } catch (e) { /* nur Komfort */ } };

// ---------- Schreibweisen ----------
const NF = new Intl.NumberFormat('de-DE');
const F = U.f = {
  esc: t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  zahl: n => NF.format(Math.round(n) || 0),
  geld: n => Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2).replace('.', ',') + ' Mio' : NF.format(Math.round(n) || 0),
  cr: n => F.geld(n) + ' Cr',
  kurz: n => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace('.', ',') + ' Mio' : a >= 1e4 ? (n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace('.', ',').replace(',0', '') + 'k' : NF.format(Math.round(n) || 0); },
  plus: n => (n > 0.5 ? '+' : n < -0.5 ? '−' : '') + F.geld(Math.abs(n)),
  je: n => (n > 0.5 ? '+' : n < -0.5 ? '−' : '') + F.kurz(Math.abs(n)) + '/min',
  dauer: t => { t = Math.max(0, Math.round(t)); return t < 60 ? t + ' s' : t < 3600 ? Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') + ' min' : Math.floor(t / 3600) + ' h ' + Math.round(t % 3600 / 60) + ' min'; },
  vor: t => { const m = Math.floor((U.sim.w.zeit - t) / 60); return m < 1 ? 'gerade eben' : m < 60 ? 'vor ' + m + ' min' : 'vor ' + Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); },
  prozent: n => Math.round(n * 100) + ' %'
};
U.sym = (name, farbe) => SF.svg(name, farbe === undefined ? '' : typeof farbe === 'number' ? SF.hex(farbe) : farbe);
U.breit = () => matchMedia('(min-width: 900px), (orientation: landscape) and (max-height: 560px)').matches;

// ---------- Dokument an neuen Text angleichen ----------
function attribute(a, b) {
  for (const x of b.attributes) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  for (let i = a.attributes.length - 1; i >= 0; i--) { const n = a.attributes[i].name; if (!b.hasAttribute(n)) a.removeAttribute(n); }
}
function morph(a, b) {
  let v = a.firstChild;
  for (let q = b.firstChild; q;) {
    const naechst = q.nextSibling, k = q.nodeType === 1 ? q.getAttribute('data-k') : null;
    if (k !== null) { let t = v; while (t && !(t.nodeType === 1 && t.getAttribute('data-k') === k)) t = t.nextSibling; if (t && t !== v) { a.insertBefore(t, v); v = t; } }
    if (!v) a.appendChild(q);
    else if (v.nodeType !== q.nodeType || v.nodeName !== q.nodeName || (v.nodeType === 1 && v.getAttribute('data-k') !== k)) a.insertBefore(q, v);
    else {
      if (v.nodeType === 3) { if (v.data !== q.data) v.data = q.data; } else if (v.nodeType === 1) { attribute(v, q); if (!v.hasAttribute('data-fest')) morph(v, q); }
      v = v.nextSibling;
    }
    q = naechst;
  }
  while (v) { const n = v.nextSibling; a.removeChild(v); v = n; }
}
U.setze = function (el, html) {
  if (el._html === html) return false;
  el._html = html;
  const t = document.createElement('template'); t.innerHTML = html;
  morph(el, t.content);
  return true;
};

// ---------- Blatt und Seiten ----------
const oben = () => U.stapel[U.stapel.length - 1];
U.oben = oben;
U.setzeGroesse = function (g) {
  if (U.breit() && g === 'halb') g = 'voll';
  U.groesse = g; document.body.dataset.blatt = U.modus ? 'zu' : g;
  if (g === 'zu') { U.stapel = []; if (U.bild) U.bild.auswahl = null; }
  U.raender(); U.bereiche();
};
// Welche Ränder der Karte sind verdeckt? Danach richtet die Kamera ihre Mitte aus.
U.raender = function () {
  const b = U.bild; if (!b) return;
  if (document.body.classList.contains('titel')) {
    const m = document.querySelector('#titelbild .marke'), u = document.querySelector('#titelbild .unten'), a = m && m.getBoundingClientRect(), c = u && u.getBoundingClientRect();
    b.rand = !c ? { o: 90, u: 300, l: 0, r: 0 } : U.breit() ? { o: 10, u: 10, l: c.right + 10, r: 10 } : { o: a.bottom, u: Math.max(0, innerHeight - c.top), l: 0, r: 0 }; return;
  }
  const offen = U.groesse !== 'zu' && !U.modus;
  b.rand = U.breit() ? { o: 56, u: 0, l: 0, r: offen ? $('blatt').offsetWidth + 24 : 0 } : { o: 54, u: 58 + (offen ? innerHeight * 0.46 : U.modus ? $('modus').offsetHeight + 8 : 0), l: 0, r: 0 };
};
// o.wurzel: Verlauf leeren · o.statt: oberste Seite ersetzen
U.oeffne = function (s, p, o) {
  o = o || {}; p = p || {};
  const alt = oben(), inhalt = $('inhalt');
  if (alt) alt.roll = inhalt.scrollTop;
  if (o.wurzel) U.stapel = []; else if (o.statt) U.stapel.pop();
  U.stapel.push({ s, p }); if (U.stapel.length > 14) U.stapel.shift();
  if (U.groesse === 'zu') U.setzeGroesse('halb'); else document.body.dataset.blatt = U.modus ? 'zu' : U.groesse;
  U.waehleAus(); U.ordnung = {};
  U.zeichne(); inhalt.scrollTop = 0; U.bereiche();
};
U.zurueck = function () {
  U.stapel.pop();
  if (!U.stapel.length) { U.setzeGroesse('zu'); return; }
  U.waehleAus(); U.ordnung = {}; U.zeichne(); $('inhalt').scrollTop = oben().roll || 0; U.bereiche();
};
U.waehleAus = function () { const e = oben(), S = e && U.seiten[e.s]; if (U.bild) U.bild.auswahl = S && S.wahl ? S.wahl(e.p) : null; if (S && S.offen) S.offen(e.p); };
U.zeichne = function () {
  const e = oben(); if (!e || U.groesse === 'zu') return;
  const S = U.seiten[e.s];
  if (S.gibt && !S.gibt(e.p)) { U.zurueck(); return; }
  const u = S.unter ? S.unter(e.p) : '', b = S.bild ? S.bild(e.p) : '';
  U.setze($('blatttitel'), `${b ? `<span class="bild">${b}</span>` : ''}<span><b>${S.titel(e.p)}</b>${u ? `<small>${u}</small>` : ''}</span>`);
  $('b-zurueck').hidden = U.stapel.length < 2;
  U.setze($('inhalt'), S.html(e.p));
};
// Reihenfolge einer Liste beim Öffnen festhalten: nichts ist ärgerlicher als eine Zeile, die unter dem Finger wegrutscht
U.ordne = function (name, liste, rang) {
  const o = U.ordnung[name] = U.ordnung[name] || new Map(liste.slice().sort((a, b) => rang(a) - rang(b)).map((q, i) => [q.id, i]));
  for (const q of liste) if (!o.has(q.id)) o.set(q.id, o.size);
  return liste.slice().sort((a, b) => o.get(a.id) - o.get(b.id));
};
U.ordnung = {};

const BEREICHE = [['flotte', 'schiff', 'Flotte'], ['stationen', 'station', 'Stationen'], ['markt', 'markt', 'Markt'], ['welt', 'galaxie', 'Welt'], ['firma', 'koffer', 'Firma']];
U.bereiche = function () {
  const e = oben(), an = e && U.groesse !== 'zu' ? U.stapel.map(q => U.seiten[q.s].reiter).find(Boolean) : null, sim = U.sim;
  const warten = sim && sim.ich() ? sim.meine().filter(s => !s.auftrag).length : 0, not = sim && sim.ich() ? sim.meineStationen().filter(s => s.not).length : 0;
  [...$('nav').children].forEach((k, i) => { const [s, sy, t] = BEREICHE[i], n = s === 'flotte' ? warten : s === 'stationen' ? not : 0; U.setze(k, `${U.sym(sy)}<span>${t}</span>${n ? `<i>${n}</i>` : ''}`); k.classList.toggle('an', s === an); if (s === an) k.setAttribute('aria-current', 'true'); else k.removeAttribute('aria-current'); });
  U.setze($('glocke'), `${U.sym('glocke')}${U.ungelesen ? `<i>${U.ungelesen > 99 ? '99' : U.ungelesen}</i>` : ''}`);
};
U.kopf = function () {
  const f = U.sim.ich(); if (!f) return;
  const b = SF.laufend(f);
  U.setze($('konto'), `<b>${F.cr(f.konto)}</b><small>${f.minuten.length < 1 ? 'auf dem Konto' : F.je(b)}</small>`);
  $('konto').classList.toggle('minus', f.konto < 0);
};
// Laufender Verdienst je Minute, ohne Einmaliges: Eine Versicherungszahlung soll nach einem Verlust nicht wie ein gutes Geschäft aussehen
const EINMALIG = ['bau', 'schiffe', 'stationen', 'boni', 'strafen', 'versicherung'];
SF.laufend = f => { let n = 0; for (const k in f.schnitt || {}) if (!EINMALIG.includes(k)) n += f.schnitt[k]; return n; };

// ---------- Tempo ----------
U.setzeTempo = function (t, still) {
  if (t > 0) U.tempoVor = t;
  U.tempo = t;
  for (const k of $('tempo').children) { const an = +k.dataset.t === t; k.classList.toggle('an', an); k.setAttribute('aria-pressed', an); }
  if (!still && SF.ton) SF.ton('tick');
};

// ---------- Rückmeldungen ----------
let hinweisUhr = 0;
U.sag = function (text, art) { const h = $('hinweis'); h.textContent = text; h.className = 'da ' + (art || ''); clearTimeout(hinweisUhr); hinweisUhr = setTimeout(() => { h.className = art || ''; }, art === 'nein' ? 3200 : 2200); };
U.antwort = function (e) { if (e.text) U.sag(e.text, e.ok ? '' : 'nein'); SF.ton(e.ok ? 'ok' : 'nein'); U.zeichne(); U.kopf(); U.bereiche(); return e.ok; };

// ---------- Meldungen aus der Welt ----------
const ZEICHEN = { firma: ['koffer'], meilenstein: ['stern', '#ffd46b'], angriff: ['fadenkreuz', '#ff7a6c'], verlust: ['ausruf', '#ff7a6c'], kopfgeld: ['muenze', '#62d9a2'], kampf: ['fadenkreuz', '#ffbd59'], auftrag: ['handschlag', '#8ae6ff'], bau: ['kran', '#8ae6ff'], verkauf: ['muenze', '#ffd46b'],
  schiff: ['schiff', 'var(--ich)'], piraten: ['totenkopf', '#ff7a6c'], bank: ['muenze', '#ffbd59'], ereignis: ['ausruf', '#ffbd59'], krieg: ['fahne', '#ff7a6c'], staat: ['fahne', '#9aa9c7'], pleite: ['ab', '#ffbd59'], fund: ['brocken', '#62d9a2'] };
U.meldungSym = m => { const z = ZEICHEN[m.art] || ['glocke']; return U.sym(z[0], z[1] || '#9aa9c7'); };
let leise = null;
U.meldung = function (m) {
  if (!U.sim.w.spieler || document.body.classList.contains('titel')) return;
  const wichtig = m.rang >= 2 || (m.eigen && m.rang >= 1);
  if (wichtig && !(oben() && oben().s === 'welt' && oben().p.teil === 'nachrichten' && U.groesse !== 'zu')) U.ungelesen++;
  if (m.art === 'angriff' && m.rang >= 2) {
    U.bild.alarm(m.sys, m.x, m.y);
    if (U.optionen.bremse && U.tempo > 1) { U.setzeTempo(1, true); }
  }
  SF.ton({ meilenstein: 'stein', angriff: m.rang >= 2 ? 'alarm' : '', verlust: 'verlust', kopfgeld: 'kasse', krieg: m.rang >= 2 ? 'krieg' : '', auftrag: m.eigen ? 'kasse' : 'glocke', bau: m.eigen ? 'fertig' : '', schiff: m.eigen ? 'fertig' : '', piraten: m.rang >= 2 ? 'krieg' : '' }[m.art] || '');
  const feld = $('meldungen');
  if (!wichtig && m.rang < 1) return;
  if (!wichtig && leise) { leise.remove(); leise = null; }
  const k = document.createElement('button');
  k.className = 'meldung' + (wichtig ? '' : ' leiser'); k.dataset.a = 'meldung'; k.dataset.id = m.id;
  k.innerHTML = (wichtig ? U.meldungSym(m) : '') + `<span>${F.esc(m.text)}</span>`;
  if (wichtig) feld.prepend(k); else { feld.append(k); leise = k; }
  const laute = feld.querySelectorAll('.meldung:not(.leiser)'); if (laute.length > (U.breit() ? 4 : leise ? 1 : 2)) laute[laute.length - 1].remove();
  k.uhr = wichtig ? 7.5 : 5;
};
U.alterMeldungen = function (dt) { for (const k of [...$('meldungen').children]) { k.uhr -= dt; if (k.uhr < 0.3) k.classList.add('geht'); if (k.uhr <= 0) { if (k === leise) leise = null; k.remove(); } } };

// ---------- Dinge auf der Karte ----------
U.ding = function (art, id) {
  const s = U.sim, w = s.w;
  switch (art) {
    case 'schiff': { const q = s.sf.get(+id); return q && !q.tot ? q : null; }
    case 'station': return s.st.get(+id) || null;
    case 'feld': return s.felder.get(+id) || null;
    case 'tor': return s.tore.get(+id) || null;
    case 'behaelter': return w.behaelter.find(b => b.id === +id) || null;
    case 'system': case 'stern': return w.systeme[+id] || null;
    case 'planet': { const [a, b] = String(id).split(':'); return w.systeme[a].planeten[b] || null; }
    case 'bahn': { const [a, b] = String(id).split(':'); return U.sim.geo[a].kanten[b] || null; }
  }
  return null;
};
const kennung = (art, id) => ({ art, id: art === 'planet' || art === 'bahn' ? String(id) : +id });
// Seite zu einem Ding öffnen; flug: Karte fährt hin
U.zeige = function (art, id, o) {
  o = o || {}; const k = kennung(art, id);
  if (!U.ding(art, id)) { U.sag('Das gibt es nicht mehr', 'nein'); return; }
  const e = oben();
  U.oeffne(art, { id: k.id }, { statt: o.statt || (e && e.s === art && String(e.p.id) === String(k.id)) });
  if (o.flug) U.flug(art, k.id);
};
U.flug = function (art, id) {
  const b = U.bild, k = kennung(art, id), z = b.kam.z;
  if (art === 'system') { b.zeigeSystem(k.id); return; }
  const soll = art === 'schiff' ? klemme(z, 0.1, 0.5) : art === 'station' || art === 'behaelter' ? klemme(z, 0.1, 0.42) : art === 'stern' || art === 'planet' || art === 'feld' ? klemme(z, 0.07, 0.3) : klemme(z, 0.08, 0.35);
  b.fliegeZuObjekt(k, soll, art === 'schiff');
};

// Tippen: Erstes Ding unter dem Finger; noch einmal an dieselbe Stelle blättert zum nächsten darunter
let tipp = { x: -99, y: -99, t: 0, n: 0 };
U.beiTipp = function (l, px, py, welt) {
  U.menueZu();
  if (U.modus) { if (U.modus.tipp) U.modus.tipp(l, px, py, welt); return; }
  const b = U.bild, galaxie = b.kam.z < 0.0135, dinge = l.filter(t => t.art !== 'system');
  if (galaxie) {
    const t = l[0]; if (!t) { U.setzeGroesse('zu'); return; }
    if (b.auswahl && b.auswahl.art === 'system' && b.auswahl.id === t.id) { b.zeigeSystem(t.id); return; }
    U.zeige('system', t.id, { statt: U.istDing() }); SF.ton('tick'); return;
  }
  if (!dinge.length) {
    if (U.groesse !== 'zu' && U.istDing() && !U.breit()) { U.setzeGroesse('zu'); return; }
    if (l.length) U.zeige('system', l[0].id, { statt: U.istDing() });
    return;
  }
  const jetzt = performance.now(), nochmal = Math.hypot(px - tipp.x, py - tipp.y) < 24 && jetzt - tipp.t < 6000 && dinge.length > 1;
  tipp = { x: px, y: py, t: jetzt, n: nochmal ? (tipp.n + 1) % dinge.length : 0 };
  const t = dinge[tipp.n] || dinge[0];
  U.zeige(t.art, t.id, { statt: U.istDing() }); SF.ton('tick');
};
U.istDing = () => { const e = oben(); return !!(e && ['schiff', 'station', 'feld', 'tor', 'behaelter', 'system', 'stern', 'planet', 'bahn'].includes(e.s)); };

// ---------- Kontextmenü: Rechtsklick oder langes Drücken ----------
U.menue = function (titel, l, x, y) {
  const m = $('menue');
  U.menueListe = l;
  m.innerHTML = `<small>${titel}</small>` + l.map((q, i) => `<button role="menuitem" data-a="menue" data-i="${i}">${U.sym(q.sym)}<span>${q.name}</span></button>`).join('');
  m.hidden = false;
  const b = m.offsetWidth, h = m.offsetHeight; m.style.left = klemme(x - 20, 8, innerWidth - b - 8) + 'px'; m.style.top = klemme(y + h + 20 > innerHeight ? y - h - 12 : y + 8, 8, innerHeight - h - 8) + 'px';
};
U.menueZu = function () { $('menue').hidden = true; };
U.beiRechts = function (l, px, py, welt) {
  if (U.modus) return;
  const s = U.ding('schiff', U.aktiv), sim = U.sim;
  if (!s || s.firma !== sim.w.spieler) { U.beiTipp(l, px, py, welt); return; }
  const t = l.find(q => q.art !== 'system' && q.art !== 'bahn' && !(q.art === 'schiff' && q.id === s.id)), o = t && U.ding(t.art, t.id);
  const liste = o ? U.befehle(t.art, o).filter(b => b.passt(s)).map(b => ({ name: b.name, sym: b.sym, tat: () => U.befiehl(s, b.auftrag(s)) })) : [];
  if (!liste.length || (o && o.x !== undefined && t.art !== 'station')) {
    const sy = U.bild.systemBei(welt.x, welt.y); if (sy && !liste.some(q => q.name === 'Hinfliegen')) liste.push({ name: 'Hierher fliegen', sym: 'folgen', tat: () => U.befiehl(s, { art: 'flieg', sys: sy.id, x: Math.round(welt.x - sy.x), y: Math.round(welt.y - sy.y) }) });
  }
  if (liste.length) { SF.ton('tick'); U.menue(`„${F.esc(s.name)}“${o ? ' · ' + F.esc(U.dingName(t.art, o)) : ''}`, liste, px, py); }
};

// ---------- Zielwahl: Blatt weg, Leiste unten, Karte antippen ----------
U.modusAn = function (m) { U.modus = m; U.modusZeichne(); document.body.dataset.blatt = 'zu'; U.raender(); };
U.modusZeichne = function () {
  const m = U.modus, e = $('modus'); if (!m) { e.hidden = true; return; }
  const t = m.html ? m.html() : `<b>${m.titel}</b>${m.text ? `<p>${m.text}</p>` : ''}<div class="reihe"><button class="kn" data-a="modusEnde">Abbrechen</button></div>`;
  e.hidden = false; U.setze(e, t);
};
U.modusAus = function () {
  const m = U.modus; if (!m) return;
  U.modus = null; $('modus').hidden = true; $('modus')._html = null;
  U.bild.zielFilter = null; U.bild.zielOrt = null; U.bild.bauplan = null;
  document.body.dataset.blatt = U.groesse; U.raender(); U.waehleAus(); U.zeichne();
};
// o: { titel, text, filter(art, ding), ort: true (auch freier Raum), beiZiel(art, ding, ort, px, py) }
U.zielwahl = function (o) {
  U.bild.zielFilter = o.filter || null;
  U.modusAn({ titel: o.titel, text: o.text, tipp(l, px, py, welt) {
    const b = U.bild;
    if (b.kam.z < 0.0135 && !o.fern) { if (l[0]) b.zeigeSystem(l[0].id); return; }
    for (const t of l) { const d = U.ding(t.art, t.id); if (d && o.filter && o.filter(t.art, d)) { U.modusAus(); o.beiZiel(t.art, d, null, px, py); return; } }
    const s = b.systemBei(welt.x, welt.y);
    if (o.ort && s) { U.modusAus(); o.beiZiel('ort', null, { sys: s.id, x: Math.round(welt.x - s.x), y: Math.round(welt.y - s.y) }); return; }
    U.sag('Das geht hier nicht', 'nein');
  } });
};

// ---------- Rückfrage ----------
// knoepfe: [[Text, Wert, Art]] · eingabe: Vorgabetext · liefert Wert oder (bei Eingabe) den Text
U.frage = function (o) {
  return new Promise(ok => {
    const e = $('frage'); e.hidden = false;
    e.innerHTML = `<div role="dialog" aria-modal="true"><h2>${o.titel}</h2>${o.text ? `<p>${o.text}</p>` : ''}${o.eingabe !== undefined ? `<input type="text" maxlength="${o.laenge || 28}" value="${F.esc(o.eingabe)}">` : ''}<div class="reihe">${o.knoepfe.map(([t, , a], i) => `<button class="kn ${a || ''}" data-i="${i}">${t}</button>`).join('')}</div></div>`;
    const feld = e.querySelector('input');
    const ende = w => { e.hidden = true; e.innerHTML = ''; e.onclick = null; document.removeEventListener('keydown', taste, true); ok(w); };
    const taste = ev => { ev.stopPropagation(); if (ev.key === 'Escape') ende(null); else if (ev.key === 'Enter' && feld) { ev.preventDefault(); ende(feld.value.trim() || null); } };
    document.addEventListener('keydown', taste, true);
    e.onclick = ev => { ev.stopPropagation(); if (ev.target === e) { ende(null); return; } const k = ev.target.closest('[data-i]'); if (!k) return; const w = o.knoepfe[+k.dataset.i][1]; ende(feld && w ? feld.value.trim() || null : w); };
    if (feld) { feld.focus(); feld.select(); } else { const k = e.querySelector('.haupt') || e.querySelector('.kn'); k.focus({ preventScroll: true }); }
  });
};

// ---------- Allgemeine Handlungen ----------
Object.assign(U.tat, {
  reiter(d) {
    U.menueZu(); if (U.modus) U.modusAus();
    const e = oben(); if (e && e.s === d.s && U.groesse !== 'zu' && U.stapel.length === 1) { if (!U.breit()) U.setzeGroesse('zu'); return; }
    SF.ton('tick'); U.oeffne(d.s, d.s === 'welt' ? { teil: 'maechte' } : {}, { wurzel: true });
  },
  nachrichten() { if (U.modus) U.modusAus(); U.ungelesen = 0; U.oeffne('welt', { teil: 'nachrichten' }, { wurzel: true }); },
  tempo(d) { const t = +d.t; U.setzeTempo(t === 0 && U.tempo === 0 ? U.tempoVor : t); },
  zurueck() { U.zurueck(); }, zu() { U.setzeGroesse('zu'); }, modusEnde() { U.modusAus(); },
  galaxie() { const b = U.bild; b.folgt = null; if (b.kam.z > 0.0135) { U.vorGalaxie = { x: b.kam.x, y: b.kam.y, z: b.kam.z }; b.zeigeGalaxie(); } else if (U.vorGalaxie) b.fliegeZu(U.vorGalaxie, U.vorGalaxie.z); else { const s = U.sim.ich(); b.zeigeSystem(s.heimat); } },
  ebenen() { const e = U.bild.ebenen; U.bild.route = null; if (!e.routen && !e.gefahr) { e.routen = true; U.sag('Handelswege: wer regelmäßig was wohin bringt'); } else if (e.routen) { e.routen = false; e.gefahr = true; U.sag('Gefahr: grün ist ruhig, rot heißt Überfälle'); } else { e.gefahr = false; U.sag('Nur die Karte'); } $('k-ebenen').classList.toggle('an', e.routen || e.gefahr); },
  ding(d) { U.zeige(d.art, d.id, { flug: d.flug !== '0' }); },
  flug(d) { U.flug(d.art, d.id); if (!U.breit()) U.setzeGroesse(U.groesse === 'voll' ? 'halb' : U.groesse); },
  seite(d) { const p = Object.assign({}, d); delete p.a; delete p.s; delete p.statt; for (const k in p) if (/^-?\d+$/.test(p[k])) p[k] = +p[k]; U.oeffne(d.s, p, { statt: d.statt }); },
  teil(d) { const e = oben(); e.p.teil = d.t; U.ordnung = {}; if (d.t === 'nachrichten') U.ungelesen = 0; U.zeichne(); $('inhalt').scrollTop = 0; U.bereiche(); },
  menue(d) { const q = U.menueListe[+d.i]; U.menueZu(); q.tat(); },
  meldung(d, el) {
    const m = U.sim.w.meldungen.find(q => q.id === +d.id); if (el && el.classList.contains('meldung')) el.remove();
    if (!m) return;
    if (U.modus) U.modusAus();
    if (m.stein) { U.oeffne('firma', {}, { wurzel: true }); U.oeffne('steine'); return; }
    for (const art of ['schiff', 'station', 'feld']) if (m.ref && U.ding(art, m.ref)) { U.zeige(art, m.ref, { flug: true }); return; }
    if (m.sys !== undefined && m.sys >= 0) { if (m.x !== undefined) { U.bild.fliegeZu({ sys: m.sys, x: m.x, y: m.y }, 0.12); if (!U.breit()) U.setzeGroesse('zu'); } else U.zeige('system', m.sys, { flug: true }); }
  }
});

// ---------- Eingabe ----------
U.verdrahte = function () {
  document.addEventListener('click', ev => {
    const k = ev.target.closest('[data-a]');
    // Klicks auf die Karte regelt die Karte selbst – sonst schlösse das Loslassen nach langem Drücken das Menü gleich wieder
    if (!$('menue').hidden && !(k && k.dataset.a === 'menue') && ev.target.tagName !== 'CANVAS') U.menueZu();
    if (!k || k.disabled) return;
    const f = U.tat[k.dataset.a]; if (f) f(k.dataset, k, ev);
  });
  document.addEventListener('keydown', ev => {
    if (ev.target.matches && ev.target.matches('input') || ev.ctrlKey || ev.metaKey || ev.altKey || document.body.classList.contains('titel')) return;
    const t = ev.key.toLowerCase();
    if (t === ' ') { ev.preventDefault(); U.tat.tempo({ t: 0 }); }
    else if (t === '1' || t === '2' || t === '3') U.setzeTempo([1, 3, 10][+t - 1]);
    else if (t === 'escape') { if (!$('menue').hidden) U.menueZu(); else if (U.modus) U.modusAus(); else if (U.stapel.length > 1) U.zurueck(); else U.setzeGroesse('zu'); }
    else if (t === 'g') U.tat.galaxie(); else if (t === 'r') U.tat.ebenen();
    else { const b = { f: 'flotte', s: 'stationen', m: 'markt', w: 'welt', k: 'firma' }[t]; if (b) U.tat.reiter({ s: b }); }
  });
  // Blatt am Kopf ziehen
  const k = $('blattkopf'), bl = $('blatt'); let z = null;
  k.addEventListener('pointerdown', e => { if (U.breit() || e.target.closest('button')) return; z = { y: e.clientY, h: bl.offsetHeight, t: performance.now(), n: 0 }; k.setPointerCapture(e.pointerId); });
  k.addEventListener('pointermove', e => { if (!z) return; const d = z.y - e.clientY; if (Math.abs(d) > 4) { z.n = 1; bl.classList.add('zieht'); bl.style.height = klemme(z.h + d, 0, innerHeight) + 'px'; } });
  const los = e => {
    if (!z) return; const d = z.y - e.clientY, schnell = Math.abs(d) / (performance.now() - z.t) > 0.45, war = U.groesse, gezogen = z.n; z = null; bl.classList.remove('zieht');
    void bl.offsetHeight; bl.style.height = '';
    if (!gezogen) { U.setzeGroesse(war === 'halb' ? 'voll' : 'halb'); return; }
    const h = innerHeight; if (war === 'halb') U.setzeGroesse(d > h * 0.13 || (schnell && d > 20) ? 'voll' : d < -h * 0.13 || (schnell && d < -20) ? 'zu' : 'halb'); else U.setzeGroesse(d < -h * 0.55 ? 'zu' : d < -h * 0.12 || (schnell && d < -20) ? 'halb' : 'voll');
  };
  k.addEventListener('pointerup', los); k.addEventListener('pointercancel', los);
  // Kurven: Wert unter dem Finger
  const zeig = e => { const q = e.target.closest && e.target.closest('.kurve'); for (const o of document.querySelectorAll('.kurve.an')) if (o !== q) o.classList.remove('an'); if (!q || !q.dataset.werte) return; const r = q.getBoundingClientRect(), W = JSON.parse(q.dataset.werte), l = +q.dataset.l || 0, x = klemme((e.clientX - r.left - l) / (r.width - l), 0, 1), i = Math.round(x * (W.length - 1)), px = l + (W.length > 1 ? i / (W.length - 1) : 0.5) * (r.width - l); q.classList.add('an'); const t = q.querySelector('.zeig'), f = q.querySelector('.faden'); t.innerHTML = ''; const b = document.createElement('b'), s = document.createElement('small'); b.textContent = W[i][0]; s.textContent = W[i][1]; t.append(b, s); t.style.left = klemme(px, 52, r.width - 52) + 'px'; if (f) { f.setAttribute('x1', px); f.setAttribute('x2', px); } };
  $('inhalt').addEventListener('pointermove', zeig); $('inhalt').addEventListener('pointerdown', zeig); $('inhalt').addEventListener('pointerleave', () => { for (const o of document.querySelectorAll('.kurve.an')) o.classList.remove('an'); });
  addEventListener('resize', () => { if (!U.bild) return; U.bild.groesse(); if (U.breit() && U.groesse === 'halb') U.groesse = 'voll'; U.setzeGroesse(U.groesse); });
  $('kopf').querySelector('[data-t="0"]').innerHTML = U.sym('pause'); $('b-zurueck').innerHTML = U.sym('zurueck'); $('b-zu').innerHTML = U.sym('schliessen'); $('k-ebenen').innerHTML = U.sym('ebenen'); $('k-galaxie').innerHTML = U.sym('galaxie');
};
// Spiel an die Oberfläche hängen
U.verbinde = function (sim) {
  U.sim = sim; U.ungelesen = 0; U.stapel = []; U.aktiv = 0; U.ordnung = {}; U.modus = null; U.vorGalaxie = null; $('modus').hidden = true; $('meldungen').innerHTML = ''; leise = null;
  const f = sim.ich();
  if (f) { const s = document.documentElement.style; s.setProperty('--ich', SF.hex(f.farbe)); }
  sim.beiMeldung = m => U.meldung(m);
  sim.fxBau = st => { if (sim.effekteAn) sim.fx.push({ art: 'bau', sys: st.sys, x: st.x, y: st.y }); };
  U.bild.beiTipp = U.beiTipp; U.bild.beiRechts = U.beiRechts; U.bild.beiZug = () => U.menueZu();
};
// Läuft mit jedem Bild; teure Dinge nur ab und zu
U.schritt = function (dt) {
  U.alterMeldungen(dt);
  const alt = U.uhr; U.uhr += dt;
  const alle = t => Math.floor(U.uhr / t) !== Math.floor(alt / t);
  if (alle(0.25)) { U.kopf(); if (U.modus) U.modusZeichne(); else U.zeichne(); }
  if (alle(1)) { for (const st of U.sim.meineStationen()) st.not = U.stationsNot(st) ? 1 : 0; U.bereiche(); }
};
})(globalThis.SF = globalThis.SF || {});
