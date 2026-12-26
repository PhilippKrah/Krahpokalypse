// Sternfracht – die Karte: Kamera mit stufenlosem Zoom, alles Sichtbare, Effekte, Antippen. Gezeichnet mit PixiJS.
//
// Zwei Ebenen: „welt“ hängt an der Kamera und wächst mit dem Zoom (Sterne, Planeten, Highways, Stationsrümpfe),
// „schirm“ bleibt in Bildschirmpunkten (Schiffe, Plaketten, Namen, Effekte) und wird je Bild neu platziert.
// Die Karte liest nur aus der Simulation, sie ändert nie etwas daran.
(function (SF) {
'use strict';
const D = SF.daten, G = D.GUETER, klemme = SF.klemme, T = SF.tex, TAU = Math.PI * 2;
const Z_MIN = 0.0036, Z_MAX = 1.7;
const band = (z, a, b) => klemme(Math.log(z / a) / Math.log(b / a), 0, 1);          // 0 unterhalb von a, 1 oberhalb von b, dazwischen weich
const sanft = t => t * t * (3 - 2 * t);
const FERN = { kurier: 6.5, schuerfer: 8, frachter: 8, grossfrachter: 11, jaeger: 7, korvette: 9, zerstoerer: 13 };
const NAH = { kurier: 14, schuerfer: 18, frachter: 19, grossfrachter: 29, jaeger: 14, korvette: 20, zerstoerer: 32 };
const SONNE = { gelb: [0xfff2c0, 0xffc040], orange: [0xffdca8, 0xff8f34], rot: [0xffbd9a, 0xff4e2e], weiss: [0xffffff, 0xc4dcff], blau: [0xe2f0ff, 0x5fa8ff], riese: [0xd6e8ff, 0x4384ff], loch: [0x000000, 0xff8a3c] };
const SCHRIFT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

SF.Bild = class {
  constructor(feld) {
    this.feld = feld;
    this.kam = { x: 0, y: 0, z: 0.006 }; this.tempoX = this.tempoY = 0;
    this.uhr = 0; this.zeit = 0;
    this.auswahl = null; this.folgt = null; this.flug = null; this.bauplan = null; this.zielFilter = null; this.route = null;
    this.ebenen = { routen: false, gefahr: false };
    this.rand = { o: 0, u: 0, l: 0, r: 0 };
    this.teile = []; this.alarme = []; this.zeiger = new Map(); this.guete = 1; this.last = 16;
    this.beiTipp = this.beiRechts = this.beiZug = null;
  }

  async starte() {
    const dpr = window.devicePixelRatio || 1, app = this.app = new PIXI.Application(), f = this.feld;
    await app.init({ background: 0x04060c, antialias: dpr < 2, resolution: Math.min(dpr, 2), autoDensity: true, preference: 'webgl', autoStart: false, sharedTicker: false,
      width: f.clientWidth || 300, height: f.clientHeight || 300, powerPreference: 'high-performance', eventFeatures: { move: false, globalMove: false, click: false, wheel: false }, accessibilityOptions: { enabledByDefault: false, activateOnTab: false } });
    f.appendChild(app.canvas);
    app.canvas.setAttribute('aria-label', 'Sternenkarte'); app.canvas.style.touchAction = 'none'; app.canvas.style.display = 'block';
    app.stage.eventMode = 'none'; app.stage.interactiveChildren = false;
    // Handys entziehen Seiten im Hintergrund gern die Grafik. Danach baut PixiJS alles neu auf, hält aber die Texturen ab Platz 17 fälschlich noch für geladen
    app.canvas.addEventListener('webglcontextrestored', () => app.renderer.resetState());
    SF.ladeTexturen();
    this.himmel = app.stage.addChild(new PIXI.Container());
    this.dunst = this.himmel.addChild(new PIXI.TilingSprite({ texture: T.dunst, width: 10, height: 10 })); this.dunst.alpha = 0.34;
    this.sterne = T.sterne.map((t, i) => { const s = this.himmel.addChild(new PIXI.TilingSprite({ texture: t, width: 10, height: 10 })); s.alpha = [0.6, 0.85, 1][i]; return s; });
    this.groesse();
    this.mx = this.W / 2; this.my = this.H / 2;
    this.eingabe();
    this.mess = document.createElement('canvas').getContext('2d'); this.breiten = new Map();
  }
  get blind() { const g = this.app.renderer.gl; return !!g && g.isContextLost(); }
  groesse() {
    const f = this.feld, W = this.W = Math.max(50, f.clientWidth), H = this.H = Math.max(50, f.clientHeight);
    this.app.renderer.resize(W, H);
    for (const s of [this.dunst].concat(this.sterne)) { s.width = W; s.height = H; }
  }
  setzeGuete(g) { if (g === this.guete) return; this.guete = g; this.app.renderer.resolution = Math.max(1, Math.min(window.devicePixelRatio || 1, 2) * g); this.groesse(); }

  // ---------- Welt aufbauen ----------
  setze(sim) {
    this.sim = sim; const w = this.w = sim.w, st = this.app.stage;
    for (const e of ['welt', 'schirm']) if (this[e]) { this[e].destroy({ children: true }); this[e] = null; }
    for (const t of this.planetTex || []) t.destroy(true);
    this.planetTex = [];
    this.schiffe = new Map(); this.stationen = new Map(); this.teile.length = 0; this.alarme.length = 0;
    this.auswahl = this.folgt = this.flug = this.bauplan = this.zielFilter = this.route = null; this.bauBild = null;
    const neu = (e, eltern) => (this[e] = eltern.addChild(new PIXI.Container()));
    neu('welt', st); neu('schirm', st);
    neu('nebelE', this.welt); neu('gebietE', this.welt); this.linienG = this.welt.addChild(new PIXI.Graphics()); neu('sysE', this.welt); this.routenG = this.welt.addChild(new PIXI.Graphics());
    neu('pulsE', this.schirm); this.wegG = this.schirm.addChild(new PIXI.Graphics()); neu('fernE', this.schirm); neu('platE', this.schirm); neu('kistenE', this.schirm); neu('spurE', this.schirm); neu('schiffE', this.schirm); this.balkenG = this.schirm.addChild(new PIXI.Graphics()); neu('fxE', this.schirm); this.wahlG = this.schirm.addChild(new PIXI.Graphics()); neu('namenE', this.schirm);
    this.pulse = this.pool(this.pulsE, T.puls); this.kisten = this.pool(this.kistenE, T.kiste);
    this.namen = new Map(); this.wunsch = [];
    this.sys = w.systeme.map(s => this.baueSystem(s));
    this.linienStufe = this.routenStufe = null;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const s of w.systeme) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
    this.grenze = { x0, x1, y0, y1 };
  }
  // Wiederverwendete Sprites: nimm() liefert das nächste, ende() blendet den Rest aus
  pool(eltern, tex) {
    const l = []; let n = 0;
    return { nimm(t) { let s = l[n++]; if (!s) { s = new PIXI.Sprite(t || tex); s.anchor.set(0.5); eltern.addChild(s); l.push(s); } s.visible = true; if (t && s.texture !== t) s.texture = t; return s; }, ende() { for (let i = n; i < l.length; i++) l[i].visible = false; n = 0; } };
  }
  farbe(firma) { return this.w.firmen[firma].farbe; }

  baueSystem(s) {
    const A = D.SYSTEMARTEN[s.art], R = { s, felder: new Map(), stufe: null }, r = new SF.Zufall(s.saat);
    const spr = (t, gr, tint, alpha, add) => { const q = new PIXI.Sprite(t); q.anchor.set(0.5); q.scale.set(gr / t.width); if (tint !== undefined) q.tint = tint; q.alpha = alpha === undefined ? 1 : alpha; if (add) q.blendMode = 'add'; return q; };
    // Farbiger Schleier rund um das System
    R.nebel = this.nebelE.addChild(new PIXI.Container()); R.nebel.position.set(s.x, s.y);
    for (let i = 0; i < (A.nebel ? 6 : 2); i++) { const q = spr(T.wolke, r.von(11000, 17000), SF.mische(A.farbe, i % 2 ? 0x5a3cff : 0xffffff, i % 2 ? 0.35 : 0.08), A.nebel ? 0.24 : 0.15, true); q.rotation = r.z() * TAU; q.position.set(r.von(-1700, 1700), r.von(-1700, 1700)); R.nebel.addChild(q); }
    R.gebiet = this.gebietE.addChild(spr(T.scheibe, 10500, 0xffffff, 0)); R.gebiet.position.set(s.x, s.y);
    const c = R.c = this.sysE.addChild(new PIXI.Container()); c.position.set(s.x, s.y);
    if (s.guertel) R.guertel = c.addChild(SF.guertelForm(s));
    // Stern
    const [kern, hof] = SONNE[s.sonne.art], so = R.sonne = c.addChild(new PIXI.Container());
    if (s.sonne.art === 'loch') { so.addChild(spr(T.glut, s.sonne.r * 11, hof, 0.5, true)); const q = so.addChild(spr(T.loch, 512 * s.sonne.r / 74)); q.rotation = r.von(-0.4, 0.4); }
    else {
      so.addChild(spr(T.glut, s.sonne.r * 12, hof, 0.5, true)); R.kranz = [so.addChild(spr(T.korona, s.sonne.r * 5.2, hof, 0.85, true)), so.addChild(spr(T.korona, s.sonne.r * 4.1, SF.mische(hof, kern, 0.4), 0.8, true))]; R.kranz[1].rotation = 2;
      so.addChild(spr(T.kern, s.sonne.r * 2.02, SF.mische(hof, kern, 0.18))); so.addChild(spr(T.sonne, s.sonne.r * 2, kern, 1)); so.addChild(spr(T.sonne, s.sonne.r * 1.25, 0xffffff, 0.75)); R.flacker = so.addChild(spr(T.ringweich, s.sonne.r * 2.5, hof, 0.55, true));
    }
    // Planeten: aus der Ferne einfarbige Scheiben, die Oberfläche kommt erst beim Heranzoomen
    R.planeten = s.planeten.map(p => {
      const e = { p, c: c.addChild(new PIXI.Container()), bild: null }; e.c.position.set(p.x, p.y);
      const ringe = vorn => { const g = new PIXI.Graphics(); for (const [k, a, b] of [[1.5, 0.35, 0.09], [1.72, 0.55, 0.13], [1.95, 0.4, 0.1], [2.14, 0.22, 0.06]]) { for (let i = 0; i <= 40; i++) { const w = (vorn ? 0 : Math.PI) + i / 40 * Math.PI, x = Math.cos(w) * p.r * k, y = Math.sin(w) * p.r * k * 0.27; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke({ width: p.r * b, color: 0xe8d8b8, alpha: a }); } g.rotation = -0.38; return g; };
      if (p.ring) e.c.addChild(ringe(false));
      e.luft = e.c.addChild(spr(T.ringweich, p.r * 2 / 0.83, SF.planetLuft(p.art), 0.5, true));
      e.flach = e.c.addChild(spr(T.kern, p.r * 2.04, SF.mische(SF.planetLuft(p.art), 0x33415a, 0.45)));
      const sch = e.c.addChild(spr(T.schatten, p.r * 2.06)); sch.rotation = Math.atan2(-p.y, -p.x) - Math.PI;
      if (p.ring) e.c.addChild(ringe(true));
      return e;
    });
    R.feldE = c.addChild(new PIXI.Container());
    R.bahnG = c.addChild(new PIXI.Graphics());
    R.tore = this.w.tore.filter(t => t.sys === s.id).map(t => {
      const e = { t, c: c.addChild(new PIXI.Container()) }; e.c.position.set(t.x, t.y);
      e.wirbel = e.c.addChild(spr(T.wolke, 330, 0x6fe0ff, 0.85, true)); e.glut = e.c.addChild(spr(T.glut, 620, 0x4fc4ff, 0.5, true));
      const g = e.c.addChild(new PIXI.Graphics(SF.torForm())); g.rotation = Math.atan2(t.y, t.x);
      e.fern = this.fernE.addChild(new PIXI.Sprite(T.torfern)); e.fern.anchor.set(0.5); e.fern.tint = 0x86e3ff;
      return e;
    });
    R.statE = c.addChild(new PIXI.Container());
    return R;
  }

  // ---------- Kamera ----------
  aufSchirm(x, y) { return { x: (x - this.kam.x) * this.kam.z + this.mx, y: (y - this.kam.y) * this.kam.z + this.my }; }
  inWelt(px, py) { return { x: (px - this.mx) / this.kam.z + this.kam.x, y: (py - this.my) / this.kam.z + this.kam.y }; }
  systemBei(x, y, rad) { let b = null, bd = rad || 5400; for (const s of this.w.systeme) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; b = s; } } return b; }
  global(o) { if (o.sys === undefined) return { x: o.x, y: o.y }; const s = this.w.systeme[o.sys]; return { x: s.x + o.x, y: s.y + o.y }; }
  frei() { const r = this.rand; return { b: Math.max(80, this.W - r.l - r.r), h: Math.max(80, this.H - r.o - r.u) }; }
  zoomFuer(radius) { const f = this.frei(); return klemme(Math.min(f.b, f.h) / (radius * 2), Z_MIN, Z_MAX); }
  zeigeSystem(id, dauer) { this.fliegeZu({ sys: id, x: 0, y: 0 }, this.zoomFuer(5100), dauer); }
  zeigeGalaxie(dauer) { const g = this.grenze, f = this.frei(), z = klemme(Math.min(f.b / (g.x1 - g.x0 + 11000), (f.h - 46) / (g.y1 - g.y0 + 10600)), Z_MIN, Z_MAX); this.fliegeZu({ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2 + 13 / z }, z, dauer); }
  fliegeZu(o, z, dauer) {
    const p = this.global(o), k = this.kam; z = klemme(z || k.z, Z_MIN, Z_MAX);
    this.tempoX = this.tempoY = 0; this.folgt = null;
    if (dauer === 0) { k.x = p.x; k.y = p.y; k.z = z; this.flug = null; return; }
    const weit = Math.hypot(p.x - k.x, p.y - k.y), l0 = Math.log(k.z), l1 = Math.log(z), f = this.frei();
    // Weite Wege: unterwegs herauszoomen, damit man sieht, wohin es geht
    const dip = weit ? Math.max(0, Math.min(l0, l1) - Math.log(Math.max(Z_MIN, Math.min(f.b, f.h) * 0.75 / weit))) : 0;
    const N = 48, lz = [], wg = [0];
    for (let i = 0; i <= N; i++) { const e = sanft(i / N); lz.push(l0 + (l1 - l0) * e - dip * 4 * e * (1 - e)); if (i) wg.push(wg[i - 1] + (sanft(i / N) - sanft((i - 1) / N)) / Math.exp((lz[i] + lz[i - 1]) / 2)); }
    this.flug = { x0: k.x, y0: k.y, x1: p.x, y1: p.y, lz, wg, N, t: 0, dauer: dauer || klemme(0.45 + Math.abs(l1 - l0) * 0.16 + dip * 0.22 + Math.min(0.4, weit * Math.min(k.z, z) / 1500), 0.4, 1.9) };
  }
  folge(a) { this.folgt = a; this.flug = null; this.tempoX = this.tempoY = 0; }
  bewegeKamera(dt, alpha) {
    const k = this.kam, r = this.rand, zx = r.l + (this.W - r.l - r.r) / 2, zy = r.o + (this.H - r.o - r.u) / 2, q = 1 - Math.exp(-dt * 9);
    this.mx += (zx - this.mx) * q; this.my += (zy - this.my) * q;
    const f = this.flug;
    if (f) {
      f.t += dt / f.dauer; const t = Math.min(1, f.t) * f.N, i = Math.min(f.N - 1, Math.floor(t)), u = t - i, w = (f.wg[i] + (f.wg[i + 1] - f.wg[i]) * u) / f.wg[f.N];
      let zx1 = f.x1, zy1 = f.y1; if (f.ziel) { const o = this.ortVon(f.ziel, alpha); if (o) { const g = this.global(o); zx1 = g.x; zy1 = g.y; } }
      k.x = f.x0 + (zx1 - f.x0) * w; k.y = f.y0 + (zy1 - f.y0) * w; k.z = Math.exp(f.lz[i] + (f.lz[i + 1] - f.lz[i]) * u);
      if (f.t >= 1) { k.z = Math.exp(f.lz[f.N]); this.flug = null; if (f.ziel && f.bleib) this.folge(f.ziel); }
    } else if (this.folgt) {
      const o = this.ortVon(this.folgt, alpha);
      if (!o) this.folgt = null; else { const g = this.global(o), weit = Math.hypot(g.x - k.x, g.y - k.y) * k.z, e = weit > 900 ? 1 : 1 - Math.exp(-dt * 7); k.x += (g.x - k.x) * e; k.y += (g.y - k.y) * e; }
    } else if (!this.zeiger.size && (this.tempoX || this.tempoY)) {
      k.x -= this.tempoX * dt / k.z; k.y -= this.tempoY * dt / k.z; const b = Math.exp(-dt * 4.2); this.tempoX *= b; this.tempoY *= b; if (Math.hypot(this.tempoX, this.tempoY) < 6) this.tempoX = this.tempoY = 0;
    }
    const g = this.grenze; k.x = klemme(k.x, g.x0 - 6000, g.x1 + 6000); k.y = klemme(k.y, g.y0 - 6000, g.y1 + 6000);
  }
  // Mit Ziel mitfliegen: erst hin, dann dranbleiben
  fliegeZuObjekt(a, z, bleib) { const o = this.ortVon(a, 1); if (!o) return; this.fliegeZu(o, z); if (this.flug) { this.flug.ziel = a; this.flug.bleib = bleib; } }
  zoome(faktor, px, py) {
    const k = this.kam, z = klemme(k.z * faktor, Z_MIN, Z_MAX), w = this.inWelt(px, py);
    this.flug = null; k.z = z;
    if (this.folgt) return;                                             // beim Mitfliegen bleibt das Schiff in der Mitte
    k.x = w.x - (px - this.mx) / z; k.y = w.y - (py - this.my) / z;
  }

  // ---------- Eingabe ----------
  eingabe() {
    const c = this.app.canvas, z = this.zeiger;
    let start = null, letzterTipp = 0, tx = 0, ty = 0, spur = [], lang = 0;
    const pos = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', e => {
      if (e.button === 2) return;
      try { c.setPointerCapture(e.pointerId); } catch (f) { /* ältere Browser */ }
      const p = pos(e); z.set(e.pointerId, p); this.tempoX = this.tempoY = 0; spur = [[performance.now(), p.x, p.y]];
      if (z.size === 1) start = { x: p.x, y: p.y, t: performance.now(), zug: false, art: e.pointerType }; else if (start) start.zug = true;
      if (this.beiBeruehrung) this.beiBeruehrung();
      // Langes Drücken ist der Rechtsklick des Handys
      clearTimeout(lang);
      if (e.pointerType !== 'mouse' && z.size === 1 && this.beiRechts) lang = setTimeout(() => { if (!start || start.zug || z.size !== 1) return; start.zug = true; spur = []; this.beiRechts(this.treffer(p.x, p.y, true), p.x, p.y, this.inWelt(p.x, p.y)); }, 480);
    });
    c.addEventListener('pointermove', e => {
      const alt = z.get(e.pointerId); if (!alt) return;
      const p = pos(e);
      if (z.size === 1) {
        if (start && !start.zug && Math.hypot(p.x - start.x, p.y - start.y) > (start.art === 'mouse' ? 4 : 9)) { start.zug = true; this.flug = null; this.folgt = null; if (this.beiZug) this.beiZug(); }
        if (start && start.zug) { this.kam.x -= (p.x - alt.x) / this.kam.z; this.kam.y -= (p.y - alt.y) / this.kam.z; spur.push([performance.now(), p.x, p.y]); if (spur.length > 6) spur.shift(); }
      } else if (z.size === 2) {
        const andere = [...z.entries()].find(q => q[0] !== e.pointerId)[1];
        const d0 = Math.hypot(alt.x - andere.x, alt.y - andere.y), d1 = Math.hypot(p.x - andere.x, p.y - andere.y), m0 = { x: (alt.x + andere.x) / 2, y: (alt.y + andere.y) / 2 }, m1 = { x: (p.x + andere.x) / 2, y: (p.y + andere.y) / 2 };
        if (!this.folgt) { this.kam.x -= (m1.x - m0.x) / this.kam.z; this.kam.y -= (m1.y - m0.y) / this.kam.z; }
        if (d0 > 8 && d1 > 8) this.zoome(d1 / d0, m1.x, m1.y);
      }
      z.set(e.pointerId, p);
    });
    const ende = (e, abbruch) => {
      if (!z.has(e.pointerId)) return;
      const p = pos(e); z.delete(e.pointerId); clearTimeout(lang);
      if (z.size) { spur = []; return; }
      if (!start) return;
      if (start.zug) { const a = spur[0], b = spur[spur.length - 1]; if (a && b && performance.now() - b[0] < 70 && b[0] - a[0] > 12) { this.tempoX = (b[1] - a[1]) / (b[0] - a[0]) * 1000; this.tempoY = (b[2] - a[2]) / (b[0] - a[0]) * 1000; } }
      else if (!abbruch && performance.now() - start.t < 650) {
        const jetzt = performance.now(), doppelt = jetzt - letzterTipp < 320 && Math.hypot(p.x - tx, p.y - ty) < 34;
        letzterTipp = doppelt ? 0 : jetzt; tx = p.x; ty = p.y;
        if (doppelt && !this.zielFilter && !this.bauplan) { const w = this.inWelt(p.x, p.y), ziel = this.folgt; this.fliegeZu(w, this.kam.z * 2.4); if (ziel) { this.flug.ziel = ziel; this.flug.bleib = true; } }
        else if (this.beiTipp) this.beiTipp(this.treffer(p.x, p.y, start.art !== 'mouse'), p.x, p.y, this.inWelt(p.x, p.y));
      }
      start = null;
    };
    c.addEventListener('pointerup', e => ende(e, false)); c.addEventListener('pointercancel', e => ende(e, true));
    c.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); this.zoome(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016) * (e.ctrlKey ? 3 : 1)), p.x, p.y); }, { passive: false });
    c.addEventListener('contextmenu', e => { e.preventDefault(); const p = pos(e); if (this.beiRechts && !z.size) this.beiRechts(this.treffer(p.x, p.y, false), p.x, p.y, this.inWelt(p.x, p.y)); });
  }

  // Was liegt unter dem Finger? Bestes zuerst: { art, id }
  treffer(px, py, finger) {
    const l = [], z = this.kam.z, w = this.w, rad = finger ? 26 : 15, sp = w.spieler;
    const pkt = (art, id, x, y, gr, vorrang) => { const d = Math.hypot(x - px, y - py) - gr; if (d < rad) l.push({ art, id, p: Math.max(0, d) - vorrang }); };
    const flaeche = (art, id, x, y, r, malus) => { const d = Math.hypot(x - px, y - py); if (d < Math.max(r, 12)) l.push({ art, id, p: 12 + malus + d / Math.max(r, 12) * 8 }); };
    if (z < 0.0135) {
      for (const s of w.systeme) { const o = this.aufSchirm(s.x, s.y); const d = Math.hypot(o.x - px, o.y - py); if (d < Math.max(34, 5000 * z)) l.push({ art: 'system', id: s.id, p: d }); }
      return l.sort((a, b) => a.p - b.p);
    }
    for (const e of this.schiffe.values()) if (e.sicht) pkt('schiff', e.s.id, e.sx, e.sy, e.gr * 0.4, (e.s.firma === sp ? 12 : 5) - (e.s.dock && z < 0.2 ? 14 : 0));
    for (const e of this.stationen.values()) if (e.sicht) pkt('station', e.st.id, e.sx, e.sy, Math.max(11, 85 * z), 8);
    for (const b of w.behaelter) { const s = w.systeme[b.sys], o = this.aufSchirm(s.x + b.x, s.y + b.y); if (z > 0.02) pkt('behaelter', b.id, o.x, o.y, 5, 5); }
    for (const t of w.tore) { const s = w.systeme[t.sys], o = this.aufSchirm(s.x + t.x, s.y + t.y); pkt('tor', t.id, o.x, o.y, Math.max(7, 150 * z), 3); }
    for (const f of w.felder) { const s = w.systeme[f.sys], o = this.aufSchirm(s.x + f.x, s.y + f.y); flaeche('feld', f.id, o.x, o.y, f.r * z, 0); }
    for (const s of w.systeme) {
      const o = this.aufSchirm(s.x, s.y), d = Math.hypot(o.x - px, o.y - py);
      if (d > 5300 * z) continue;
      s.planeten.forEach((p, i) => { const q = this.aufSchirm(s.x + p.x, s.y + p.y); flaeche('planet', s.id + ':' + i, q.x, q.y, p.r * z, 2); });
      flaeche('stern', s.id, o.x, o.y, s.sonne.r * z, 1);
      if (z > 0.02) this.sim.geo[s.id].kanten.forEach((k, i) => { let m = 1e9; for (let j = 1; j < k.px.length; j++) { const a = this.aufSchirm(s.x + k.px[j - 1], s.y + k.py[j - 1]), b = this.aufSchirm(s.x + k.px[j], s.y + k.py[j]); m = Math.min(m, SF.streckenAbstand(px, py, a.x, a.y, b.x, b.y)); } if (m < Math.max(12, 60 * z)) l.push({ art: 'bahn', id: s.id + ':' + i, p: 24 + m }); });
      l.push({ art: 'system', id: s.id, p: 60 });
    }
    return l.sort((a, b) => a.p - b.p);
  }
  // Aktuelle Lage eines ausgewählten Dings: { sys, x, y, r } (r: Größe in Karteneinheiten), null wenn es nicht mehr da ist
  ortVon(a, alpha) {
    const w = this.w, sim = this.sim;
    if (!a) return null;
    switch (a.art) {
      case 'schiff': { const s = sim.sf.get(a.id); if (!s || s.tot) return null; const t = alpha === undefined ? 1 : alpha; return { sys: s.sys, x: s.px + (s.x - s.px) * t, y: s.py + (s.y - s.py) * t, r: D.SCHIFFE[s.typ].laenge / 2 }; }
      case 'station': { const s = sim.st.get(a.id); return s ? { sys: s.sys, x: s.x, y: s.y, r: 115 } : null; }
      case 'system': return { sys: a.id, x: 0, y: 0, r: 5000 };
      case 'stern': return { sys: a.id, x: 0, y: 0, r: w.systeme[a.id].sonne.r };
      case 'feld': { const f = sim.felder.get(a.id); return f ? { sys: f.sys, x: f.x, y: f.y, r: f.r } : null; }
      case 'tor': { const t = sim.tore.get(a.id); return { sys: t.sys, x: t.x, y: t.y, r: 165 }; }
      case 'planet': { const [s, i] = a.id.split(':').map(Number), p = w.systeme[s].planeten[i]; return { sys: s, x: p.x, y: p.y, r: p.r }; }
      case 'behaelter': { const b = w.behaelter.find(q => q.id === a.id); return b ? { sys: b.sys, x: b.x, y: b.y, r: 20 } : null; }
      case 'bahn': { const [s, i] = a.id.split(':').map(Number), k = sim.geo[s].kanten[i]; return { sys: s, x: k.px[10], y: k.py[10], r: 60 }; }
    }
    return null;
  }

  // ---------- Ein Bild zeichnen ----------
  // alpha: wie weit zwischen zwei Simulationsschritten, tempo: 0 = Pause, sonst 1, 3, 10
  zeichne(dt, alpha, tempo) {
    dt = Math.min(dt, 0.1); this.zeit += dt; this.uhr += dt * (tempo > 0 ? Math.min(2.4, 0.75 + tempo * 0.28) : 0.1); this.alpha = alpha;
    this.bewegeKamera(dt, alpha);
    const k = this.kam, z = k.z, { mx, my } = this;
    this.welt.scale.set(z); this.welt.position.set(mx - k.x * z, my - k.y * z);
    // Himmel: je Ebene etwas schneller
    const tief = 1 + 0.14 * Math.log(z / Z_MIN);
    const schieb = (s, f, sk) => { s.tileScale.set(sk); s.tilePosition.set(mx - k.x * f * sk, my - k.y * f * sk); };
    schieb(this.dunst, 0.0007, 2.6 * tief); this.sterne.forEach((s, i) => schieb(s, [0.0013, 0.0024, 0.0037][i], [0.9, 1, 1.15][i] * tief));
    this.sicht = { x0: k.x - mx / z, x1: k.x + (this.W - mx) / z, y0: k.y - my / z, y1: k.y + (this.H - my) / z };
    this.wunsch.length = 0;
    this.zeichneSysteme(z); this.zeichneVerbindungen(z); this.zeichneStationen(z, dt); this.zeichneKisten(z); this.zeichneSchiffe(z, alpha); this.zeichneEffekte(dt, z);
    this.zeichneAuswahl(z, alpha); this.zeichneNamen(dt);
    this.pulse.ende();
    this.app.renderer.render(this.app.stage);
  }

  zeichneSysteme(z) {
    const w = this.w, sim = this.sim, S = this.sicht, stufe = Math.round(Math.log2(z) * 2.5), galax = 1 - band(z, 0.013, 0.03);
    let gemalt = false;
    for (const R of this.sys) {
      const s = R.s, da = R.an = s.x > S.x0 - 5600 && s.x < S.x1 + 5600 && s.y > S.y0 - 5600 && s.y < S.y1 + 5600;
      R.nebel.visible = s.x > S.x0 - 11000 && s.x < S.x1 + 11000 && s.y > S.y0 - 11000 && s.y < S.y1 + 11000;
      // Die Fernsymbole hängen am Bildschirm, nicht am System: Wer sie nicht ausblendet, lässt sie beim Weiterfliegen stehen
      R.c.visible = R.gebiet.visible = da; for (const t of R.tore) t.fern.visible = false; for (const e of R.felder.values()) e.z.visible = false;
      if (!da) continue;
      const bes = s.besitzer >= 0 ? this.farbe(s.besitzer) : 0x5d6b82, ge = sim.gefahr ? sim.gefahr[s.id] : 0;
      const gt = this.ebenen.gefahr ? (ge < 0.6 ? SF.mische(0x35d07f, 0xffc93c, ge / 0.6) : SF.mische(0xffc93c, 0xff3b30, klemme((ge - 0.6) / 0.9, 0, 1))) : bes;
      R.gebiet.tint = gt; R.gebiet.alpha = this.ebenen.gefahr ? 0.12 + galax * 0.2 : (s.besitzer >= 0 ? 0.045 + galax * 0.17 : 0.012 + galax * 0.05);
      if (R.kranz) { const st = s.sturm > w.zeit ? 1.55 + Math.sin(this.uhr * 7) * 0.12 : 1; R.kranz.forEach((q, i) => { q.rotation = (i ? 2 - this.uhr * 0.021 : this.uhr * 0.016); q.scale.set(s.sonne.r * (i ? 4.1 : 5.2) / 256 * st * (1 + Math.sin(this.uhr * (0.9 + i * 0.5) + s.id) * 0.025)); }); R.flacker.alpha = st > 1 ? 1 : 0.55; }
      // Highways und Rand: Linien haben feste Breite am Bildschirm, deshalb je Zoomstufe neu
      const stoer = Object.keys(s.stoerung).join(), key = stufe + '|' + stoer + '|' + gt;
      if (R.stufe !== key) { R.stufe = key; this.zeichneBahnen(R, Math.pow(2, stufe / 2.5), gt, stoer); }
      // Planetenoberflächen nach und nach, höchstens eine je Bild
      if (!gemalt && z > 0.016) for (const e of R.planeten) if (!e.bild) {
        const t = SF.planetTextur(e.p); this.planetTex.push(t); e.bild = new PIXI.Sprite(t); e.bild.anchor.set(0.5); e.bild.scale.set(e.p.r * 2 / (t.width - 3)); e.bild.rotation = (e.p.saat % 100) / 100 - 0.5;
        e.c.addChildAt(e.bild, e.c.getChildIndex(e.flach) + 1); e.flach.visible = false; gemalt = true; break;
      }
      // Rohstofffelder
      if (z > 0.011) for (const f of w.felder) if (f.sys === s.id) {
        let e = R.felder.get(f.id);
        if (!e) { e = { f, c: R.feldE.addChild(SF.feldForm(f)) }; e.c.position.set(f.x, f.y); e.z = this.fernE.addChild(new PIXI.Sprite(SF.zeichenTextur(SF.symbolVon[f.gut]))); e.z.anchor.set(0.5); e.z.tint = SF.mische(G[f.gut].farbe, 0xffffff, 0.3); R.felder.set(f.id, e); }
        const voll = f.menge / f.max; e.c.schuebe.forEach((l, i) => { for (const q of l) q.visible = voll > i * 0.33 + 0.02; });
        if (f.gut === 'gas') e.c.rotation = this.uhr * 0.012; else e.c.alpha = 0.5 + 0.5 * voll;
        const o = this.aufSchirm(s.x + f.x, s.y + f.y), a = band(z, 0.013, 0.022) * (1 - band(z, 0.09, 0.16)) * 0.85;
        e.z.visible = a > 0.02; e.z.alpha = a; e.z.position.set(o.x, o.y); e.z.scale.set(13 / 64);
        if (z > 0.045) this.name('f' + f.id, G[f.gut].name, o.x, o.y + f.r * z * (f.gut === 'gas' ? 0.95 : 0.6) + 7, 10.5, SF.mische(G[f.gut].farbe, 0xffffff, 0.45), 2);
      }
      for (const [id, e] of R.felder) { const lebt = sim.felder.has(id); if (!lebt || z <= 0.011) { e.z.visible = false; if (!lebt) { e.c.destroy({ children: true }); e.z.destroy(); R.felder.delete(id); } } }
      R.feldE.visible = z > 0.011; if (R.guertel) R.guertel.alpha = 0.35 + 0.65 * band(z, 0.012, 0.03);
      // Tore
      const nah = band(z, 0.045, 0.08);
      for (const e of R.tore) {
        const o = this.aufSchirm(s.x + e.t.x, s.y + e.t.y); e.c.visible = nah > 0; e.c.alpha = nah; e.wirbel.rotation = this.uhr * 0.5; e.glut.alpha = 0.4 + 0.12 * Math.sin(this.uhr * 2 + e.t.id);
        e.fern.visible = nah < 1 && z > 0.0085; e.fern.alpha = 1 - nah; e.fern.position.set(o.x, o.y); e.fern.scale.set((6 + 9 * band(z, 0.009, 0.03)) / 64 * 1.5);
        if (z > 0.028) this.name('t' + e.t.id, '→ ' + w.systeme[e.t.zu].name, o.x, o.y + Math.max(12, 178 * z), 10.5, 0x9fe4ff, 3);
      }
      // Pulse auf den Highways: zeigen Richtung und Tempo
      if (z > 0.017) {
        const geo = sim.geo[s.id], ab = Math.max(620, 30 / z), P = { x: 0, y: 0, kurs: 0 }, a = band(z, 0.017, 0.03) * 0.8;
        geo.kanten.forEach((kn, i) => { if (s.stoerung[i]) return; const n = Math.max(1, Math.round(kn.len / ab)); for (const ri of [1, -1]) for (let j = 0; j < n; j++) { SF.bahnPunkt(kn, ((j / n * kn.len) + this.uhr * 430 + (ri > 0 ? 0 : 200)) % kn.len, ri, P); const o = this.aufSchirm(s.x + P.x, s.y + P.y); if (o.x < -20 || o.y < -20 || o.x > this.W + 20 || o.y > this.H + 20) continue; const q = this.pulse.nimm(); q.position.set(o.x, o.y); q.rotation = P.kurs; q.scale.set(klemme(300 * z, 9, 90) / 64, klemme(26 * z, 2.6, 12) / 16); q.tint = 0x9af2ff; q.alpha = a; q.blendMode = 'add'; } });
        s.planeten.forEach((p, i) => { if (z > 0.06) { const o = this.aufSchirm(s.x + p.x, s.y + p.y); this.name('p' + s.id + ':' + i, p.name, o.x, o.y + p.r * z + 9, 10, 0x8c9bb5, 1); } });
      }
      // Name des Systems
      const o = this.aufSchirm(s.x, s.y), A = D.SYSTEMARTEN[s.art];
      if (z < 0.05) {
        const y = o.y + (z < 0.02 ? 1 : -1) * (5000 * z + (z < 0.02 ? 9 : 14)), krieg = w.kriege.some(q => q.zielSys === s.id);
        this.name('s' + s.id, s.name.toUpperCase(), o.x, y, 12.5, SF.mische(bes, 0xffffff, 0.62), 9, true);
        const zeile = krieg ? 'Umkämpft' : s.sturm > w.zeit ? 'Sonnensturm' : A.name;
        if (z > 0.0068) this.name('sa' + s.id, zeile, o.x, y + 13, 10, krieg ? 0xff7a6a : s.sturm > w.zeit ? 0xffc35a : 0x8c9bb5, 4);
      }
    }
  }
  zeichneBahnen(R, z, rand, stoer) {
    const g = R.bahnG, s = R.s, geo = this.sim.geo[s.id], px = 1 / z; g.clear();
    g.circle(0, 0, 5000).stroke({ width: Math.max(1.2 * px, 6), color: rand, alpha: 0.42 });
    if (z < 0.011) return;
    const lanes = z > 0.03 ? [SF.SPUR, -SF.SPUR] : [0];
    // Kurven statt Geradenstücke, sonst wirken die Bahnen aus der Nähe eckig
    const zug = (k, ab) => {
      const n = k.px.length, X = [], Y = [];
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), w = Math.atan2(k.py[b] - k.py[a], k.px[b] - k.px[a]); X.push(k.px[i] - Math.sin(w) * ab); Y.push(k.py[i] + Math.cos(w) * ab); }
      g.moveTo(X[0], Y[0]); if (z < 0.05) { for (let i = 1; i < n; i++) g.lineTo(X[i], Y[i]); return; }
      for (let i = 1; i < n - 2; i++) g.quadraticCurveTo(X[i], Y[i], (X[i] + X[i + 1]) / 2, (Y[i] + Y[i + 1]) / 2);
      g.quadraticCurveTo(X[n - 2], Y[n - 2], X[n - 1], Y[n - 1]);
    };
    geo.kanten.forEach((k, i) => {
      const aus = s.stoerung[i], f = aus ? 0xff7a4a : 0x2fb9f0;
      for (const [b, m, a] of [[196, 11, 0.045], [160, 8.5, 0.05], [128, 6.5, 0.05], [98, 4.5, 0.06]]) { zug(k, 0); g.stroke({ width: Math.max(b, m * px), color: f, alpha: aus ? a * 0.55 : a, cap: 'butt', join: 'round' }); }
      for (const l of lanes) { zug(k, l); g.stroke({ width: Math.max(5, 1.15 * px), color: aus ? 0xff7a4a : 0x6fe0ff, alpha: aus ? 0.3 : 0.62, cap: 'round', join: 'round' }); }
    });
    if (z > 0.016) for (const kn of geo.knoten) { const r = Math.max(78, 4.2 * px); g.circle(kn.x, kn.y, r).fill({ color: 0x0a2233, alpha: 0.9 }).stroke({ width: Math.max(8, 1.4 * px), color: 0x8cecff, alpha: 0.9 }); }
  }
  zeichneVerbindungen(z) {
    const w = this.w, g = this.linienG, stufe = Math.round(Math.log2(z) * 3), px = 1 / Math.pow(2, stufe / 3);
    if (this.linienStufe !== stufe) {
      this.linienStufe = stufe; g.clear();
      for (const t of w.tore) { if (t.id > t.ziel) continue; const u = this.sim.tore.get(t.ziel), a = w.systeme[t.sys], b = w.systeme[u.sys]; g.moveTo(a.x + t.x, a.y + t.y).lineTo(b.x + u.x, b.y + u.y).stroke({ width: 5 * px, color: 0x3f7fc4, alpha: 0.16 }); g.moveTo(a.x + t.x, a.y + t.y).lineTo(b.x + u.x, b.y + u.y).stroke({ width: 1.3 * px, color: 0x79b4ee, alpha: 0.6 }); }
    }
    g.alpha = 1 - 0.65 * band(z, 0.05, 0.2);
    // Handelswege: wer regelmäßig was wohin bringt
    const G2 = this.routenG, an = this.ebenen.routen, key = an ? stufe + '|' + Math.floor(this.zeit / 3) + '|' + (this.route || '') : 'aus';
    if (this.routenStufe !== key) {
      this.routenStufe = key; G2.clear(); this.boegen = [];
      if (an) {
        const l = Object.values(w.fluesse).filter(f => f.z >= 2 && this.sim.st.has(f.a) && this.sim.st.has(f.b) && (!this.route || f.f === this.route)).sort((a, b) => b.n * G[b.g].preis - a.n * G[a.g].preis).slice(0, 70);
        for (const f of l) {
          const a = this.global(this.sim.st.get(f.a)), b = this.global(this.sim.st.get(f.b)), dx = b.x - a.x, dy = b.y - a.y, cx = (a.x + b.x) / 2 - dy * 0.16, cy = (a.y + b.y) / 2 + dx * 0.16, st = klemme(Math.sqrt(f.n) / 7, 1, 4.5), fa = f.f === w.spieler ? this.farbe(w.spieler) : G[f.g].farbe;
          G2.moveTo(a.x, a.y).quadraticCurveTo(cx, cy, b.x, b.y).stroke({ width: st * px, color: fa, alpha: f.f === w.spieler ? 0.8 : 0.4 }); this.boegen.push([a, { x: cx, y: cy }, b, fa]);
        }
      }
    }
    if (an) for (const [a, c, b, fa] of this.boegen) { const t = (this.uhr * 0.16 + (a.x % 97) / 97) % 1, u = 1 - t, x = u * u * a.x + 2 * u * t * c.x + t * t * b.x, y = u * u * a.y + 2 * u * t * c.y + t * t * b.y, o = this.aufSchirm(x, y), q = this.pulse.nimm(); q.position.set(o.x, o.y); q.rotation = Math.atan2(2 * u * (c.y - a.y) + 2 * t * (b.y - c.y), 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x)); q.scale.set(16 / 64, 5 / 16); q.tint = fa; q.alpha = 1; q.blendMode = 'add'; }
  }

  // ---------- Stationen ----------
  zeichneStationen(z, dt) {
    const w = this.w, sim = this.sim, sp = w.spieler, bg = this.balkenG; bg.clear();
    const klein = 0.5 + 0.5 * band(z, 0.014, 0.034), a0 = band(z, 0.0118, 0.0155), nahA = band(z, 0.1, 0.165), hoch = band(z, 0.1, 0.17);
    for (const st of w.stationen) {
      let e = this.stationen.get(st.id);
      if (!e) { e = { st, sicht: false, plakette: this.platE.addChild(new PIXI.Container()) }; e.form = e.plakette.addChild(new PIXI.Sprite(T.form.kreis)); e.zeichen = e.plakette.addChild(new PIXI.Sprite(SF.zeichenTextur(SF.symbolVon[st.typ]))); e.form.anchor.set(0.5); e.zeichen.anchor.set(0.5); e.zeichen.scale.set(50 / 64); this.stationen.set(st.id, e); }
      e.st = st;
      const R = this.sys[st.sys], s = R.s, o = this.aufSchirm(s.x + st.x, s.y + st.y), eigen = st.firma === sp;
      e.sx = o.x; e.sy = e.py = o.y;
      e.sicht = R.an && a0 > 0.03 && o.x > -160 * z - 30 && o.y > -160 * z - 30 && o.x < this.W + 160 * z + 30 && o.y < this.H + 160 * z + 30 && (st.typ !== 'nest' || st.entdeckt || eigen);
      e.plakette.visible = e.sicht;
      if (!e.sicht) { if (e.nah) e.nah.visible = false; continue; }
      const fa = this.farbe(st.firma), um = SF.stationsUmriss[st.typ];
      if (e.stand !== st.firma + um) { e.stand = st.firma + um; e.form.texture = (eigen ? T.formVoll : T.form)[um]; e.form.tint = eigen ? fa : SF.mische(fa, 0xffffff, 0.12); e.zeichen.tint = eigen ? 0x0b1220 : SF.mische(fa, 0xffffff, 0.72); if (e.farbe) e.farbe.tint = fa; }
      const gr = (eigen ? 29 : 25) * klein * (1 - 0.2 * hoch); e.gr = gr;
      e.plakette.scale.set(gr / 96); e.plakette.alpha = a0 * (st.bau && !st.bau.ausbau ? 0.6 : 1); e.py = o.y - hoch * (128 * z + 4); e.plakette.position.set(o.x, e.py);
      // Der Bau selbst, sobald man nah genug ist
      if (nahA > 0) {
        if (!e.nah) {
          const f = SF.stationsForm(st.typ); e.nah = R.statE.addChild(new PIXI.Container()); e.huelle = e.nah.addChild(new PIXI.Graphics(f.huelle)); e.farbe = e.nah.addChild(new PIXI.Graphics(f.farbe)); e.farbe.tint = fa;
          e.nah.rotation = st.typ === 'habitat' || st.typ === 'handel' ? 0 : ((st.id * 37) % 100) / 100 * 0.6 - 0.3;
          e.licht = f.licht.map(([x, y, c]) => { const q = e.nah.addChild(new PIXI.Sprite(T.punkt)); q.anchor.set(0.5); q.position.set(x, y); q.tint = c; q.blendMode = 'add'; q.scale.set(0.42); return q; });
        }
        const im = st.bau && !st.bau.ausbau; e.nah.visible = true; e.nah.position.set(st.x, st.y); e.nah.scale.set((1 + (st.stufe - 1) * 0.16) * 0.95); e.nah.alpha = nahA * (im ? 0.3 + 0.4 * (st.bau.da || 0) : 1);
        if (st.typ === 'habitat' || st.typ === 'handel' || st.typ === 'maschinen') e.nah.rotation = this.uhr * (st.typ === 'handel' ? 0.02 : 0.035);
        e.licht.forEach((q, i) => { q.alpha = im || st.streik > w.zeit ? 0 : Math.pow(0.5 + 0.5 * Math.sin(this.zeit * 2.2 + st.id + i * 2.1), 3) * 0.95; });
      } else if (e.nah) e.nah.visible = false;
      // Bau, Schaden, Eroberung als Bogen um die Plakette
      const px = e.plakette.position.x, py = e.plakette.position.y, bogen = (t, f, r) => { const a = -Math.PI / 2; bg.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r).arc(px, py, r, a, a + TAU * klemme(t, 0.001, 0.999)).stroke({ width: 2.4, color: f, alpha: 0.95 }); }, H = D.STATIONEN[st.typ];
      if (z > 0.02) {
        if (st.bau) { const t = st.bau.da < 0.995 ? st.bau.da * 0.5 : 0.5 + 0.5 * (1 - st.bau.rest / st.bau.dauer); bg.circle(px, py, gr * 0.5 + 5).stroke({ width: 2.4, color: 0xffffff, alpha: 0.12 }); bogen(t, 0xffd23f, gr * 0.5 + 5); }
        else if (w.zeit - (st.treffer || -99) < 25 || st.huelle < H.huelle * 0.9) { if (st.schild > 1) bogen(st.schild / H.schild, 0x6fd6ff, gr * 0.5 + 8); bogen(st.huelle / H.huelle, st.huelle < H.huelle * 0.35 ? 0xff4a3a : 0x8fe07a, gr * 0.5 + 5); }
        const zeichen = st.verkauf ? ['muenze', 0xffd23f] : st.seuche > w.zeit ? ['kreuz', 0xff6f91] : st.streik > w.zeit || st.plage > w.zeit ? ['ausruf', 0xffa23c] : w.auftraege.some(a => a.st === st.id) ? ['stern', 0x7fe6ff] : eigen && st.not ? ['ausruf', 0xffa23c] : null;
        if (zeichen) { if (!e.status) { e.status = e.plakette.addChild(new PIXI.Sprite()); e.status.anchor.set(0.5); e.status.position.set(46, -44); e.status.scale.set(44 / 64); } e.status.texture = SF.zeichenTextur(zeichen[0]); e.status.tint = zeichen[1]; }
        if (e.status) e.status.visible = !!zeichen;
      } else if (e.status) e.status.visible = false;
      if (this.zielFilter && this.zielFilter('station', st)) bg.circle(o.x, o.y, gr * 0.5 + 9 + Math.sin(this.zeit * 4) * 1.5).stroke({ width: 2, color: 0x9dffb0, alpha: 0.9 });
      const gewaehlt = this.auswahl && this.auswahl.art === 'station' && this.auswahl.id === st.id;
      if (z > 0.052 || ((eigen || gewaehlt) && z > 0.026)) this.name('b' + st.id, st.name, o.x, o.y + Math.max(gr * 0.5 + 8, 132 * z + 4), gewaehlt ? 12 : 11, eigen ? SF.mische(fa, 0xffffff, 0.35) : 0xc3d0e6, gewaehlt ? 20 : eigen ? 8 : 5);
    }
    if (this.stationen.size > w.stationen.length) for (const [id, e] of this.stationen) if (!sim.st.has(id)) { e.plakette.destroy({ children: true }); if (e.nah) e.nah.destroy({ children: true }); this.stationen.delete(id); }
  }

  zeichneKisten(z) {
    if (z > 0.014) for (const b of this.w.behaelter) {
      const s = this.w.systeme[b.sys]; if (!this.sys[b.sys].an) continue;
      const o = this.aufSchirm(s.x + b.x, s.y + b.y), q = this.kisten.nimm(), f = 0.75 + 0.25 * Math.sin(this.zeit * 3 + b.id);
      q.position.set(o.x, o.y); q.scale.set(Math.max(9, 30 * z) / 48 * (0.7 + 0.3 * band(z, 0.014, 0.03))); q.tint = SF.mische(G[b.gut].farbe, 0xffffff, 0.15); q.alpha = f; q.rotation = b.id % 7 + this.uhr * 0.2;
    }
    this.kisten.ende();
  }

  // ---------- Schiffe ----------
  zeichneSchiffe(z, alpha) {
    const w = this.w, sim = this.sim, sp = w.spieler, bg = this.balkenG, W = this.W, H = this.H, nahZ = z >= 0.115, dockZ = z >= 0.27, fern = 0.5 + 0.5 * band(z, 0.006, 0.032);
    this.runde = (this.runde || 0) + 1;
    for (const s of w.schiffe) {
      let e = this.schiffe.get(s.id);
      const R = this.sys[s.sys], eigen = s.firma === sp;
      if (e) e.runde = this.runde;
      let dock = s.dock ? sim.st.get(s.dock) : null;
      const zeige = R.an && !s.tot && !(dock && !eigen && !dockZ) && !(dock && dock.typ === 'nest' && !dock.entdeckt && !eigen);
      if (!zeige) { if (e && e.sicht) { e.sicht = false; e.marke.visible = e.spur.visible = false; if (e.nah) e.nah.visible = false; if (e.hof) e.hof.visible = false; } continue; }
      const gx = R.s.x + s.px + (s.x - s.px) * alpha, gy = R.s.y + s.py + (s.y - s.py) * alpha;
      let sx = (gx - this.kam.x) * z + this.mx, sy = (gy - this.kam.y) * z + this.my;
      if (sx < -60 || sy < -60 || sx > W + 60 || sy > H + 60) { if (e && e.sicht) { e.sicht = false; e.marke.visible = e.spur.visible = false; if (e.nah) e.nah.visible = false; if (e.hof) e.hof.visible = false; } continue; }
      const TT = D.SCHIFFE[s.typ];
      if (!e) {
        e = { s, runde: this.runde, spur: this.spurE.addChild(new PIXI.Sprite(T.spur)), marke: this.schiffE.addChild(new PIXI.Sprite(T.marke[TT.rolle])) }; e.marke.anchor.set(0.5); e.spur.anchor.set(1, 0.5); e.spur.blendMode = 'add'; this.schiffe.set(s.id, e);
      }
      if (e.stand !== s.firma) { e.stand = s.firma; const f = e.f = this.farbe(s.firma); e.marke.texture = (eigen ? T.markeEigen : T.marke)[TT.rolle]; e.marke.tint = eigen ? f : SF.mische(f, 0xffffff, 0.16); e.spur.tint = SF.mische(f, 0xffffff, 0.35); if (e.nah) { e.nah.destroy({ children: true }); e.nah = null; } if (e.hof) { e.hof.destroy(); e.hof = null; } }
      e.sicht = true;
      const kurs = s.pk === undefined ? s.kurs : s.pk + SF.normWinkel(s.kurs - s.pk) * alpha;
      // Eigene Schiffe am Dock liegen aus der Ferne sichtbar um die Plakette
      if (dock && !dockZ) { const t = this.stationen.get(s.dock); if (t && t.sicht) { const n = (s.id * 2.399) % TAU; sx = t.sx + Math.cos(n) * (t.gr * 0.5 + 9); sy = t.py + Math.sin(n) * (t.gr * 0.5 + 9); } }
      e.sx = sx; e.sy = sy;
      let gr;
      if (nahZ && !(dock && !dockZ)) {
        gr = Math.max(TT.laenge * z, NAH[s.typ]); e.marke.visible = false;
        if (!e.nah) {
          const F = SF.rumpfForm(s.typ), c = e.nah = this.schiffE.addChild(new PIXI.Container());
          c.addChild(new PIXI.Graphics(F.huelle)).tint = SF.mische(0xffffff, e.f, 0.16); if (F.ladung) e.ladung = c.addChild(new PIXI.Graphics(F.ladung)); else e.ladung = null; c.addChild(new PIXI.Graphics(F.farbe)).tint = e.f;
          if (eigen) { e.hof = this.spurE.addChild(new PIXI.Sprite(T.ringweich)); e.hof.anchor.set(0.5); e.hof.tint = e.f; e.hof.alpha = 0.34; }
          e.last = -1;
        }
        e.nah.visible = true; e.nah.position.set(sx, sy); e.nah.rotation = kurs; e.nah.scale.set(gr / 100);
        if (e.ladung) { let v = null; for (const g in s.ladung) if (s.ladung[g] >= 1 && (!v || s.ladung[g] > s.ladung[v])) v = g; if (e.last !== v) { e.last = v; e.ladung.tint = v ? SF.mische(G[v].farbe, 0x20283a, 0.18) : 0x39465c; } }
        if (e.hof) { e.hof.visible = true; e.hof.position.set(sx, sy); e.hof.scale.set(gr * 1.9 / 128); }
      } else {
        gr = Math.max(FERN[s.typ] * fern, eigen ? 11 : 0) * (z < 0.0095 && !eigen ? 0.62 : 1); if (e.nah) e.nah.visible = false; if (e.hof) e.hof.visible = false;
        e.marke.visible = true; e.marke.position.set(sx, sy); e.marke.rotation = kurs; e.marke.scale.set(gr / 52); e.marke.alpha = z < 0.009 && !eigen ? 0.75 : 1;
      }
      e.gr = gr;
      const v = dock ? 0 : s.v;
      if (v > 14 && z > 0.0135) { const l = klemme(v * z * (s.bahn ? 0.75 : 0.6), nahZ ? gr * 0.45 : 5, nahZ ? 170 : 46); e.spur.visible = true; e.spur.position.set(sx - Math.cos(kurs) * gr * 0.4, sy - Math.sin(kurs) * gr * 0.4); e.spur.rotation = kurs; e.spur.scale.set(l / 128, (nahZ ? Math.max(4, gr * 0.2) : 3.4) / 16); e.spur.alpha = nahZ ? 0.85 : 0.6; } else e.spur.visible = false;
      if ((nahZ || (eigen && z > 0.045)) && !(dock && !dockZ) && (w.zeit - (s.treffer || -99) < 12 || (eigen && s.huelle < TT.huelle * 0.98))) { const b = Math.max(16, gr), y = sy - gr * 0.5 - 7; bg.rect(sx - b / 2, y, b, 2.6).fill({ color: 0x000000, alpha: 0.6 }); bg.rect(sx - b / 2, y, b * klemme(s.huelle / TT.huelle, 0, 1), 2.6).fill({ color: s.huelle < TT.huelle * 0.4 ? 0xff4a3a : 0x8fe07a }); if (s.schild > 1) bg.rect(sx - b / 2, y - 3.4, b * s.schild / TT.schild, 2).fill({ color: 0x6fd6ff }); }
      const gewaehlt = this.auswahl && this.auswahl.art === 'schiff' && this.auswahl.id === s.id;
      if (gewaehlt || (eigen && !dock && z > 0.024) || (eigen && z > 0.115) || (z > 0.42 && !dock)) this.name('v' + s.id, s.name, sx, sy + gr * 0.5 + 9, gewaehlt ? 12 : eigen ? 11 : 10, eigen ? SF.mische(e.f, 0xffffff, 0.4) : gewaehlt ? 0xffffff : 0x9fb0cc, gewaehlt ? 21 : eigen ? 7 : 1.5);
      if (this.zielFilter && this.zielFilter('schiff', s)) bg.circle(sx, sy, gr * 0.5 + 8 + Math.sin(this.zeit * 4) * 1.5).stroke({ width: 1.8, color: 0x9dffb0, alpha: 0.9 });
    }
    if (this.runde % 30 === 0) for (const [id, e] of this.schiffe) if (!sim.sf.has(id)) { e.marke.destroy(); e.spur.destroy(); if (e.nah) e.nah.destroy({ children: true }); if (e.hof) e.hof.destroy(); this.schiffe.delete(id); }
  }

  // ---------- Effekte ----------
  // gr: Größe in Karteneinheiten [Anfang, Ende], min: mindestens so viele Bildpunkte
  teil(tex, x, y, o) {
    if (this.teile.length > 260) return null;
    const s = this.fxE.addChild(new PIXI.Sprite(tex)); s.anchor.set(o.anker === undefined ? 0.5 : o.anker, 0.5); s.tint = o.tint === undefined ? 0xffffff : o.tint; s.blendMode = 'add'; s.rotation = o.dreh || 0; s.visible = false;
    const t = Object.assign({ s, x, y, t: -(o.warte || 0), dauer: 0.5, gr: [50, 50], min: 0, alpha: [1, 0], vx: 0, vy: 0, breit: 1 }, o); this.teile.push(t); return t;
  }
  zeichneEffekte(dt, z) {
    const sim = this.sim, fx = sim.fx, sy = this.w.systeme, r = Math.random;
    if (fx.length) {
      for (const f of fx) {
        const S = sy[f.sys];
        if (f.art === 'sprung') {
          const fa = SF.mische(this.farbe(f.firma), 0xffffff, 0.4), B = sy[f.sys2];
          if (this.sys[f.sys].an) this.teil(T.glut, S.x + f.x, S.y + f.y, { gr: [200, 900], min: 16, dauer: 0.5, tint: 0x9feaff, alpha: [0.95, 0] });
          if (this.sys[f.sys2].an) this.teil(T.glut, B.x + f.x2, B.y + f.y2, { gr: [900, 250], min: 16, dauer: 0.55, warte: 0.18, tint: 0x9feaff, alpha: [0.95, 0] });
          if (z < 0.06) this.teil(T.puls, S.x + f.x, S.y + f.y, { zu: [B.x + f.x2, B.y + f.y2], dreh: Math.atan2(B.y + f.y2 - S.y - f.y, B.x + f.x2 - S.x - f.x), min: 18, gr: [0, 0], breit: 0.24, dauer: 0.6, tint: fa, alpha: [1, 0.7] });
          continue;
        }
        if (!this.sys[f.sys].an) continue;
        const x = S.x + f.x, y = S.y + f.y;
        if (f.art === 'schuss') {
          if (z < 0.013 || this.teile.length > 170) continue;
          const fa = this.w.firmen[f.firma].art === 'piraten' ? 0xff5a46 : SF.mische(this.farbe(f.firma), 0xffffff, 0.3), da = f.trifft ? 14 : 70, x2 = S.x + f.x2 + (r() - 0.5) * da, y2 = S.y + f.y2 + (r() - 0.5) * da;
          this.teil(T.strahl, x, y, { bis: [x2, y2], dick: klemme(2 + Math.sqrt(f.stark) * 0.42, 2.6, 7), dauer: 0.13 + Math.min(0.12, f.stark / 900), tint: fa, alpha: [1, 0], anker: 0 });
          if (f.trifft) { const o = sim.sf.get(f.auf) || sim.st.get(f.auf), sch = o && o.schild > 0; this.teil(sch ? T.ringweich : T.punkt, x2, y2, { gr: sch ? [50, 95] : [26, 60], min: sch ? 9 : 7, dauer: 0.28, tint: sch ? 0x7fdcff : 0xffb060, alpha: [0.9, 0] }); }
        } else if (f.art === 'explosion') {
          const g = f.gross, gross = g > 200;
          for (let k = 0; k < (gross ? 5 : 1); k++) {
            const ab = gross ? g * 0.4 : 0, ex = x + (r() - 0.5) * ab, ey = y + (r() - 0.5) * ab, wa = k * 0.16;
            this.teil(T.glut, ex, ey, { gr: [g * 3, g * 7], min: 30, dauer: 0.4, warte: wa, alpha: [1, 0] }); this.teil(T.punkt, ex, ey, { gr: [g, g * 2.6], min: 14, dauer: 0.75, warte: wa, tint: 0xff9a3c, alpha: [1, 0] });
            for (let i = 0; i < 9; i++) { const wi = r() * TAU, v = g * (1.2 + r() * 3.4); this.teil(T.puls, ex, ey, { vx: Math.cos(wi) * v, vy: Math.sin(wi) * v, dreh: wi, gr: [g * 0.6, g * 0.15], min: 5, breit: 0.3, dauer: 0.5 + r() * 0.6, warte: wa, tint: i % 2 ? 0xffc46a : 0xff7a3c, alpha: [1, 0] }); }
          }
          this.teil(T.ringweich, x, y, { gr: [g, g * 6.5], min: 22, dauer: 0.85, tint: 0xffd9a0, alpha: [0.8, 0] });
        } else if (f.art === 'abwurf') { for (let i = 0; i < 6; i++) { const wi = r() * TAU; this.teil(T.punkt, x, y, { vx: Math.cos(wi) * 120, vy: Math.sin(wi) * 120, gr: [18, 8], min: 4, dauer: 0.7, tint: 0xffe08a }); } }
        else if (f.art === 'reparatur') { if (z > 0.09) for (let i = 0; i < 4; i++) this.teil(T.punkt, x + (r() - 0.5) * 50, y + (r() - 0.5) * 50, { gr: [16, 5], min: 5, dauer: 0.4, warte: i * 0.22, tint: 0xbfe8ff }); }
        else if (f.art === 'geld') { if (z > 0.02 && !(this.geldAb > this.zeit)) { this.geldAb = this.zeit + 0.35; this.schwebe('+' + f.n.toLocaleString('de-DE'), x, y, 0x9dffb0); } }
        else if (f.art === 'bau') { this.teil(T.ringweich, x, y, { gr: [120, 900], min: 40, dauer: 1.1, tint: 0xffe08a, alpha: [1, 0] }); this.teil(T.glut, x, y, { gr: [500, 1200], min: 50, dauer: 0.9, tint: 0xffe9b0, alpha: [0.8, 0] }); }
      }
      fx.length = 0;
    }
    const l = this.teile;
    for (let i = l.length - 1; i >= 0; i--) {
      const t = l[i]; t.t += dt;
      if (t.t < 0) continue;
      const u = t.t / t.dauer; if (u >= 1) { t.s.destroy(); l[i] = l[l.length - 1]; l.pop(); continue; }
      const s = t.s; let x = t.x + t.vx * t.t, y = t.y + t.vy * t.t; if (t.zu) { x = t.x + (t.zu[0] - t.x) * u; y = t.y + (t.zu[1] - t.y) * u; }
      const px = (x - this.kam.x) * z + this.mx, py = (y - this.kam.y) * z + this.my; s.visible = true; s.position.set(px, py + (t.steigt ? -t.steigt * u : 0)); s.alpha = t.alpha[0] + (t.alpha[1] - t.alpha[0]) * u;
      if (t.text) continue;
      if (t.bis) { const qx = (t.bis[0] - this.kam.x) * z + this.mx - px, qy = (t.bis[1] - this.kam.y) * z + this.my - py; s.rotation = Math.atan2(qy, qx); s.scale.set(Math.hypot(qx, qy) / 16, t.dick * (0.75 + Math.min(1, z * 1.6)) / 32 * 2.2); }
      else { const g = Math.max(t.min, (t.gr[0] + (t.gr[1] - t.gr[0]) * u) * z) / s.texture.width; s.scale.set(g, g * t.breit * (t.breit < 1 ? s.texture.width / s.texture.height : 1)); }
    }
    // Alarm: rote Kreise, wo eigene Schiffe oder Stationen angegriffen werden
    this.alarme = this.alarme.filter(a => a.bis > this.zeit);
    for (const a of this.alarme) { const g = this.global(a), o = this.aufSchirm(g.x, g.y), u = (this.zeit * 0.9) % 1; this.balkenG.circle(o.x, o.y, 9 + u * 30).stroke({ width: 2.6, color: 0xff4a3a, alpha: 1 - u }); this.balkenG.circle(o.x, o.y, 9 + ((u + 0.5) % 1) * 30).stroke({ width: 2, color: 0xff4a3a, alpha: 1 - (u + 0.5) % 1 }); }
  }
  schwebe(text, x, y, farbe) {
    const s = new PIXI.Text({ text, style: { fontFamily: SCHRIFT, fontSize: 13, fontWeight: '700', fill: farbe, stroke: { color: 0x04060c, width: 3 } }, resolution: this.app.renderer.resolution });
    s.anchor.set(0.5, 1.4); this.fxE.addChild(s); this.teile.push({ s, x, y, t: 0, dauer: 1.5, alpha: [1.6, 0], vx: 0, vy: 0, steigt: 34, text: true });
  }
  alarm(sys, x, y) { this.alarme.push({ sys, x: x || 0, y: y || 0, bis: this.zeit + 6 }); if (this.alarme.length > 5) this.alarme.shift(); }

  // ---------- Auswahl, Weg, Bauplatz ----------
  // Weg eines Schiffs durch alle Systeme: Punkte in Weltkoordinaten, daraus Linie und laufende Pulse
  wegPunkte(s) {
    const sim = this.sim, w = this.w, v = D.SCHIFFE[s.typ].v, aus = [], pt = (sys, x, y, art) => { const S = w.systeme[sys]; aus.push([S.x + x, S.y + y, art]); };
    let sys = s.sys, x = s.x, y = s.y; pt(sys, x, y, 0);
    const beine = (l, bp) => { l.forEach((b, i) => { if (b[0] === 'p') { x = b[1]; y = b[2]; pt(sys, x, y, 0); } else if (b[0] === 'b') { const k = sim.geo[sys].kanten[b[1]], P = {}; for (let j = 0; j <= 12; j++) { const d = j / 12 * k.len; if (i === 0 && bp && d < bp) continue; SF.bahnPunkt(k, d, b[2], P, 0); x = P.x; y = P.y; pt(sys, x, y, 1); } } else if (b[0] === 't') { const t = sim.tore.get(b[1]), u = sim.tore.get(t.ziel); pt(sys, t.x, t.y, 0); sys = u.sys; x = u.x; y = u.y; pt(sys, x, y, 2); } }); };
    const zu = z => { for (let i = 0; i < 14; i++) { if (sys === z.sys) { beine(SF.wegImSystem(w.systeme[sys], sim.geo[sys], x, y, z.x, z.y, v)); return; } const t = sim.naechstesTor(sys, x, y, z.sys, v, true); if (!t) return; beine(SF.wegImSystem(w.systeme[sys], sim.geo[sys], x, y, t.x, t.y, v).concat([['t', t.id]])); } };
    const ziele = [];
    if (s.ziel) { if (s.weg) beine(s.weg, s.bp); zu(s.ziel); ziele.push(this.global(s.ziel)); }
    let n = 0; for (const p of s.plan) { let o = null; if (p[0] === 'zu') o = sim.st.get(p[1]); else if (p[0] === 'feld') { const f = sim.felder.get(p[1]); o = f && { sys: f.sys, x: p[2], y: p[3] }; } else if (p[0] === 'ort') o = { sys: p[1], x: p[2], y: p[3] }; else if (p[0] === 'bergen') o = w.behaelter.find(b => b.id === p[1]); if (!o || (sys === o.sys && Math.hypot(o.x - x, o.y - y) < 170)) continue; zu(o); ziele.push(this.global(o)); if (++n > 3) break; }
    return { aus, ziele };
  }
  zeichneAuswahl(z, alpha) {
    const g = this.wahlG, wg = this.wegG; g.clear(); wg.clear();
    const a = this.auswahl, o = a && this.ortVon(a, alpha);
    if (o) {
      const p = this.global(o), q = this.aufSchirm(p.x, p.y);
      let r = o.r * z;
      if (a.art === 'schiff') { const e = this.schiffe.get(a.id); if (e && e.sicht) { q.x = e.sx; q.y = e.sy; r = e.gr * 0.55; } else r = 6; r += 7; }
      else if (a.art === 'station') { const e = this.stationen.get(a.id); r = z > 0.09 ? r + 6 : (e && e.gr ? e.gr * 0.5 : 10) + 7; }
      else if (a.art === 'system') r += 5; else r = Math.max(13, r + 8);
      const w0 = this.zeit * (a.art === 'system' ? 0.12 : 0.7);
      for (let i = 0; i < 4; i++) { const w = w0 + i * TAU / 4; g.moveTo(q.x + Math.cos(w) * r, q.y + Math.sin(w) * r).arc(q.x, q.y, r, w, w + 0.95); }
      g.stroke({ width: 2, color: 0xffffff, alpha: 0.95, cap: 'round' });
      if (a.art === 'schiff') {
        const s = this.sim.sf.get(a.id);
        if (!this.weg || this.weg.id !== a.id || this.zeit > this.weg.neu) this.weg = Object.assign({ id: a.id, neu: this.zeit + 0.35 }, s.folgt ? { aus: [], ziele: [] } : this.wegPunkte(s));
        const l = this.weg.aus, f = SF.mische(this.farbe(s.firma), 0xffffff, 0.35);
        if (l.length > 1) {
          let lang = 0; const sch = l.map(([x, y]) => this.aufSchirm(x, y)); sch[0] = { x: q.x, y: q.y };
          sch.forEach((u, i) => { if (i) wg.lineTo(u.x, u.y); else wg.moveTo(u.x, u.y); }); wg.stroke({ width: 5, color: 0x04060c, alpha: 0.55, join: 'round' });
          sch.forEach((u, i) => { if (i) wg.lineTo(u.x, u.y); else wg.moveTo(u.x, u.y); }); wg.stroke({ width: 1.8, color: f, alpha: 0.75, join: 'round' });
          const teil = sch.map((u, i) => i ? (lang += Math.hypot(u.x - sch[i - 1].x, u.y - sch[i - 1].y)) : 0), ab = Math.max(34, lang / 26); let j = 1;
          for (let d = (this.zeit * 46) % ab; d < lang; d += ab) { while (j < teil.length - 1 && teil[j] < d) j++; const u = sch[j - 1], v = sch[j], t = klemme((d - teil[j - 1]) / (teil[j] - teil[j - 1] || 1), 0, 1), k = this.pulse.nimm(); k.position.set(u.x + (v.x - u.x) * t, u.y + (v.y - u.y) * t); k.rotation = Math.atan2(v.y - u.y, v.x - u.x); k.scale.set(15 / 64, 6 / 16); k.tint = 0xffffff; k.alpha = 0.95; k.blendMode = 'add'; }
          for (const u of this.weg.ziele) { const v = this.aufSchirm(u.x, u.y); wg.circle(v.x, v.y, 4).fill({ color: f }).stroke({ width: 2, color: 0x04060c, alpha: 0.8 }); }
        }
      }
    }
    // Bauplatz: Wo geht es, wo nicht?
    const b = this.bauplan;
    if (b) {
      const s = this.w.systeme[b.sys], M = this.aufSchirm(s.x, s.y);
      if (!this.bauBild || this.bauBild.typ !== b.typ) { if (this.bauBild) this.bauBild.destroy({ children: true }); const f = SF.stationsForm(b.typ), c = this.bauBild = this.fxE.addChild(new PIXI.Container()); c.typ = b.typ; c.addChild(new PIXI.Graphics(f.huelle)); c.addChild(new PIXI.Graphics(f.farbe)).tint = this.farbe(this.w.spieler); }
      wg.circle(M.x, M.y, 4600 * z).stroke({ width: 1.5, color: 0x9dffb0, alpha: 0.5 });
      for (const h of SF.bauHindernisse(this.w, b.sys)) wg.circle(M.x + h.x * z, M.y + h.y * z, (h.r + 200) * z).fill({ color: 0xff4a3a, alpha: 0.1 });
      for (const k of this.sim.geo[b.sys].kanten) { for (let i = 0; i < k.px.length; i++) i ? wg.lineTo(M.x + k.px[i] * z, M.y + k.py[i] * z) : wg.moveTo(M.x + k.px[i] * z, M.y + k.py[i] * z); wg.stroke({ width: 420 * z, color: 0xff4a3a, alpha: 0.1, cap: 'round', join: 'round' }); }
      const p = { x: M.x + b.x * z, y: M.y + b.y * z }, f = b.grund ? 0xff5a4a : 0x9dffb0, gr = Math.max(34, 220 * z);
      this.bauBild.visible = true; this.bauBild.position.set(p.x, p.y); this.bauBild.scale.set(gr / 220); this.bauBild.alpha = 0.72 + 0.12 * Math.sin(this.zeit * 4);
      g.circle(p.x, p.y, gr * 0.62 + 4).stroke({ width: 2.4, color: f, alpha: 0.95 });
    } else if (this.bauBild) { this.bauBild.destroy({ children: true }); this.bauBild = null; }
    if (this.zielOrt) { const p = this.global(this.zielOrt), q = this.aufSchirm(p.x, p.y), r = 10 + Math.sin(this.zeit * 5) * 2; g.circle(q.x, q.y, r).stroke({ width: 2, color: 0x9dffb0, alpha: 0.9 }); g.circle(q.x, q.y, 2.5).fill({ color: 0x9dffb0 }); }
  }

  // ---------- Namen ----------
  // Wer wichtiger ist, bekommt den Platz; was sich überdecken würde, bleibt weg und erscheint beim Heranzoomen
  name(id, text, x, y, gr, farbe, vorrang, fett) { if (x > -90 && y > -20 && x < this.W + 90 && y < this.H + 20) this.wunsch.push({ id, text, x, y, gr, farbe, p: vorrang + (this.namen.has(id) ? 0.6 : 0), fett }); }
  breite(text, gr, fett) { const k = text + '|' + gr + (fett ? 'f' : ''); let b = this.breiten.get(k); if (b === undefined) { this.mess.font = (fett ? '600 ' : '500 ') + gr + 'px ' + SCHRIFT; b = this.mess.measureText(text).width * (fett ? 1.1 : 1); if (this.breiten.size > 1500) this.breiten.clear(); this.breiten.set(k, b); } return b; }
  zeichneNamen(dt) {
    const l = this.wunsch.sort((a, b) => b.p - a.p), belegt = []; let neu = 0;
    for (const e of this.namen.values()) e.soll = 0;
    for (const n of l) {
      const b = this.breite(n.text, n.gr, n.fett) / 2 + 3, h = n.gr * 0.62, r = [n.x - b, n.y - h, n.x + b, n.y + h];
      if (belegt.length > 70 || belegt.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
      belegt.push(r);
      let e = this.namen.get(n.id);
      if (e && (e.text !== n.text || e.gr !== n.gr)) { e.t.destroy(); this.namen.delete(n.id); e = null; }
      if (!e) {
        if (neu++ > 5) continue;
        const t = new PIXI.Text({ text: n.text, style: { fontFamily: SCHRIFT, fontSize: n.gr, fontWeight: n.fett ? '600' : '500', letterSpacing: n.fett ? 1.3 : 0, fill: 0xffffff, stroke: { color: 0x04060c, width: 3, join: 'round' } }, resolution: this.app.renderer.resolution });
        t.anchor.set(0.5); t.alpha = 0; this.namenE.addChild(t); e = { t, text: n.text, gr: n.gr }; this.namen.set(n.id, e);
      }
      e.soll = 1; e.t.position.set(Math.round(n.x), Math.round(n.y)); if (e.farbe !== n.farbe) { e.farbe = n.farbe; e.t.tint = n.farbe; }
    }
    for (const [id, e] of this.namen) { e.t.alpha += (e.soll - e.t.alpha) * Math.min(1, dt * 12); if (!e.soll && e.t.alpha < 0.02) { e.t.destroy(); this.namen.delete(id); } }
  }
};
})(globalThis.SF = globalThis.SF || {});
