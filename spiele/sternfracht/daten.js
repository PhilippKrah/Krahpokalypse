// Sternfracht – Spieldaten. Hier stehen alle Stellschrauben: Güter, Stationen, Schiffe, Regeln, Namen.
// Der Code kennt nur die allgemeinen Bausteine; wer Preise, Rezepte oder Tempo ändern will, ändert nur diese Datei.
// Mengen in Tonnen, Zeiten in Spielsekunden, Rezepte je Minute (Ausbaustufe 1), Geld in Credits (Cr).
(function (SF) {
'use strict';
const D = SF.daten = {};
D.VERSION = 1;        // Format des Spielstands; hochzählen, wenn alte Stände umgebaut werden müssen (siehe speicher.js)

// ---------- Güter ----------
// stufe: 0 Rohstoff, 1 Grundstoff, 2 Ware, 3 Endprodukt · spanne: wie stark der Preis mit dem Lagerstand schwankt
D.GUETER = {
  erz:        { name: 'Erz',           stufe: 0, preis: 10,  spanne: 0.42, farbe: 0xc58b5a },
  eis:        { name: 'Eis',           stufe: 0, preis: 8,   spanne: 0.42, farbe: 0xa8dcf5 },
  gas:        { name: 'Gas',           stufe: 0, preis: 12,  spanne: 0.42, farbe: 0xb69cf2 },
  kristall:   { name: 'Kristalle',     stufe: 0, preis: 18,  spanne: 0.40, farbe: 0x6ff0d8 },
  energie:    { name: 'Energiezellen', stufe: 1, preis: 8,   spanne: 0.42, farbe: 0xffd54a },
  metall:     { name: 'Metall',        stufe: 1, preis: 32,  spanne: 0.36, farbe: 0x9fb3c8 },
  wasser:     { name: 'Wasser',        stufe: 1, preis: 19,  spanne: 0.38, farbe: 0x4aa8ff },
  treibstoff: { name: 'Treibstoff',    stufe: 1, preis: 30,  spanne: 0.36, farbe: 0xff9248 },
  nahrung:    { name: 'Nahrung',       stufe: 2, preis: 28,  spanne: 0.38, farbe: 0x8bd450 },
  bauteile:   { name: 'Bauteile',      stufe: 2, preis: 75,  spanne: 0.30, farbe: 0xd0a24c },
  elektronik: { name: 'Elektronik',    stufe: 2, preis: 98,  spanne: 0.28, farbe: 0x40e0a0 },
  medizin:    { name: 'Medizin',       stufe: 3, preis: 78,  spanne: 0.32, farbe: 0xff6f91 },
  konsum:     { name: 'Konsumgüter',   stufe: 3, preis: 112, spanne: 0.28, farbe: 0xf2b5ff },
  waffen:     { name: 'Waffen',        stufe: 3, preis: 165, spanne: 0.28, farbe: 0xff5a4a }
};
D.GUT_LISTE = Object.keys(D.GUETER);
D.ROHSTOFFE = D.GUT_LISTE.filter(g => D.GUETER[g].stufe === 0);

// ---------- Stationen ----------
// rein/raus: Rezept je Minute · bedarf: Verbrauch ohne Produktion · lohn: Fixkosten je Minute bei voller Arbeit
// traeger: wie viele Transporter und Schürfer eine Station im Normalfall hat · laengen in Karteneinheiten
D.STATIONEN = {
  kraftwerk:  { name: 'Sonnenkraftwerk',  rein: {}, raus: { energie: 110 }, lohn: 380, preis: 52000,
                material: { metall: 90, bauteile: 30 }, huelle: 2600, schild: 1400, traeger: ['frachter'], zweck: 'Fängt Sternenlicht und füllt es in Zellen. Je heller der Stern, desto mehr.' },
  eiswerk:    { name: 'Eiswerk',          rein: { eis: 60, energie: 10 }, raus: { wasser: 50 }, lohn: 150, preis: 46000,
                material: { metall: 80, bauteile: 24 }, huelle: 2800, schild: 1400, traeger: ['frachter'], schuerfer: 2, zweck: 'Schmilzt und reinigt Eis zu Wasser.' },
  huette:     { name: 'Hüttenwerk',       rein: { erz: 60, energie: 20 }, raus: { metall: 40 }, lohn: 200, preis: 56000,
                material: { metall: 100, bauteile: 30 }, huelle: 3600, schild: 1600, traeger: ['frachter'], schuerfer: 2, zweck: 'Kocht Erz zu Metall. Ohne Metall kein Schiff und keine Station.' },
  raffinerie: { name: 'Raffinerie',       rein: { gas: 50, energie: 15 }, raus: { treibstoff: 40 }, lohn: 180, preis: 58000,
                material: { metall: 90, bauteile: 34 }, huelle: 2600, schild: 1400, traeger: ['frachter'], schuerfer: 2, zweck: 'Verdichtet Nebelgas zu Treibstoff.' },
  farm:       { name: 'Agrarkuppel',      rein: { wasser: 25, energie: 20 }, raus: { nahrung: 40 }, lohn: 180, preis: 60000,
                material: { metall: 80, bauteile: 36 }, huelle: 2200, schild: 1400, traeger: ['frachter'], zweck: 'Baut unter Glas an, was die Habitate essen.' },
  maschinen:  { name: 'Maschinenfabrik',  rein: { metall: 30, energie: 20 }, raus: { bauteile: 24 }, lohn: 250, preis: 88000,
                material: { metall: 130, bauteile: 46 }, huelle: 3400, schild: 1800, traeger: ['frachter'], zweck: 'Macht aus Metall Bauteile für Werften, Baustellen und Manufakturen.' },
  chips:      { name: 'Chipfabrik',       rein: { kristall: 40, metall: 8, energie: 25 }, raus: { elektronik: 20 }, lohn: 300, preis: 118000,
                material: { metall: 120, bauteile: 60, elektronik: 20 }, huelle: 2600, schild: 2200, traeger: ['frachter'], schuerfer: 2, zweck: 'Züchtet Elektronik aus Kristallen.' },
  pharma:     { name: 'Pharmalabor',      rein: { wasser: 20, gas: 20, energie: 15 }, raus: { medizin: 18 }, lohn: 260, preis: 96000,
                material: { metall: 90, bauteile: 44, elektronik: 16 }, huelle: 2400, schild: 2000, traeger: ['frachter'], schuerfer: 1, zweck: 'Stellt Medizin her. Bricht irgendwo eine Seuche aus, zählt jede Kiste.' },
  manufaktur: { name: 'Manufaktur',       rein: { bauteile: 8, elektronik: 5, energie: 15 }, raus: { konsum: 18 }, lohn: 300, preis: 132000,
                material: { metall: 110, bauteile: 60, elektronik: 26 }, huelle: 2600, schild: 1800, traeger: ['frachter'], zweck: 'Fertigt alles, was das Leben im Habitat angenehmer macht.' },
  waffenwerk: { name: 'Waffenwerk',       rein: { metall: 12, elektronik: 6, treibstoff: 10, energie: 15 }, raus: { waffen: 14 }, lohn: 320, preis: 150000,
                material: { metall: 150, bauteile: 60, elektronik: 30 }, huelle: 4200, schild: 3000, traeger: ['frachter'], zweck: 'Verdient am meisten, wenn es allen anderen schlecht geht.' },
  handel:     { name: 'Handelsposten',    handel: 420, lohn: 160, preis: 78000,
                material: { metall: 110, bauteile: 40, elektronik: 12 }, huelle: 4000, schild: 2600, traeger: ['frachter'], zweck: 'Kauft und verkauft alles. Puffert, was anderswo zu viel oder zu wenig ist.' },
  werft:      { name: 'Werft',            lager: { metall: 800, bauteile: 310, elektronik: 170, waffen: 170 }, lohn: 240, preis: 260000,
                material: { metall: 300, bauteile: 120, elektronik: 50 }, huelle: 7000, schild: 4500, traeger: ['frachter'], zweck: 'Baut Schiffe für alle, die zahlen. Fehlt Material, steht der Bau.' },
  militaer:   { name: 'Flottenstützpunkt', bedarf: { waffen: 2.2, treibstoff: 8, nahrung: 5, metall: 6, bauteile: 1.6 }, lohn: 260, preis: 300000,
                material: { metall: 340, bauteile: 120, elektronik: 60, waffen: 60 }, huelle: 11000, schild: 8000, traeger: ['frachter'], zweck: 'Heimat der Flotte. Wer ihn hält, dem gehört das System.' },
  habitat:    { name: 'Habitat',          bedarf: { wasser: 8, nahrung: 12, medizin: 2.2, konsum: 2.4, energie: 8 }, lohn: 0, preis: 220000,
                material: { metall: 260, bauteile: 100, elektronik: 30 }, huelle: 6000, schild: 3500, traeger: ['frachter'], zweck: 'Hier leben Menschen. Sind sie versorgt, wachsen Bevölkerung und Steuern.' },
  nest:       { name: 'Piratennest',      lohn: 0, preis: 160000, material: {}, huelle: 7000, schild: 4000, traeger: [], zweck: 'Hier landet, was unterwegs verschwindet.' }
};
D.PRODUKTION = Object.keys(D.STATIONEN).filter(t => D.STATIONEN[t].raus);
D.BAUBAR = ['eiswerk', 'kraftwerk', 'huette', 'raffinerie', 'farm', 'handel', 'maschinen', 'pharma', 'chips', 'manufaktur', 'waffenwerk'];

// Bewaffnung der Stationen je Verteidigungsstufe (0..3): Schaden je Schuss, ein Schuss je Sekunde
D.ABWEHR = [
  { schaden: 0,   reichweite: 0,   preis: 0,     name: 'keine' },
  { schaden: 45,  reichweite: 650, preis: 18000, name: 'leichte Geschütze' },
  { schaden: 110, reichweite: 750, preis: 42000, name: 'Geschütztürme' },
  { schaden: 230, reichweite: 850, preis: 95000, name: 'Festungsbatterien' }
];

// ---------- Schiffe ----------
// v: Reisegeschwindigkeit · wende: Drehrate · schaden je Schuss, takt = Sekunden zwischen Schüssen · unterhalt je Minute
D.SCHIFFE = {
  kurier:        { name: 'Kurier',       rolle: 'fracht',  v: 150, wende: 2.6, huelle: 170,  schild: 80,   laderaum: 36,  schaden: 3,  takt: 1,    reichweite: 260, preis: 7500,   unterhalt: 8,   bauzeit: 25,  laenge: 30,  material: { metall: 24, bauteile: 9, elektronik: 4 }, zweck: 'Klein und flink. Im freien Handel verdient niemand sein Geld schneller zurück.' },
  schuerfer:     { name: 'Schürfer',     rolle: 'bergbau', v: 105, wende: 1.6, huelle: 420,  schild: 130,  laderaum: 80,  schaden: 3,  takt: 1,    reichweite: 240, preis: 14000,  unterhalt: 20,  bauzeit: 35,  laenge: 44,  material: { metall: 55, bauteile: 16, elektronik: 4 }, abbau: 1.25, zweck: 'Holt Rohstoffe aus Feldern und verkauft sie. Braucht kein Geld für Ware, nur Zeit.' },
  frachter:      { name: 'Frachter',     rolle: 'fracht',  v: 112, wende: 1.5, huelle: 460,  schild: 190,  laderaum: 110, schaden: 5,  takt: 1,    reichweite: 300, preis: 18000,  unterhalt: 16,  bauzeit: 45,  laenge: 52,  material: { metall: 66, bauteile: 24, elektronik: 7 }, zweck: 'Das Arbeitstier für feste Routen und eigene Werke. Trägt dreimal so viel wie ein Kurier.' },
  grossfrachter: { name: 'Großfrachter', rolle: 'fracht',  v: 92,  wende: 0.8, huelle: 1300, schild: 560,  laderaum: 330, schaden: 12, takt: 1,    reichweite: 360, preis: 46000,  unterhalt: 34,  bauzeit: 100, laenge: 104, material: { metall: 210, bauteile: 66, elektronik: 20 }, zweck: 'Für große Werke und lange Routen: je Tonne das günstigste Schiff. Im freien Handel selten voll.' },
  jaeger:        { name: 'Jäger',        rolle: 'kampf',   v: 235, wende: 4.0, huelle: 190,  schild: 150,  laderaum: 12,  schaden: 7,  takt: 0.5,  reichweite: 340, preis: 16000,  unterhalt: 20,  bauzeit: 35,  laenge: 26,  material: { metall: 30, bauteile: 14, elektronik: 9, waffen: 8 }, zweck: 'Schnell am Ort des Geschehens. Allein gegen eine Korvette verloren.' },
  korvette:      { name: 'Korvette',     rolle: 'kampf',   v: 168, wende: 2.2, huelle: 820,  schild: 680,  laderaum: 60,  schaden: 19, takt: 0.5,  reichweite: 440, preis: 56000,  unterhalt: 50,  bauzeit: 80,  laenge: 50,  material: { metall: 120, bauteile: 46, elektronik: 26, waffen: 26 }, zweck: 'Geleitschutz und Jagd. Hat Platz für etwas Beute.' },
  zerstoerer:    { name: 'Zerstörer',    rolle: 'kampf',   v: 92,  wende: 0.9, huelle: 4200, schild: 3600, laderaum: 120, schaden: 95, takt: 0.75, reichweite: 760, preis: 240000, unterhalt: 180, bauzeit: 200, laenge: 118, material: { metall: 460, bauteile: 170, elektronik: 90, waffen: 90 }, zweck: 'Das einzige Schiff, das Stationen in die Knie zwingt.' }
};
D.SCHIFF_LISTE = Object.keys(D.SCHIFFE);

// ---------- Regeln ----------
D.REGELN = {
  schritt: 0.25,            // ein Simulationsschritt in Spielsekunden
  vBahn: 640,               // Tempo auf dem Highway, für alle gleich
  sprung: 1.6,              // Sekunden im Hyperraumtor
  andocken: 2.2,            // Sekunden bis angelegt ist
  ladeTempo: 45,            // Tonnen je Sekunde beim Be- und Entladen
  lagerMinuten: 14,          // so lange reicht ein volles Lager bei voller Arbeit
  radius: 5000,             // Größe eines Systems
  systeme: 12,
  knappAb: 0.10,            // unter diesem Füllstand zahlen Abnehmer einen Aufschlag
  frachtSoll: 320,          // so viel soll ein durchschnittlicher freier Frachter je Minute verdienen; steuert, wie viele es gibt
  startGeld: 3500,
  notkredit: 12000,
  // Erfahrung der Kapitäne: ab so vielen Fahrten Stufe 1..5; die Stufe ist zugleich die Reichweite (Sprünge) beim selbstständigen Handeln
  erfahrung: [0, 8, 28, 70, 150],
  rufHafenZu: -35,          // darunter lässt dich niemand mehr andocken
  rufFeind: -65,            // darunter schießt man auf dich
  rufBauen: -10,            // darunter gibt es keine Baugenehmigung
  rufZerstoerer: 25,        // Zerstörer verkaufen Werften nur an Leute, denen sie trauen
  // Der Chef sitzt selbst am Schreibtisch: eigene Stationen kosten weniger als die eines Konzerns. Sonst lohnten sich immer nur weitere Frachter.
  eigenBau: 0.8,            // Anteil am Baupreis
  eigenLohn: 0.5            // Anteil an den Löhnen
};

// Schwierigkeit: Piraten-Eifer, Kriegslust, Schonzeit am Anfang (Sekunden), Preisaufschlag für Reparaturen
D.HAERTE = {
  ruhig:  { name: 'Ruhig',  text: 'Wenige Piraten, keine Kriege in deiner Nähe. Zum Zuschauen und Bauen.', piraten: 0.5, krieg: 0.35, schonzeit: 2400 },
  normal: { name: 'Normal', text: 'Überfälle und Kriege, aber mit Atempausen dazwischen.', piraten: 1, krieg: 1, schonzeit: 1300 },
  rau:    { name: 'Rau',    text: 'Früh Piraten, oft Krieg. Ohne Geleitschutz kommt wenig an.', piraten: 1.7, krieg: 1.8, schonzeit: 500 }
};

// ---------- Systeme ----------
// Vorlagen für den Generator: jedes System hat eine Aufgabe. felder: [Gut, Größe in Tonnen (Tausend), Anzahl]
D.SYSTEMARTEN = {
  kern:     { name: 'Kernwelt',        planeten: [3, 4], sonne: ['gelb', 'weiss', 'orange'], felder: [['erz', 26, 1]], bahn: 'ring',  platz: 10, farbe: 0x3b6fd8, text: 'Dicht besiedelt, gut bewacht, immer hungrig.' },
  hub:      { name: 'Umschlagplatz',   planeten: [1, 2], sonne: ['weiss', 'gelb'],           felder: [['eis', 20, 1]], bahn: 'ring',  platz: 8,  farbe: 0xd8a13b, text: 'Hier kreuzen sich die Wege. Wer hier lagert, verdient an allen.' },
  guertel:  { name: 'Asteroidengürtel', planeten: [0, 1], sonne: ['orange', 'rot'],          felder: [['erz', 60, 2], ['kristall', 24, 1]], bahn: 'bogen', platz: 6, farbe: 0xb8734a, guertel: true, text: 'Millionen Brocken, die meisten voller Erz.' },
  eis:      { name: 'Eiswelten',       planeten: [2, 3], sonne: ['weiss', 'blau'],           felder: [['eis', 60, 2], ['kristall', 14, 1]], bahn: 'bogen', platz: 6, farbe: 0x7fd4f5, text: 'Gefrorene Monde, so weit man sieht. Rohstoff für jedes Glas Wasser.' },
  nebel:    { name: 'Gasnebel',        planeten: [0, 1], sonne: ['rot', 'blau'],             felder: [['gas', 60, 2], ['gas', 30, 1]], bahn: 'bogen', platz: 5, farbe: 0xa05fe0, nebel: true, text: 'Schön anzusehen und schlecht zu überblicken. Sensoren reichen hier nur halb so weit.' },
  hell:     { name: 'Blauer Riese',    planeten: [1, 2], sonne: ['riese'],                   felder: [['kristall', 40, 1], ['erz', 20, 1]], bahn: 'bogen', platz: 6, farbe: 0x5a8cff, text: 'So hell, dass Kraftwerke hier das Anderthalbfache liefern.' },
  truemmer: { name: 'Trümmerfeld',     planeten: [0, 1], sonne: ['rot'],                     felder: [['erz', 34, 1], ['kristall', 20, 1]], bahn: 'keine', platz: 3, farbe: 0x8c8c86, truemmer: true, wild: true, text: 'Reste einer vergessenen Schlacht. Kein Highway, keine Polizei.' },
  loch:     { name: 'Schwarzes Loch',  planeten: [0, 0], sonne: ['loch'],                    felder: [['kristall', 46, 2], ['gas', 26, 1]], bahn: 'keine', platz: 3, farbe: 0xff8a3c, wild: true, text: 'Die reichsten Kristalle der Galaxie. Wer hierher fliegt, weiß warum.' }
};

// Besonderheit je System: wirkt als Faktor in der Simulation (siehe merkmal() in sim.js)
D.MERKMALE = {
  flackerstern: { name: 'Flackerstern',      text: 'Kraftwerke liefern hier ein Drittel mehr, aber Sonnenstürme legen manchmal den Highway lahm.', energie: 1.35, sturm: 3, fuer: ['kern', 'hell', 'guertel', 'eis'] },
  algen:        { name: 'Goldene Algen',     text: 'In den Kuppeln wächst alles schneller: Nahrung +40 %.', nahrung: 1.4, fuer: ['kern', 'eis', 'hub'] },
  adern:        { name: 'Reiche Adern',      text: 'Die Felder füllen sich hier dreimal so schnell nach.', nachwuchs: 3, fuer: ['guertel', 'eis', 'loch', 'truemmer', 'hell'] },
  werften:      { name: 'Alte Werftkunst',   text: 'Schiffe werden hier in der halben Zeit fertig.', werft: 2, fuer: ['kern', 'hub'] },
  schmuggler:   { name: 'Schmugglerpfade',   text: 'Hier kennt jeder jemanden. Piraten lauern öfter, die Polizei schaut seltener hin.', piraten: 1.8, fuer: ['nebel', 'guertel', 'hub', 'truemmer'] },
  freihandel:   { name: 'Freihandelszone',   text: 'Handelsposten nehmen hier kaum Aufschlag.', handel: 0.35, fuer: ['hub', 'kern'] },
  geister:      { name: 'Geisterflotte',     text: 'Immer wieder treibt herrenlose Ladung vorbei. Wer zuerst kommt, dem gehört sie.', bergung: 4, fuer: ['truemmer', 'loch', 'nebel'] },
  pilger:       { name: 'Pilgerziel',        text: 'Besucher aus der ganzen Galaxie: doppelter Hunger auf Konsumgüter.', konsum: 2, fuer: ['kern', 'eis'] },
  fieber:       { name: 'Nebelfieber',       text: 'Eine alte Krankheit, die nie ganz verschwindet: doppelter Bedarf an Medizin.', medizin: 2, fuer: ['kern', 'eis', 'nebel', 'guertel'] },
  strahlung:    { name: 'Harte Strahlung',   text: 'Schilde laden hier nur halb so schnell. Kämpfe enden schneller.', schild: 0.5, fuer: ['loch', 'hell', 'nebel'] },
  tueftler:     { name: 'Tüftlerkolonie',    text: 'Chipfabriken und Labore arbeiten hier ein Viertel schneller.', tueftler: 1.25, fuer: ['hell', 'nebel', 'eis', 'hub'] },
  glueckauf:    { name: 'Glückauf-Tradition', text: 'Bergleute seit Generationen: Schürfer laden hier anderthalbmal so schnell.', abbau: 1.5, fuer: ['guertel', 'eis', 'loch'] }
};

// ---------- Namen ----------
D.NAMEN = {
  systeme: ['Aldur', 'Veyra', 'Kessel', 'Tarsis', 'Orlan', 'Halden', 'Ysmar', 'Corvin', 'Brakka', 'Thule', 'Ophir', 'Sorn', 'Talos', 'Merak', 'Nimue', 'Selka', 'Ilmen',
    'Varga', 'Kolmar', 'Perun', 'Ostara', 'Lumen', 'Cassis', 'Hadar', 'Izar', 'Rigmor', 'Tamsin', 'Vesper', 'Ymir', 'Belun', 'Cygna', 'Dravos', 'Fenris', 'Helion', 'Kairos',
    'Mirach', 'Nordan', 'Pallas', 'Quirin', 'Sirona', 'Tellur', 'Undine', 'Vanir', 'Xanten', 'Zorya', 'Arnika', 'Bernau', 'Calenberg', 'Drossel', 'Eibsee', 'Falkirk', 'Grimmen',
    'Havel', 'Iduna', 'Jorvik', 'Krähwinkel', 'Lofoten', 'Myra', 'Nauen', 'Oberon', 'Petrel', 'Rungholt', 'Sankt Elms', 'Tycho', 'Ulmen', 'Vineta', 'Wieland', 'Zinnober'],
  staaten: [['Bund von {S}', 'Bund'], ['Freie Republik {S}', 'Republik'], ['Hegemonie {S}', 'Hegemonie'], ['Krone von {S}', 'Krone'], ['Rat der Tiefen Welten', 'Tiefenrat'], ['Liga der Randkolonien', 'Randliga'],
    ['Direktorat {S}', 'Direktorat'], ['Eidgenossen von {S}', 'Eidgenossen'], ['Haus {S}', 'Haus {S}'], ['Konkordat {S}', 'Konkordat'], ['Union der Hellen Sterne', 'Sternenunion'], ['Protektorat {S}', 'Protektorat']],
  konzerne: {
    energie: ['Helios Kraftwerke', 'Sonnenkinder eG', 'Lichtbogen Energie', 'Morgenröte Strom'],
    montan:  ['Eisenhand Hütten', 'Glückauf Montan', 'Grauwacke Stahl', 'Tiefraum Bergbau', 'Amboss & Söhne'],
    agrar:   ['Morgentau Agrar', 'Halmhof Kuppeln', 'Grünkern Genossenschaft', 'Quellwasser & Brot'],
    technik: ['Kristallin Systeme', 'Zahnrad Union', 'Polaris Elektronik', 'Feinwerk Halvorsen', 'Brückner Automaten'],
    chemie:  ['Vitalis Pharma', 'Nebelwerke', 'Alchimia Chemie', 'Destillat & Partner'],
    ruestung: ['Brandt & Erben', 'Panzerhaus Kolbe', 'Schild & Wehr', 'Wehrtechnik Osterloh'],
    handel:  ['Hansa Orbital', 'Kontor Nordwind', 'Transit & Söhne', 'Fernweh Logistik']
  },
  piraten: ['Die Zollfreien', 'Schwarze Elstern', 'Rostige Haken', 'Kinder des Vakuums', 'Sieben Narben', 'Die Letzte Ausfahrt', 'Finderlohn-Bande', 'Kalte Hände', 'Die Umverteiler'],
  spieler: ['Nordlicht Spedition', 'Sternfracht & Co.', 'Weltall Weber', 'Krähe Transporte', 'Komet Kontor', 'Lichtjahr Logistik', 'Abendstern Reederei', 'Fernlicht Fracht'],
  stationen: {
    kraftwerk: ['Helianthus', 'Sonnenwende', 'Goldauge', 'Mittagslicht', 'Ikarus', 'Lichtung', 'Brennglas', 'Augustus', 'Sommerhalde', 'Blendwerk'],
    eiswerk: ['Tauwetter', 'Klarquell', 'Eisheilige', 'Gletscherzunge', 'Bachlauf', 'Schmelzpunkt', 'Rinnsal', 'Kaltwasser', 'Firn', 'Tropfstein'],
    huette: ['Schlackenburg', 'Eisenherz', 'Grauwacke', 'Hochofen', 'Glutnest', 'Funkenflug', 'Esse', 'Schmiedefeuer', 'Rotglut', 'Zunder'],
    raffinerie: ['Dunstglocke', 'Schwefelbad', 'Kolbenfresser', 'Zündfunke', 'Nebelbank', 'Destille', 'Fackelturm', 'Druckkessel'],
    farm: ['Morgentau', 'Halmhof', 'Grünkern', 'Rübezahl', 'Sonnenrain', 'Apfelgarten', 'Kornkammer', 'Erntedank', 'Weideland', 'Löwenzahn'],
    maschinen: ['Räderwerk', 'Taktstock', 'Kurbelwelle', 'Zahnkranz', 'Hammerschlag', 'Werkbank', 'Schraubstock', 'Presswerk'],
    chips: ['Reinraum', 'Siliziumtal', 'Schaltkreis', 'Nullpunkt', 'Glasfaser', 'Taktgeber', 'Lötstelle'],
    pharma: ['Heilquell', 'Petrischale', 'Kamille', 'Reagenz', 'Gegengift', 'Arnikahof', 'Tinktur'],
    manufaktur: ['Kaufrausch', 'Wunderkammer', 'Feierabend', 'Sonntagsstaat', 'Krimskrams', 'Gute Stube', 'Zierrat'],
    waffenwerk: ['Donnerbüchse', 'Pulverturm', 'Schießscharte', 'Letztes Argument', 'Härtefall', 'Klingenthal'],
    handel: ['Basar', 'Zollhof', 'Kontor', 'Umschlag', 'Marktplatz', 'Lagerhaus', 'Handelshof', 'Freihafen', 'Speicherstadt'],
    werft: ['Kiellegung', 'Trockendock', 'Stapellauf', 'Helling', 'Nietwerk', 'Bugwelle'],
    militaer: ['Wachturm', 'Schildwall', 'Bastion', 'Trutzburg', 'Zitadelle', 'Vorposten'],
    habitat: ['Neu-Husum', 'Port Amrum', 'Himmelpforten', 'Lichtenau', 'Sankt Kepler', 'Hafen Zuversicht', 'Klein-Erde', 'Neu-Bremen', 'Sternberg', 'Wiegenlied', 'Hohe Warte', 'Oberstadt',
      'Friedenau', 'Neuland', 'Altona II', 'Wanderlust', 'Seelenruh', 'Engelsflügel', 'Sommerfrische', 'Rosengarten'],
    nest: ['Rattennest', 'Schwarzer Anker', 'Zur Fetten Beute', 'Falscher Fuffziger', 'Hinterhof', 'Schlupfloch']
  },
  schiffe: {
    fracht: ['Zweite Chance', 'Rostlaube', 'Tante Erna', 'Gute Fracht', 'Albatros', 'Langsame Lotte', 'Wanderfalke', 'Kleine Elke', 'Morgen Vielleicht', 'Ziemlich Pünktlich', 'Heimweh', 'Brotzeit',
      'Zugvogel', 'Schwere Geburt', 'Glückskäfer', 'Alter Schwede', 'Montagsmodell', 'Sturmvogel', 'Kaltstart', 'Wilde Hilde', 'Treue Seele', 'Kostenstelle', 'Lange Leitung', 'Drei Mark Fuffzig',
      'Butterfahrt', 'Wollmilchsau', 'Pfennigfuchser', 'Hans im Glück', 'Goldesel', 'Packesel', 'Nachtschicht', 'Überstunde', 'Dicke Berta', 'Fräulein Fracht', 'Sparfuchs', 'Weiter So', 'Keine Panik',
      'Handbremse', 'Rückenwind', 'Kurze Pause', 'Mandarine', 'Nordstern', 'Abendbrot', 'Pusteblume', 'Schneckenpost', 'Eilbrief', 'Flotte Biene', 'Restposten', 'Mutters Stolz', 'Sonntagskind',
      'Umleitung', 'Bitte Wenden', 'Seepferd', 'Lachmöwe', 'Kranich', 'Eisvogel', 'Haubentaucher', 'Zaunkönig', 'Rohrspatz', 'Mauersegler', 'Trantüte', 'Schwalbe', 'Karawane', 'Kaufmann von Welt'],
    bergbau: ['Maulwurf', 'Steinbeißer', 'Grubenlampe', 'Krümel', 'Bohrwurm', 'Nugget', 'Glückauf', 'Hacke Spitze', 'Felsenfest', 'Staubfänger', 'Kieselmaul', 'Tiefenrausch', 'Presslufthammer', 'Schotterbett',
      'Knappe', 'Kobold', 'Wühlmaus', 'Eisbrecher', 'Dachs', 'Kumpel', 'Schatzsucher', 'Zahnweh'],
    kampf: ['Wachsam', 'Standhaft', 'Unbeugsam', 'Morgenstern', 'Falkenauge', 'Donnerkeil', 'Hornisse', 'Schildmaid', 'Isegrim', 'Habicht', 'Wolfsmilch', 'Eiserner Wille', 'Ehrensache', 'Letztes Wort',
      'Widerspruch', 'Silberpfeil', 'Bluthund', 'Nachtwächter', 'Ruhe und Ordnung', 'Vernunft', 'Sperrstunde', 'Paragraf Eins', 'Drachentöter', 'Greif', 'Basilisk', 'Mahnbescheid', 'Zivilcourage', 'Tugend'],
    pirat: ['Zahltag', 'Blutige Anna', 'Faule Ausrede', 'Nimmersatt', 'Freundliche Übernahme', 'Finderlohn', 'Krähenfuß', 'Räuberleiter', 'Schlechtes Gewissen', 'Dritte Mahnung', 'Halsabschneider',
      'Kleptomane', 'Wegezoll', 'Unsanfte Landung', 'Trinkgeld', 'Teerjacke', 'Klabautermann', 'Galgenvogel', 'Langfinger', 'Unverhofft', 'Rabenmutter', 'Steuerfrei']
  },
  vornamen: ['Ines', 'Juri', 'Fatma', 'Ole', 'Marta', 'Henk', 'Ayla', 'Tomasz', 'Greta', 'Rashid', 'Lene', 'Pavel', 'Nuria', 'Emil', 'Svea', 'Kofi', 'Ilse', 'Dario', 'Wanda', 'Arne', 'Mina', 'Luca', 'Hedda',
    'Bruno', 'Yuki', 'Klaas', 'Rosa', 'Viktor', 'Amira', 'Jonte', 'Edda', 'Samir', 'Thea', 'Anton', 'Zoe', 'Malte', 'Olga', 'Caspar', 'Lina', 'Timur', 'Berta', 'Finn', 'Noor', 'Hugo', 'Smilla', 'Ravi', 'Frieda', 'Ansgar'],
  nachnamen: ['Haldorsen', 'Petrow', 'Yildiz', 'Brandt', 'Okafor', 'Lindqvist', 'Moreau', 'Kowalski', 'Tanaka', 'Weber', 'Achterberg', 'Novak', 'Silva', 'Janssen', 'Amari', 'Fuchs', 'Berg', 'Rossi', 'Petersen', 'Kaya',
    'Sommer', 'Duarte', 'Eriksen', 'Hartmann', 'Ivanova', 'Kühn', 'Lorenz', 'Mbeki', 'Nguyen', 'Osterloh', 'Pfeiffer', 'Quast', 'Reuter', 'Schäfer', 'Thorsen', 'Unger', 'Vogt', 'Winter', 'Zimmer', 'Adler'],
  piratenBeiname: ['der Zöllner', 'Eisauge', 'die Buchhalterin', 'Stummel', 'der Höfliche', 'Rostbart', 'die Elster', 'Langfinger', 'der Prokurist', 'Dreizehn', 'die Witwe', 'Kaltstart', 'der Pfandleiher', 'Nadelöhr', 'die Sanfte']
};

// Farben: Staaten, Konzerne, Spieler. Weit auseinander, damit man sie auch als Punkt auf der Karte unterscheidet.
D.FARBEN = {
  staat: [0x4d9bff, 0xff7a3d, 0x57d977, 0xe05cff, 0xf5d142],
  konzern: [0x8fb8de, 0xd9a86c, 0xa3d9a5, 0xc7a8e8, 0xe8a0a8, 0x8ddfd8, 0xd6d08a, 0xb0b7c3, 0xe0b48f, 0x9fc3a0],
  pirat: [0xff3b4e, 0xff5c2e],
  frei: 0xc9d4e3,
  spieler: [0x35f0d0, 0xffd23f, 0xff5fa2, 0x9dff57, 0x7ab8ff, 0xff9d3b, 0xd78bff, 0xffffff]
};

// ---------- Meilensteine ----------
// Richtung statt Pflicht: nichts wird freigeschaltet, es gibt nur einen kleinen Bonus und einen Haken.
D.MEILENSTEINE = [
  { id: 'geschaeft',  name: 'Erstes Geschäft',      text: 'Ladung mit Gewinn verkaufen', bonus: 500 },
  { id: 'zwei',       name: 'Zu zweit',             text: 'Zwei Schiffe besitzen', bonus: 1000 },
  { id: 'schuerf',    name: 'Schürfrechte',         text: 'Selbst abgebauten Rohstoff verkaufen', bonus: 1500 },
  { id: 'route',      name: 'Fahrplan',             text: 'Eine feste Route zehnmal gefahren', bonus: 2500 },
  { id: 'fuenf',      name: 'Kleine Reederei',      text: 'Fünf Schiffe besitzen', bonus: 5000 },
  { id: 'grundstein', name: 'Grundstein',           text: 'Eine eigene Station in Betrieb', bonus: 8000 },
  { id: 'geleit',     name: 'Geleitschutz',         text: 'Ein eigenes Kampfschiff schlägt einen Angreifer zurück', bonus: 6000 },
  { id: 'retter',     name: 'Retter in der Not',    text: 'Einen Eilauftrag pünktlich erfüllen', bonus: 6000 },
  { id: 'kette',      name: 'Lieferkette',          text: 'Eine eigene Station beliefert eine andere eigene', bonus: 12000 },
  { id: 'schnapp',    name: 'Schnäppchen',          text: 'Eine Station aus einem Zwangsverkauf übernehmen', bonus: 12000 },
  { id: 'jagd',       name: 'Kopfgeldjäger',        text: 'Fünf Piratenschiffe zerstören', bonus: 15000 },
  { id: 'million',    name: 'Siebenstellig',        text: 'Firmenwert über eine Million', bonus: 25000 },
  { id: 'markt',      name: 'Marktführer',          text: 'Ein Drittel der Produktion eines Guts stammt von dir', bonus: 30000 },
  { id: 'nest',       name: 'Ausgeräuchert',        text: 'Ein Piratennest zerstören oder übernehmen', bonus: 40000 },
  { id: 'freibeuter', name: 'Freibeuter',           text: 'Beute im Wert von 50.000 Cr verkaufen', bonus: 0 },
  { id: 'uebernahme', name: 'Feindliche Übernahme', text: 'Eine Station mit Waffengewalt erobern', bonus: 0 },
  { id: 'reeder',     name: 'Großreederei',         text: '25 Schiffe besitzen', bonus: 50000 },
  { id: 'konzern',    name: 'Konzern',              text: 'Zehn Stationen besitzen', bonus: 100000 },
  { id: 'freund',     name: 'Überall gern gesehen', text: 'Ruf über 50 bei allen Staaten', bonus: 60000 },
  { id: 'platz1',     name: 'Platz 1',              text: 'Das wertvollste Unternehmen der Galaxie', bonus: 0 }
];
})(globalThis.SF = globalThis.SF || {});
