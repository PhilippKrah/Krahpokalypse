// Sternfracht – Spielstände. Immer im Browser dieses Geräts; zusätzlich im Familien-Konto, wenn man im Familien-Planer
// angemeldet ist (Tabelle sternfracht_staende, Skript: supabase/sternfracht.sql). Ohne Netz und ohne Konto läuft alles genauso.
//
// Im Browser:  sternfracht.partien = Liste der Partien (Name, Wert, Spielzeit …), sternfracht.stand.<id> = der Stand selbst:
//              'g:' gepackt (gzip, Base64, rund 50 KB) oder 'j:' roh – so wird geschrieben, wenn die Seite gleich verschwindet.
// Im Konto:    dieselbe Zeichenkette. Die Datenbank zählt bei jedem Schreiben „fassung“ hoch. Geschrieben wird nur, wenn dort
//              noch die Fassung liegt, die dieses Gerät zuletzt gesehen hat – so überschreibt kein Gerät heimlich das andere.
(function (SF) {
'use strict';
const ADRESSE = 'https://jzfhuqgyvujgriuierye.supabase.co';
const SCHLUESSEL = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp6Zmh1cWd5dnVqZ3JpdWllcnllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYxODgzNDgsImV4cCI6MjEwMTc2NDM0OH0.eRH8-E16T8qewLPipHEMmPKKTzKRGK-p0CUU8X6NdtE';   // öffentlicher anon-Key wie beim Planer; den Schutz macht Row Level Security
const BIBLIOTHEK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js', PRUEFSUMME = 'sha384-BWcjm9OdFth9TbhCxZPdm+gAOUMAzQy9nmTs12ioXdCcbVnJaPMn+fMUoQCLt60R';
const LISTE = 'sternfracht.partien', STAND = 'sternfracht.stand.', TABELLE = 'sternfracht_staende';
const P = SF.speicher = { MAX: 6, voll: false };

const kennung = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
P.geraet = (() => {
  let g = null; try { g = localStorage.getItem('sternfracht.geraet'); } catch (e) { /* privat */ }
  if (!g) { g = kennung(); try { localStorage.setItem('sternfracht.geraet', g); } catch (e) { /* privat */ } }
  return g + '|' + (/iPhone|Android.*Mobile/i.test(navigator.userAgent) ? 'Handy' : /iPad|Android/i.test(navigator.userAgent) ? 'Tablet' : 'Computer');
})();
const selbst = g => String(g || '').split('|')[0] === P.geraet.split('|')[0];
P.geraetName = g => String(g || '').split('|')[1] || 'anderes Gerät';

// ---------- Packen ----------
P.packe = async function (text) {
  if (typeof CompressionStream === 'undefined') return 'j:' + text;
  const u = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return 'g:' + btoa(s);
};
P.entpacke = async function (t) {
  if (t.startsWith('j:')) return t.slice(2);
  if (!t.startsWith('g:')) throw new Error('Das ist kein Spielstand');
  if (typeof DecompressionStream === 'undefined') throw new Error('Dieser Browser ist zu alt für den gepackten Stand');
  try {
    const s = atob(t.slice(2)), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } catch (e) { throw new Error('Dieser Spielstand ist beschädigt'); }
};
// Text → Welt. Ändert sich das Format, wird D.VERSION erhöht und hier umgebaut.
P.welt = function (text) {
  let w; try { w = JSON.parse(text); } catch (e) { throw new Error('Dieser Spielstand ist beschädigt'); }
  if (!w || !Array.isArray(w.systeme) || !w.firmen || !w.spieler) throw new Error('Das ist kein Spielstand');
  if (w.version > SF.daten.VERSION) throw new Error('Dieser Stand kommt aus einer neueren Fassung. Seite neu laden, dann geht es.');
  return w;
};

// ---------- Browser ----------
P.liste = function () { try { return (JSON.parse(localStorage.getItem(LISTE)) || []).sort((a, b) => b.am - a.am); } catch (e) { return []; } };
const merkeListe = l => localStorage.setItem(LISTE, JSON.stringify(l));
function schreibe(m, daten) {
  try {
    if (daten) localStorage.setItem(STAND + m.id, daten);
    merkeListe([Object.assign({}, m)].concat(P.liste().filter(q => q.id !== m.id)));
    P.voll = false; return true;
  } catch (e) { P.voll = true; return false; }
}
P.neu = (name, farbe, haerte) => ({ id: kennung(), name, farbe, haerte, wert: 0, zeit: 0, am: Date.now(), nr: 0, wolke: null });
// sofort: erst roh und ohne Warten schreiben, weil die Seite gleich weg sein kann
// Liefert 'ok', 'voll' (kein Platz) oder 'fremd' (dieselbe Partie läuft in einem zweiten Fenster weiter)
let zuletzt = { id: '', kern: '' };
P.sichere = async function (sim, m, sofort) {
  const da = P.liste().find(q => q.id === m.id);
  if (da && da.nr > m.nr) return 'fremd';
  const f = sim.ich(), text = sim.sichere(), kern = text.replace(/"blick":\{[^}]*\}/, '');
  // Seit dem letzten Mal ist nichts passiert: kein neuer Stand. Sonst sähe ein Handy, das nur offen herumlag, so aus, als wäre dort weitergespielt worden.
  if (zuletzt.id === m.id && zuletzt.kern === kern && m.daten) return 'ok';
  zuletzt = { id: m.id, kern };
  const nr = ++m.nr;
  m.am = Date.now(); m.name = f.name; m.wert = Math.round(sim.firmenWert(f)); m.zeit = Math.round(sim.w.zeit - f.seit); m.daten = null;
  let ok = true; if (sofort) ok = schreibe(ohne(m), 'j:' + text);
  const p = await P.packe(text);
  if (m.nr !== nr) return 'ok';                              // inzwischen gibt es einen neueren Stand
  ok = schreibe(ohne(m), p); m.daten = p;
  return ok ? 'ok' : 'voll';
};
const ohne = m => { const q = Object.assign({}, m); delete q.daten; return q; };
P.lese = async function (id) { const t = localStorage.getItem(STAND + id); if (!t) throw new Error('Der Stand ist nicht mehr da'); return P.entpacke(t); };
P.loesche = function (id) { try { localStorage.removeItem(STAND + id); merkeListe(P.liste().filter(q => q.id !== id)); } catch (e) { /* nichts zu tun */ } };

// ---------- Datei ----------
P.export = function (m) {
  const b = new Blob([JSON.stringify({ art: 'sternfracht', version: SF.daten.VERSION, partie: { name: m.name, farbe: m.farbe, haerte: m.haerte, wert: m.wert, zeit: m.zeit }, daten: m.daten || localStorage.getItem(STAND + m.id) })], { type: 'application/json' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'sternfracht-' + m.name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
};
P.importiere = async function (datei) {
  let d; try { d = JSON.parse(await datei.text()); } catch (e) { throw new Error('Das ist kein Spielstand'); }
  if (!d || d.art !== 'sternfracht' || typeof d.daten !== 'string') throw new Error('Das ist kein Spielstand');
  const w = P.welt(await P.entpacke(d.daten)), f = w.firmen[w.spieler]; new SF.Sim(w);           // wirft, wenn etwas fehlt
  const m = Object.assign(P.neu(String(f.name).slice(0, 40), +f.farbe || 0, String(w.haerte)), { wert: +(d.partie || {}).wert || 0, zeit: Math.round(w.zeit - f.seit), nr: 1 });
  if (!schreibe(m, d.daten)) throw new Error('Der Speicher dieses Browsers ist voll');
  return m;
};

// ---------- Familien-Konto ----------
// lage: 'aus' (nicht angemeldet) · 'an' · 'weg' (kein Netz oder Fehler) · 'streit' (ein anderes Gerät hat weitergespielt)
const K = P.konto = { lage: 'aus', uid: null, partien: [], am: 0 }, KOPF = 'partie,titel,farbe,haerte,wert,spielzeit,geraet,fassung,aktualisiert';
let db = null, laeuft = null;
const angemeldet = () => { try { for (let i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i))) return true; } catch (e) { /* privat */ } return false; };
const lade = () => window.supabase ? Promise.resolve() : new Promise((ok, nein) => { const s = document.createElement('script'); s.src = BIBLIOTHEK; s.integrity = PRUEFSUMME; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => nein(new Error('Bibliothek nicht erreichbar')); document.head.append(s); });
// Nur wer im Familien-Planer angemeldet ist, bekommt überhaupt eine Verbindung – gleiche Adresse, gleiche Sitzung
P.verbinde = async function () {
  if (!angemeldet()) { K.lage = 'aus'; return K; }
  try {
    await lade();
    // keepalive: Der letzte Stand kommt auch noch an, wenn die Seite gerade geschlossen wird (Browser erlauben das bis 64 KB)
    const erst = !db; db = db || window.supabase.createClient(ADRESSE, SCHLUESSEL, { global: { fetch: (u, o) => fetch(u, o && typeof o.body === 'string' && o.body.length < 60000 ? Object.assign({ keepalive: true }, o) : o) } });
    const { data: { session } } = await db.auth.getSession();
    if (!session) { K.lage = 'aus'; return K; }
    K.uid = session.user.id;
    if (erst) db.auth.onAuthStateChange((was, s) => { if (!s) { K.lage = 'aus'; K.uid = null; } });
    const { data, error } = await db.from(TABELLE).select(KOPF).eq('user_id', K.uid).order('aktualisiert', { ascending: false });
    if (error) throw error;
    K.partien = data; K.lage = 'an';
  } catch (e) { console.warn('Familien-Konto:', e.message || e); K.lage = 'weg'; }
  return K;
};
// Beide Listen zusammenführen. lage: 'hier' · 'konto' (nur dort) · 'gleich' · 'neuerHier' · 'neuerKonto' · 'streit'
P.alle = function () {
  const l = P.liste().map(m => ({ id: m.id, hier: m, konto: null, lage: 'hier' }));
  if (K.lage === 'an') for (const c of K.partien) {
    const e = l.find(q => q.id === c.partie); if (!e) { l.push({ id: c.partie, hier: null, konto: c, lage: 'konto' }); continue; }
    const m = e.hier, w = m.wolke; e.konto = c;
    if (selbst(c.geraet)) { if (!w || w.fassung !== c.fassung) { m.wolke = { fassung: c.fassung, nr: w ? w.nr : 0 }; schreibe(m); } e.lage = 'neuerHier'; }
    else if (w && w.fassung === c.fassung) e.lage = m.nr === w.nr ? 'gleich' : 'neuerHier';
    else e.lage = w && m.nr === w.nr ? 'neuerKonto' : 'streit';
  }
  const zeit = e => Math.max(e.hier ? e.hier.am : 0, e.konto ? Date.parse(e.konto.aktualisiert) : 0);
  return l.map(e => Object.assign(e, { am: zeit(e) })).sort((a, b) => b.am - a.am);
};
// Stand aus dem Konto holen und hier ablegen
P.hole = async function (c) {
  const { data, error } = await db.from(TABELLE).select('daten,fassung').eq('user_id', K.uid).eq('partie', c.partie).maybeSingle();
  if (error || !data) throw new Error('Das Familien-Konto antwortet nicht');
  const text = await P.entpacke(data.daten), da = P.liste().find(q => q.id === c.partie), nr = (da ? da.nr : 0) + 1;
  const m = { id: c.partie, name: c.titel, farbe: c.farbe, haerte: c.haerte, wert: c.wert, zeit: c.spielzeit, am: Date.parse(c.aktualisiert), nr, wolke: { fassung: data.fassung, nr } };
  if (!schreibe(m, data.daten)) throw new Error('Der Speicher dieses Browsers ist voll');
  if (K.lage === 'streit') K.lage = 'an';
  return { m, text };
};
// Hat inzwischen ein anderes Gerät weitergespielt? Liefert den Kopf des Stands im Konto oder null
P.neueres = async function (m) {
  if (!db || !K.uid || !m.wolke) return null;
  const { data: c, error } = await db.from(TABELLE).select(KOPF).eq('user_id', K.uid).eq('partie', m.id).maybeSingle();
  return error || !c || c.fassung === m.wolke.fassung || selbst(c.geraet) ? null : c;
};
// Beim Streit zwischen zwei Ständen: dieser hier soll gelten
P.dieserGilt = function (m, c) { m.wolke = { fassung: c.fassung, nr: -1 }; schreibe(ohne(m)); if (K.lage === 'streit') K.lage = 'an'; };
// Stand hochladen. Nie zwei gleichzeitig; ohne Neues passiert nichts.
P.hinauf = function (m) {
  if (K.lage !== 'an' && K.lage !== 'weg' || !db || !K.uid || !m.daten || (m.wolke && m.wolke.nr === m.nr)) return Promise.resolve(false);
  if (laeuft) return laeuft;
  return laeuft = hinauf(m).catch(e => { console.warn('Familien-Konto:', e.message || e); K.lage = 'weg'; return false; }).finally(() => { laeuft = null; });
};
async function hinauf(m) {
  const nr = m.nr, inhalt = { titel: m.name.slice(0, 60), farbe: m.farbe, haerte: m.haerte, wert: m.wert, spielzeit: m.zeit, version: SF.daten.VERSION, geraet: P.geraet, daten: m.daten };
  for (let versuch = 0; versuch < 3; versuch++) {
    if (m.wolke) {
      const { data, error } = await db.from(TABELLE).update(inhalt).eq('user_id', K.uid).eq('partie', m.id).eq('fassung', m.wolke.fassung).select('fassung');
      if (error) throw error;
      if (data.length) return fertig(m, data[0].fassung, nr);
    } else {
      const { data, error } = await db.from(TABELLE).insert(Object.assign({ partie: m.id }, inhalt)).select('fassung');
      if (!error) return fertig(m, data[0].fassung, nr);
      if (error.code !== '23505') throw error;
    }
    // Dort liegt etwas anderes, als dieses Gerät erwartet: von uns selbst (Antwort ging verloren), gelöscht, oder von einem anderen Gerät
    const { data: c, error: f } = await db.from(TABELLE).select('fassung,geraet').eq('user_id', K.uid).eq('partie', m.id).maybeSingle();
    if (f) throw f;
    if (!c) m.wolke = null; else if (selbst(c.geraet)) m.wolke = { fassung: c.fassung, nr: 0 }; else { K.lage = 'streit'; return false; }
  }
  return false;
}
function fertig(m, fassung, nr) { m.wolke = { fassung, nr }; K.lage = 'an'; K.am = Date.now(); schreibe(ohne(m)); return true; }
P.loescheKonto = async function (id) { if (!db || !K.uid) return; const { error } = await db.from(TABELLE).delete().eq('user_id', K.uid).eq('partie', id); if (error) throw error; K.partien = K.partien.filter(c => c.partie !== id); };
})(globalThis.SF = globalThis.SF || {});
