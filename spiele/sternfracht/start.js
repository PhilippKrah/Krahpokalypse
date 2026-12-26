// Sternfracht – Start: Titelbild mit lebender Vorschau, Gründen, Laden, die Hauptschleife und das Sichern nebenher.
(function (SF) {
'use strict';
const D = SF.daten, U = SF.ui, F = U.f, P = SF.speicher, S = U.seiten, esc = F.esc, sym = U.sym, klemme = SF.klemme;
const $ = id => document.getElementById(id), SCHRITT = D.REGELN.schritt, VORLAUF = 8 * 60 / SCHRITT;       // die Welt lebt schon acht Minuten, wenn man dazukommt
let sim = null, partie = null, vor = null, vorRest = 0, sammel = 0, letzt = 0, amTitel = true, kaputt = false;

// ---------- Titelbild ----------
const wahl = { neu: false, name: '', farbe: 0, haerte: 'normal', laedt: '' };
const zufall = l => l[Math.floor(Math.random() * l.length)];
function neueVorschau() {
  const w = SF.baueGalaxie(Math.random().toString(36).slice(2, 9), { haerte: wahl.haerte });
  vor = new SF.Sim(w, { effekte: true }); vorRest = VORLAUF; sammel = 0;
  U.bild.setze(vor); U.raender(); U.bild.zeigeGalaxie(0);
}
const wann = ms => { const m = (Date.now() - ms) / 60000, d = new Date(ms), t = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${Math.floor(m)} min` : t < 1 ? `heute um ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : t < 2 ? 'gestern' : t < 7 ? `vor ${t} Tagen` : `am ${d.getDate()}.${d.getMonth() + 1}.`; };
const spielzeit = t => t < 60 ? 'gerade gegründet' : t < 3600 ? `${Math.floor(t / 60)} min alt` : `${Math.floor(t / 3600)} h ${Math.floor(t % 3600 / 60)} min alt`;
function standKarte(e) {
  const k = e.lage === 'konto' || e.lage === 'neuerKonto' ? e.konto : null, m = k ? { name: k.titel, farbe: k.farbe, wert: k.wert, zeit: k.spielzeit } : e.hier;
  const wo = e.lage === 'streit' ? '<span class="warn">zwei verschiedene Stände</span>' : k ? `vom ${P.geraetName(k.geraet)}` : '';
  return `<div class="stand" data-k="${e.id}" style="--f:${SF.hex(m.farbe)}"><button data-a="weiter" data-id="${e.id}"><i class="fleck"></i><span class="zt"><b>${esc(m.name)}</b><small>${F.kurz(m.wert)} Cr wert, ${spielzeit(m.zeit)}</small><small>${wann(e.am)}${wo ? ', ' + wo : ''}</small></span></button><button class="rund leer" data-a="loeschePartie" data-id="${e.id}" aria-label="${esc(m.name)} löschen">${sym('schliessen')}</button></div>`;
}
function zeichneTitel() {
  if (!amTitel) return;
  const l = P.alle(), form = wahl.neu || !l.length, H = D.HAERTE[wahl.haerte], K = P.konto;
  const konto = K.lage === 'an' ? 'Gesichert wird hier und im Familien-Konto.' : K.lage === 'weg' ? 'Das Familien-Konto ist gerade nicht erreichbar. Gesichert wird auf diesem Gerät.' : 'Gesichert wird auf diesem Gerät. Wer im Familien-Planer angemeldet ist, kann überall weiterspielen.';
  U.setze($('titelbild'), `<div class="marke"><h1>STERNFRACHT</h1><p>Ein Frachter, zwölf Sonnen, und alle anderen wollen auch verdienen.</p></div><div class="unten">${wahl.laedt ? `<div class="feld"><b>${wahl.laedt}</b></div>` : form ? `<div class="feld" data-k="form">
<div><label for="firmenname">Deine Firma</label><div class="eingabe"><input type="text" id="firmenname" maxlength="26" autocomplete="off" spellcheck="false" enterkeyhint="go" value="${esc(wahl.name)}"><button class="rund" data-a="wuerfelName" aria-label="Anderer Vorschlag">${sym('kreis')}</button></div></div>
<div class="farben" role="group" aria-label="Firmenfarbe">${D.FARBEN.spieler.map((f, i) => `<button data-a="farbe" data-i="${i}" class="${i === wahl.farbe ? 'an' : ''}" style="--f:${SF.hex(f)}" aria-label="Farbe ${i + 1}" aria-pressed="${i === wahl.farbe}"></button>`).join('')}</div>
<div><div class="drei" role="group" aria-label="Schwierigkeit">${Object.keys(D.HAERTE).map(h => `<button data-a="haerte" data-h="${h}" class="${h === wahl.haerte ? 'an' : ''}" aria-pressed="${h === wahl.haerte}">${D.HAERTE[h].name}</button>`).join('')}</div><p class="klein leise" style="margin:7px 2px 0;min-height:36px">${H.text}</p></div>
<div class="reihe" style="margin:0">${l.length ? '<button class="kn" data-a="formZu">Zurück</button>' : `<button class="kn" data-a="wuerfelGalaxie">Andere Galaxie</button>`}<button class="kn haupt" data-a="gruende">Gründen</button></div></div>` : `${l.map(standKarte).join('')}<button class="kn breit" data-k="neu" data-a="formAuf">Neue Firma gründen</button>`}
<div class="fuss" data-k="fuss"><a href="../../apps/">${sym('zurueck')}Alle Apps</a><button data-a="datei">Stand aus Datei</button><button data-a="tonAn">${sym(U.optionen.ton ? 'ton' : 'tonaus')}${U.optionen.ton ? 'Ton an' : 'Ton aus'}</button></div><p class="klein leise" data-k="konto" style="text-align:center;margin:0">${konto}</p></div>`);
}
const titelNeu = () => { zeichneTitel(); U.raender(); U.bild.zeigeGalaxie(0.6); };
Object.assign(U.tat, {
  formAuf() { if (P.liste().length >= P.MAX) { U.sag(`Mehr als ${P.MAX} Firmen passen nicht. Lösche erst eine.`, 'nein'); return; } wahl.neu = true; titelNeu(); }, formZu() { wahl.neu = false; titelNeu(); },
  wuerfelName() { let n; do n = zufall(D.NAMEN.spieler); while (n === wahl.name); wahl.name = n; $('firmenname').value = n; SF.ton('tick'); },
  wuerfelGalaxie() { SF.ton('tick'); neueVorschau(); },
  farbe(d) { wahl.farbe = +d.i; document.documentElement.style.setProperty('--ich', SF.hex(D.FARBEN.spieler[wahl.farbe])); SF.ton('tick'); zeichneTitel(); },
  haerte(d) { wahl.haerte = d.h; SF.ton('tick'); zeichneTitel(); },
  tonAn() { U.optionen.ton = !U.optionen.ton; U.merke(); if (U.optionen.ton) { SF.tonAn(); setTimeout(() => SF.ton('ok'), 60); } else SF.tonAus(); if (amTitel) zeichneTitel(); else U.zeichne(); },
  async gruende() {
    if (wahl.laedt || !vor) return;
    const name = ($('firmenname').value || '').trim() || wahl.name; wahl.name = name; if (document.activeElement) document.activeElement.blur();
    while (vorRest > 0) { wahl.laedt = `Die Galaxie erwacht … ${Math.round((1 - vorRest / VORLAUF) * 100)} %`; zeichneTitel(); laufVor(40); await naechstesBild(); }
    wahl.laedt = '';
    const w = vor.w; w.haerte = wahl.haerte; vor.haerte = D.HAERTE[wahl.haerte];
    vor.gruendeSpieler({ name, farbe: D.FARBEN.spieler[wahl.farbe] });
    const m = P.neu(name, D.FARBEN.spieler[wahl.farbe], wahl.haerte);
    beginne(vor, m, true); sichere(false);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});       // Bitte an den Browser, den Stand nicht von selbst wegzuräumen
  },
  async weiter(d) {
    if (wahl.laedt) return;
    const e = P.alle().find(q => q.id === d.id); if (!e) return;
    let konto = e.lage === 'konto' || e.lage === 'neuerKonto';
    if (e.lage === 'streit') {
      const a = await U.frage({ titel: 'Welcher Stand soll gelten?', text: `Auf zwei Geräten wurde weitergespielt. Hier: ${F.kurz(e.hier.wert)} Cr wert, ${spielzeit(e.hier.zeit)}, ${wann(e.hier.am)}. Im Familien-Konto vom ${P.geraetName(e.konto.geraet)}: ${F.kurz(e.konto.wert)} Cr wert, ${spielzeit(e.konto.spielzeit)}, ${wann(Date.parse(e.konto.aktualisiert))}. Der andere wird beim nächsten Sichern überschrieben.`, knoepfe: [['Dieser hier', 'hier'], ['Aus dem Konto', 'konto']] });
      if (!a) return; konto = a === 'konto'; if (!konto) P.dieserGilt(e.hier, e.konto);
    }
    wahl.laedt = 'Einen Moment …'; zeichneTitel(); await naechstesBild();
    try {
      let m, text; if (konto) ({ m, text } = await P.hole(e.konto)); else { m = P.liste().find(q => q.id === e.id); text = await P.lese(e.id); }
      const s = new SF.Sim(P.welt(text)); wahl.laedt = ''; beginne(s, m, false);
    } catch (f) { console.error(f); wahl.laedt = ''; zeichneTitel(); U.sag(f.message || 'Dieser Stand lässt sich nicht öffnen', 'nein'); }
  },
  async loeschePartie(d) {
    const e = P.alle().find(q => q.id === d.id); if (!e) return;
    const n = e.hier ? e.hier.name : e.konto.titel;
    if (!await U.frage({ titel: `${esc(n)} löschen?`, text: e.konto ? 'Der Stand verschwindet von diesem Gerät und aus dem Familien-Konto.' : 'Der Stand verschwindet von diesem Gerät.', knoepfe: [['Behalten', false], ['Löschen', true, 'rot']] })) return;
    try { if (e.konto) await P.loescheKonto(e.id); P.loesche(e.id); } catch (f) { U.sag('Das Familien-Konto antwortet nicht, nichts gelöscht', 'nein'); }
    zeichneTitel();
  },
  datei() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => { if (!i.files[0]) return; try { if (P.liste().length >= P.MAX) throw new Error(`Mehr als ${P.MAX} Firmen passen nicht. Lösche erst eine.`); const m = await P.importiere(i.files[0]); wahl.neu = false; zeichneTitel(); U.sag(`${m.name} ist geladen`); } catch (e) { U.sag(e.message, 'nein'); } };
    i.click();
  }
});
const naechstesBild = () => new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 0)));
// Vorschau in kleinen Häppchen altern lassen, damit das Titelbild nicht ruckelt
function laufVor(ms) { const t = performance.now(); vor.effekteAn = false; while (vorRest > 0 && performance.now() - t < ms) { vor.schritt(); vorRest--; } vor.effekteAn = true; vor.fx.length = 0; }

// ---------- Partie ----------
function beginne(s, m, neu) {
  sim = s; partie = m; amTitel = false; vor = null; kaputt = false; sammel = 0; letzteSicherung = letzteWolke = performance.now();
  sim.effekteAn = true; sim.fx.length = 0;
  document.body.classList.remove('titel'); $('titelbild').innerHTML = ''; $('titelbild')._html = null;
  if (U.bild.sim !== sim) U.bild.setze(sim);
  U.verbinde(sim); U.setzeGroesse('zu'); U.setzeTempo(1, true); U.kopf();
  const w = sim.w, k = w.blick, erstes = sim.meine()[0];
  if (neu) {
    U.meldung(w.meldungen[w.meldungen.length - 1]);
    U.oeffne('schiff', { id: erstes.id }, { wurzel: true }); U.bild.fliegeZuObjekt({ art: 'schiff', id: erstes.id }, 0.11, true);
  } else {
    U.ungelesen = 0;
    if (k) U.bild.fliegeZu({ x: k.x, y: k.y }, k.z / 1e5, 0); else U.bild.zeigeSystem(sim.ich().heimat, 0);
  }
  U.bereiche();
}

// ---------- Sichern ----------
let letzteSicherung = 0, letzteWolke = 0, gesichert = 0, fremd = false, fragt = false;
async function sichere(sofort) {
  if (!sim || !partie || kaputt || fremd) return;
  letzteSicherung = performance.now();
  const k = U.bild.kam; sim.w.blick = { x: Math.round(k.x), y: Math.round(k.y), z: Math.round(k.z * 1e5) };       // z in Hunderttausendsteln: Der Stand rundet auf wenige Nachkommastellen
  let e; try { e = await P.sichere(sim, partie, sofort); } catch (f) { console.error(f); e = 'voll'; }
  if (e === 'fremd') { fremd = true; U.setzeTempo(0, true); U.frage({ titel: 'Hier geht es nicht weiter', text: 'Diese Firma läuft in einem anderen Fenster. Dort wird gesichert, hier nicht mehr.', knoepfe: [['Zum Titelbild', true, 'haupt']] }).then(() => location.reload()); return; }
  if (e === 'voll') { U.sag('Der Stand passt nicht in den Speicher dieses Browsers. Sichere ihn unter Firma, Spiel als Datei.', 'nein'); return; }
  gesichert = Date.now();
  if (sofort || performance.now() - letzteWolke > 120000) { letzteWolke = performance.now(); await P.hinauf(partie); if (P.konto.lage === 'streit' && !document.hidden) nachsehen(); }
}
// War inzwischen ein anderes Gerät dran? Dann fragen, welcher Stand gelten soll. Beide Wege führen ohne Umweg weiter.
async function nachsehen() {
  if (!sim || !partie || kaputt || fremd || fragt || P.konto.lage === 'aus') return;
  const m = partie, c = await P.neueres(m).catch(() => null); if (!c || fragt || partie !== m) return;
  fragt = true; const tempo = U.tempo, dort = P.geraetName(c.geraet), f = sim.ich(); U.setzeTempo(0, true);
  const a = await U.frage({ titel: `Auf dem ${dort} ging es weiter`, text: `Dort: ${F.kurz(c.wert)} Cr wert, ${spielzeit(c.spielzeit)}. Hier: ${F.kurz(sim.firmenWert(f))} Cr wert, ${spielzeit(sim.w.zeit - f.seit)}. Der andere Stand wird überschrieben.`, knoepfe: [['Diesen hier', 'hier'], [`Den vom ${dort}`, 'konto', 'haupt']] });
  fragt = false;
  if (a === 'konto') { try { const { m: n, text } = await P.hole(c); beginne(new SF.Sim(P.welt(text)), n, false); } catch (e) { U.sag(e.message, 'nein'); } }
  else { if (a === 'hier') P.dieserGilt(m, c); U.setzeTempo(tempo, true); }
}
addEventListener('storage', e => { if (e.key === 'sternfracht.partien' && partie && !fremd && P.liste().some(q => q.id === partie.id && q.nr > partie.nr)) sichere(false); });       // ein zweites Fenster hat gerade gesichert
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { if (!fragt) sichere(true); wachLos(); return; }
  letzt = performance.now();
  if (amTitel || P.konto.lage === 'aus' || P.konto.lage === 'weg') await P.verbinde();        // vielleicht inzwischen angemeldet oder wieder im Netz
  if (amTitel) zeichneTitel(); else nachsehen();
});
addEventListener('pagehide', () => sichere(true));
addEventListener('resize', () => { if (amTitel && vor) { U.raender(); U.bild.zeigeGalaxie(0); } });

S.spiel = {
  reiter: 'firma', titel: () => 'Spiel', unter: () => `Galaxie ${esc(sim.w.saat)}, ${D.HAERTE[sim.w.haerte].name}`,
  html() {
    const o = U.optionen, K = P.konto, an = (n, a, text) => `<button class="zeile" data-a="${a}" data-n="${n}" role="switch" aria-checked="${!!o[n]}"><span class="zt"><b>${text[0]}</b><small>${text[1]}</small></span><span class="schalter ${o[n] ? 'an' : ''}"></span></button>`;
    const voll = document.fullscreenEnabled ? `<div class="reihe"><button class="kn" data-a="vollbild">${document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild'}</button></div>` : '';
    return `<div class="liste">${an('ton', 'tonAn', ['Ton', 'Kurze Klänge bei Überfall, Gewinn und Fertigem'])}${an('bremse', 'schalte', ['Bei Überfall bremsen', 'Geht auf einfaches Tempo, wenn deine Leute angegriffen werden'])}${an('sparsam', 'schalte', ['Strom sparen', 'Weniger Bilder je Sekunde, etwas gröber'])}</div>${voll}<h3>Spielstand</h3><p>${gesichert ? `Gesichert ${wann(gesichert)}` : 'Noch nicht gesichert'}, ${K.lage === 'an' ? 'auf diesem Gerät und im Familien-Konto.' : K.lage === 'streit' ? 'nur auf diesem Gerät: Im Familien-Konto liegt ein Stand von einem anderen.' : K.lage === 'weg' ? 'auf diesem Gerät. Das Familien-Konto ist gerade nicht erreichbar.' : 'auf diesem Gerät.'} <span class="leise">Das passiert von selbst, auch beim Schließen. Die Welt wartet dann auf dich.</span></p><div class="raster"><button class="kn" data-a="jetztSichern">${sym('haken')}<span>Jetzt sichern</span></button><button class="kn" data-a="alsDatei">${sym('kiste')}<span>Als Datei sichern</span></button></div><div class="reihe"><button class="kn" data-a="zumTitel">Zum Titelbild</button></div>${matchMedia('(pointer: fine)').matches ? `<h3>Tasten</h3><table class="tab"><tr><td>Pause</td><td>Leertaste</td></tr><tr><td>Tempo 1×, 3×, 10×</td><td>1, 2, 3</td></tr><tr><td>Ganze Galaxie</td><td>G</td></tr><tr><td>Handelswege, Gefahr</td><td>R</td></tr><tr><td>Flotte, Stationen, Markt, Welt, Firma</td><td>F, S, M, W, K</td></tr><tr><td>Befehle fürs gewählte Schiff</td><td>Rechtsklick</td></tr></table>` : ''}`;
  }
};
Object.assign(U.tat, {
  schalte(d) { U.optionen[d.n] = !U.optionen[d.n]; U.merke(); guete(); SF.ton('tick'); U.zeichne(); },
  async jetztSichern() { letzteWolke = -1e9; await sichere(false); U.sag('Gesichert'); U.zeichne(); },
  async alsDatei() { await sichere(false); P.export(partie); },
  async zumTitel() { await sichere(true); location.reload(); },
  vollbild() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); setTimeout(() => U.zeichne(), 300); }
});

// ---------- Bildschirm wach halten: solange die Zeit läuft und in den letzten fünf Minuten jemand da war ----------
let wach = null, beruehrt = 0, wachFragt = false;
function wachLos() { if (wach) { wach.release().catch(() => {}); wach = null; } }
async function wachHalten() {
  const soll = !amTitel && U.tempo > 0 && !document.hidden && performance.now() - beruehrt < 300000;
  if (!soll) { wachLos(); return; }
  if (wach || wachFragt || !navigator.wakeLock) return;
  wachFragt = true; try { wach = await navigator.wakeLock.request('screen'); wach.addEventListener('release', () => { wach = null; }); } catch (e) { /* dann eben nicht */ } wachFragt = false;
}
// Ton darf erst nach einer Berührung an: am Handy zählt dafür das Loslassen, am Rechner schon das Drücken
for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(e, () => { beruehrt = performance.now(); SF.tonAn(); }, { passive: true, capture: true });

// ---------- Hauptschleife ----------
let traege = 0, stufe = 1, sekunde = 0, blind = 0;
const guete = () => U.bild.setzeGuete(U.optionen.sparsam ? Math.min(0.75, stufe) : stufe);
function hoere() {                                    // was man auf der Karte sieht, darf man auch hören
  const b = U.bild; if (!U.optionen.ton) return;
  for (const f of sim.fx) {
    if (f.art === 'geld') { SF.ton('muenze'); continue; }
    if ((f.art !== 'schuss' && f.art !== 'explosion') || b.kam.z < 0.045) continue;
    const s = sim.w.systeme[f.sys], p = b.aufSchirm(s.x + f.x, s.y + f.y); if (p.x > 0 && p.x < b.W && p.y > 0 && p.y < b.H) SF.ton(f.art === 'schuss' ? 'schuss' : 'knall');
  }
}
function laufen(t) {
  requestAnimationFrame(laufen);
  // Höchstens 60 Bilder; im Sparmodus 30; ist die Karte hinterm Blatt versteckt, genügen zwölf
  const verdeckt = !amTitel && !U.breit() && U.groesse === 'voll' && !U.modus, abstand = verdeckt ? 80 : U.optionen.sparsam ? 32 : 15;
  if (t - letzt < abstand - 1.5) return;
  const roh = t - letzt, dt = klemme(roh / 1000, 0, 0.1); letzt = t;
  try {
    if (amTitel) {
      if (!vor) return;
      if (vorRest > 0) laufVor(9); else { sammel += dt; while (sammel >= SCHRITT) { vor.schritt(); sammel -= SCHRITT; } }
      U.bild.zeichne(dt, sammel / SCHRITT, 1);
      return;
    }
    if (kaputt) return;
    sammel += dt * U.tempo;
    const beginn = performance.now(); while (sammel >= SCHRITT) { sim.schritt(); sammel -= SCHRITT; if (performance.now() - beginn > 24) { sammel = Math.min(sammel, SCHRITT * 0.99); break; } }
    hoere();
    U.bild.zeichne(dt, sammel / SCHRITT, U.tempo);
    U.schritt(dt);
  } catch (e) { panne(e); return; }
  // Wird es dauerhaft zäh, lieber etwas gröber zeichnen als ruckeln
  if (!verdeckt && !U.optionen.sparsam && roh < 400) { traege = klemme(traege + (roh > 30 ? 1 : -1.5), 0, 150); if (traege >= 150 && stufe > 0.6) { stufe = stufe > 0.8 ? 0.75 : 0.6; traege = 0; guete(); } }
  sekunde += dt;
  if (sekunde > 1) {
    sekunde = 0; wachHalten(); if (performance.now() - letzteSicherung > 40000) sichere(false);
    if (!U.bild.blind) blind = 0; else if (++blind === 4) ohneGrafik();
  }
}
// Das Gerät hat die Grafik entzogen und gibt sie nicht von selbst zurück
function ohneGrafik() {
  U.setzeTempo(0, true); sichere(true);
  U.frage({ titel: 'Die Karte ist eingefroren', text: 'Dein Gerät hat dem Spiel die Grafik entzogen. Der Stand ist gesichert.', knoepfe: [['Neu laden', true, 'haupt']] }).then(() => location.reload());
}
// Ein Fehler in der Simulation: anhalten und nicht über den letzten guten Stand schreiben
function panne(e) {
  console.error(e); if (kaputt || amTitel) return; kaputt = true; U.setzeTempo(0, true);
  U.frage({ titel: 'Da ist etwas kaputtgegangen', text: `Dein Stand von ${gesichert ? wann(gesichert).replace('gerade eben', 'eben') : 'vorhin'} ist sicher.`, knoepfe: [['Von dort weiterspielen', true, 'haupt']] }).then(() => location.reload());
}

// ---------- Los ----------
async function los() {
  try { U.bild = new SF.Bild($('karte')); await U.bild.starte(); }
  catch (e) { console.error(e); $('titelbild').innerHTML = '<div class="marke"><h1>STERNFRACHT</h1><p>Dieser Browser kann die Karte nicht zeichnen (WebGL fehlt). Mit einem aktuellen Chrome, Firefox oder Safari geht es.</p></div>'; return; }
  U.verdrahte(); guete();
  U.bild.beiTipp = U.bild.beiRechts = U.bild.beiZug = null;
  wahl.name = zufall(D.NAMEN.spieler); wahl.farbe = 0;
  $('titelbild').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'firmenname') { e.preventDefault(); U.tat.gruende(); } });
  zeichneTitel(); neueVorschau();
  letzt = performance.now(); requestAnimationFrame(laufen);
  P.verbinde().then(zeichneTitel);
}
SF.los = { get sim() { return sim; }, get vor() { return vor; }, get partie() { return partie; }, sichere, get vorRest() { return vorRest; } };          // nur zum Nachsehen und für Tests
los();
})(globalThis.SF = globalThis.SF || {});
