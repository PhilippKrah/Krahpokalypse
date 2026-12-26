# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Neu hier? Zuerst [docs/handover.md](docs/handover.md) lesen** — dort steht,
> wo das Projekt steht, was offen ist und was als Nächstes ansteht.

## Projekt

Privates Familienprojekt: eine Familien-To-Do-Liste, die über eine Web-URL erreichbar ist. Später sollen ggf. weitere kleine Familien-Projekte dazukommen. Stack (alles bereits eingerichtet, nichts neu anzulegen):

- **Supabase** — Datenbank/Backend, Tabelle `todos` mit den Spalten `id`, `task`, `is_completed`, `created_at`, `user_id` (Besitzer, Default `auth.uid()`), `visibility` (`privat`/`geteilt`, Default `privat`), `due_date` (nullable), `deferred` (bool), `sort_order` (double, nullable — eigene Reihenfolge, leer heißt „nach Anlegezeit"). Die beiden terminlosen Ablagen sind verschieden: `deferred = false` + kein Datum heißt „Ohne Datum" (frischer Eingang, steht **oben**), `deferred = true` heißt „Später" (bewusst weggelegt, steht **unten**). Ein Datum zu wählen holt eine Aufgabe automatisch aus „Später" zurück.
- **Vercel** — Hosting, per Git-Integration an das GitHub-Repo angeschlossen.
- **GitHub** — `PhilippKrah/Krahpokalypse`, Branch `main`.

Deploy-Weg: Commit auf `main` → Push → Vercel deployt automatisch. Es gibt keinen Build-Schritt.

### Was im Repo liegt

- `index.html` — die To-Do-App. Hauptentwicklungspfad, hier spielt die Musik.
- `apps/` — Startmenü über alle Anwendungen. Neue App = ein Eintrag mehr im Array `APPS`.
- `spiele/foerster/` — Spiel „Der Gutsverwalter". **Nicht hier entwickeln:** die Dateien entstehen im separaten Repo `Games` und werden per Skript hierher veröffentlicht (die Commit-Beschreibungen nennen den Quell-Commit). Direkte Änderungen gehen beim nächsten Veröffentlichen verloren.
- `spiele/waldwacht/` — Spiel „Waldwacht" (Arbeitstitel), Action-Adventure im Stil von „A Link to the Past", derzeit drei Probe-Dungeons (linear, verzweigt, Gegner-Probe; daraus wird später das Tutorial) und die großen Dungeons „Die Fuchsfeste“ (23 Räume) und „Die Kristallgruft“ (33 Räume, schwer; bis zu drei Türen je Wand, Signal-Sperren). Wird **hier** entwickelt: eine Datei `index.html`. **Datengetrieben:** alles Konkrete (Räume, Dungeons, Objekt- und Gegnerarten, Gegenstände, Einstellungen) steht als reines JSON im Block `<script id="spieldaten">` – Ziel ist ein späterer Editor, der genau dieses JSON schreibt. Der Code kennt nur allgemeine Bausteine (Objekt-Eigenschaften, Bedingungen über Signale, Gegnerverhalten); Kurzreferenz im Kopfkommentar, `pruefeDaten()` meldet Fehler in den Daten. Teststart mit `?dungeon=<id>&raum=<id>`. **Editor** in `editor.js` (Menüeintrag EDITOR, wird erst dann nachgeladen): Dungeons/Räume/Objekte/Gegner/Gegnerarten (aus Verhaltens-Bausteinen, mit Phasen)/Kristalltypen/Waffen bauen, Logikprüfung (`pruefeLogik`) mit Prüfstatus, speichert im Browser (localStorage `waldwacht.eigene`, gleiches JSON-Format, Räume als Gelände-Karte plus Objekt-/Gegnerlisten), Export/Import als Datei; eigene Dungeons erscheinen im Menü. Wer ein exportiertes Dungeon fest ins Spiel übernehmen will, trägt es in `spieldaten` ein. **Löser** in `loeser.js` (auch per Node `require`): spielt alle Zustände eines Dungeons durch (Raumteile, Kristallfarben, Blockstellungen, Schlüssel, Signale) und meldet kürzesten Weg, Sackgassen, Einsperr-Fallen, zu knappe Zeitläufe; der Editor nutzt ihn als Web Worker (Reiter Logik) und für die Ansicht „Raumteile“. Er liest nur die Spieldaten – neue Spielmechaniken müssen dort mit nachgezogen werden, sonst rechnet er falsch. **Creator** in `creator.js` (Menüeintrag CREATOR, wird mit dem Editor geladen und läuft in dessen Fenster, Zugriff über `Editor.intern`): Dungeon in fünf Schritten planen (Idee, Ablauf rückwärts, Raumplan, Räume bauen mit Auftrag je Raum, Prüfen mit dem Löser gegen den Plan); der Plan steht im Dungeon unter `plan` und wird vom Spiel nicht gelesen. Der Auftrag eines Raums wird im Editor laufend geprüft (Löser `pruefeRaum`), dazu gibt es Rätsel-**Bausteine** als Stempel (`BAUSTEINE` in `creator.js`, jeder per Löser verifiziert – neue Bausteine ebenso prüfen) und „Raum vorschlagen“ (`baueVariante`: Stil + Bausteine + Wege + Gegner, jede Variante vom Löser geprüft). Fuchsfeste und Kristallgruft entstehen aus den Python-Skripten in `spiele/waldwacht/werkzeuge/` (Generator plus Löser über alle Zustände, siehe dortiges README) – Änderungen an diesen beiden Dungeons dort machen, sonst überschreibt der nächste Lauf sie. Ein einzelner Dungeon lässt sich mit `werkzeuge/einzelspiel.py` als eigenständiges Spiel bauen (z. B. die Fuchsfeste für itch.io: Titelbild, Spielstand, Abspann; gesteuert über `"einzelspiel"` in den Spieldaten). **Sprachen** stehen in den Spieldaten unter `"sprachen"` (Deutsch = Originaltexte, `"en"` mit `"texte"` für die Engine und `"daten"` für Dungeon-Texte, bisher nur Fuchsfeste) – Bildschirmtexte der Engine deshalb immer über `tx('…')` schreiben und dort nachtragen. Menüpunkt **Optionen** (Sprache, Schwierigkeit Normal/Classic, Bild), Spielstand je Dungeon im Browser (`waldwacht.stand.<id>`). **Unabhängige Wege durch einen Raum** sind erlaubt und oft gewollt: Spiel, Löser, Stufen-Logik (Orte = Raumteile aus `wegeImRaum`) und Creator rechnen immer ab der Tür, durch die man hereinkommt – nie annehmen, dass alle Türen eines Raums zusammenhängen. Geplante Wege stehen im Creator-Plan unter `plan.raeume[raum].wege`. Der Creator plant in **Etappen** (Schritt 2, waagerecht) mit **Raumrollen** (Rätsel, Kampf, Belohnung, Ruhe, Durchgang, Boss – `ROLLEN` in `creator.js`) und prüft gebaute Dungeons mit der **Design-Prüfung** gegen die 5 Säulen (`designPruefung`); Generatoren setzen keine Schilder. Kampfräume können mit `kampf_neu` bei jedem Betreten neu beginnen. Die Grafiken stammen aus dem Gutsverwalter-Atlas und werden mit `atlas_bauen.py` eingebettet (nur nötig, wenn sich die Auswahl ändert).
- `spiele/sternfracht/` — Spiel „Sternfracht" (Arbeitstitel), Weltraum-Wirtschaftssimulation in 2D: eigenes Unternehmen in einer zufällig erzeugten Galaxie, in der Konzerne, Staaten und Piraten auch ohne den Spieler leben. Wird **hier** entwickelt: klassische `<script>`s im gemeinsamen Namensraum `SF`, Reihenfolge siehe `index.html`, jede Datei erklärt sich im Kopf. **Zwei Hälften, die getrennt bleiben müssen:** Der Simulationskern (`daten.js`, `kern.js`, `galaxie.js`, `sim.js`, `ki.js`, `politik.js`, `kampf.js`, `ereignisse.js`, `spieler.js`) kennt weder DOM noch Grafik und läuft auch in Node. Karte (`symbole.js`, `texturen.js`, `bild.js`, gezeichnet mit PixiJS, das fest im Repo liegt) und Oberfläche (`oberflaeche.js`, `seiten.js`, `ton.js`, `speicher.js`, `start.js`) lesen die Welt nur und ändern sie ausschließlich über die Methoden aus `spieler.js` (`befiehl`, `kaufeSchiff`, `baueStation` …). **Datengetrieben:** alle Stellschrauben (Güter, Rezepte, Preise, Schiffe, Regeln, Namen) stehen in `daten.js`. Die Welt `sim.w` ist reines JSON und zugleich der Spielstand: Abgeleitetes beginnt mit `_` und wird nicht gespeichert, Kommazahlen werden beim Sichern auf drei Stellen gerundet, Zufall im Kern nur über `this.r` (nie `Math.random`). Ändert sich das Format, `D.VERSION` hochzählen und alte Stände in `P.welt()` (`speicher.js`) umbauen – es gibt laufende Partien. Nach jeder Änderung an Zahlen, KI oder Kampf die Tests laufen lassen (`node --test "spiele/sternfracht/test/*.test.js"`, rund 30 s): Sie spielen ganze Galaxien stundenlang durch und schlagen an, wenn die Welt ausstirbt, Güter versiegen oder das Spieltempo kippt. **Spielstände** liegen im Browser (`localStorage`, `sternfracht.*`); wer im Familien-Planer angemeldet ist, sichert zusätzlich in die Tabelle `sternfracht_staende` (nur eigene Zeilen, `supabase/sternfracht.sql`). Ohne Anmeldung baut das Spiel keine Verbindung auf. Die Datenbank zählt `fassung` hoch, geschrieben wird nur auf die zuletzt gesehene – so überschreibt kein Gerät heimlich das andere, stattdessen fragt das Spiel nach.
- `lernen/` — Lernkarten fürs Handy (Wischen, Fallkarten in drei Stufen, Wiederholung nach FSRS). Statisch wie der Rest, Bibliotheken fest versioniert mit Prüfsumme. `logik.js` ist rein und getestet (`node --test "lernen/test/*.test.js"`), `speicher.js` schickt Bewertungen über einen Ausgangskorb im Browser hoch. `?demo` läuft ohne Anmeldung. **Karteninhalte gehören nie ins Repo**, sie stehen nur in Supabase (Tabellen `cards`, `card_state`, `card_reviews`, `card_flags`, `card_notes`, jede nur für den eigenen Account lesbar). Bewertungen, „?“ und Notizen gehen über denselben Ausgangskorb.
- `supabase/` — SQL-Skripte, die der Nutzer im Dashboard ausführt.
- `docs/` — [handover.md](docs/handover.md) (Stand und nächste Schritte), [backlog.md](docs/backlog.md), [spieldesign-saeulen.md](docs/spieldesign-saeulen.md) (die 5 Säulen für maximale Spieldichte – **verbindliche Leitlinien für jedes Spieldesign**: neue Räume, Rätsel, Kämpfe, Texte und Creator-Vorschläge daran messen).

## Architektur

Die gesamte App ist eine einzige statische Datei: [index.html](index.html) — HTML, CSS (`<style>`) und JS (`<script>`) in einem Dokument, ohne Build-Tools, ohne npm, ohne Framework. Der Supabase-JS-Client wird per `<script src>` aus einem CDN geladen; `SUPABASE_URL` und der `anon`-Key stehen im Klartext im Script (bei diesem Setup ist der anon-Key öffentlich und das erwartet — der Schutz muss über Row Level Security in Supabase kommen, nicht über Geheimhaltung des Keys).

Datenfluss (seit 0.2 optimistisch): Mutationen ändern **zuerst** das globale Array `todos` und rufen `renderTodos()`, danach erst geht der Aufruf an Supabase; schlägt der fehl, wird der alte Wert zurückgeschrieben, neu gezeichnet und eine Meldung gezeigt. `speichere(id, aenderung, vorher)` kapselt das für Updates, `speichereNeu()` ersetzt beim Anlegen den lokalen Platzhalter (`id: 'neu-…'`) durch die echte Zeile aus der Datenbank. Grund für die Abkehr vom früheren „nach jeder Mutation komplett neu laden": gefühltes Tempo auf dem Handy ist hier ein Akzeptanz-Faktor. Wer eine neue Mutation ergänzt, muss beide Hälften mitliefern — lokale Änderung *und* Rollback.

`renderTodos()` erzeugt das HTML per `innerHTML` mit `onclick="…"`-Attributen, die auf globale Funktionen zeigen; die Funktionen müssen also global bleiben (kein Modul-Scope, kein `type="module"`, solange dieses Muster gilt). IDs werden als String übergeben, weil neue Aufgaben bis zur Antwort der Datenbank eine Platzhalter-ID tragen — Vergleiche deshalb immer über `findTodo()` bzw. `String(a) === String(b)`.

`raeumeAuf()` läuft nach jedem `loadTodos()` und **löscht endgültig** aus der Datenbank, was erledigt ist und dessen Tag vorbei ist. Erledigtes ohne Datum bleibt bewusst stehen (da war nie ein Tag, der „rum" sein könnte). Beim Ändern dieser Bedingung daran denken, dass es keine Wiederherstellung gibt.

## Bedienkonzept (nicht ohne Not ändern)

Die App konkurriert mit einer Notizen-App, in der die Aufgaben als Freitext unter Wochentags-Überschriften stehen. Maßstab jeder Änderung: **sie muss mit weniger Tipps auskommen als dort.** Daraus folgt:

- **Kästchen antippen = erledigt, Text antippen = Aktionsleiste.** Diese Trennung ist der Grund, warum Verschieben zwei Tipps kostet. Ein Tipp auf den Text darf nicht wieder abhaken.
- Umbenennen und Sortieren laufen ebenfalls über die Aktionsleiste: „✏️ Ändern" macht die Zeile zum Eingabefeld (OK/Enter speichert, ✕/Escape bricht ab, leerer Text löscht nicht). „↑"/„↓" schieben unter den offenen Aufgaben des Abschnitts um eine Stelle; die Leiste bleibt dabei offen. Jeder Pfeil-Tipp schreibt nur die eine Zeile: `sort_order` wird die Mitte zwischen den neuen Nachbarn (`rang()` nimmt ohne `sort_order` die Anlegezeit in ms). Kein Ziehen per Finger — auf dem Handy zu fummelig.
- Datum kommt **ausschließlich über Buttons** — bewusst keine Texterkennung von „Montag"/„morgen": was getippt werden muss, spart nichts.
- Die Tages-Buttons entstehen relativ zu heute (`Heute`, `Morgen`, dann Wochentagskürzel), damit die Frage „Montag = heute oder nächste Woche?" gar nicht aufkommt.
- Die nächsten sieben Tage haben **immer** eine Überschrift, auch leer — sonst gäbe es dort kein „+" zum Anlegen.
- Überfälliges rutscht in `gruppiere()` still nach „Heute" (das gespeicherte `due_date` bleibt unverändert). Damit das nicht irritiert, steht dahinter ein kleiner **grauer** Hinweis „seit gestern"/„seit Mo"/„seit 3.10." (`seitLabel()`); „Heute" in der Aktionsleiste setzt das Datum neu und lässt ihn verschwinden. Keine Warnfarben, keine Überfällig-Zähler: eine App, die ein schlechtes Gewissen macht, wird nicht mehr geöffnet.
- `renderTodos()` setzt den Fokus nur dann zurück in die „+"-Eingabezeile eines Abschnitts, wenn man dort gerade tippt (mit `preventScroll`). Früher fokussierte jedes Neuzeichnen sie — dann sprang die Seite bei jedem Tipp anderswo zu dieser Zeile.
- Datumsrechnung immer in Ortszeit über `toIso()`/`fromIso()`. `toISOString()` ist hier falsch, das rechnet nach UTC und macht abends aus „heute" schon „morgen".

## Zugriffsschutz

Zwei Hälften, die zusammengehören — eine allein schützt nichts:

- **Im Frontend:** `db.auth.onAuthStateChange(...)` ist der einzige Einstiegspunkt der App. Ohne Session zeigt `showView()` nur `#authView` (Login per `signInWithPassword`), mit Session `#appView`; `loadTodos()` läuft ausschließlich mit Session. Kein Registrieren-Formular — Accounts der Familienmitglieder legt der Nutzer im Supabase-Dashboard unter Authentication > Users an. Diese Sichtbarkeits-Logik nur anfassen, wenn klar ist, dass `#appView` ohne Session verborgen bleibt.
- **In Supabase:** [supabase/rls-todos.sql](supabase/rls-todos.sql) schaltet RLS auf `todos` ein. Regel: eigene Aufgaben immer, fremde nur mit `visibility = 'geteilt'`; Anlegen nur im eigenen Namen (`with check (user_id = auth.uid())`); Ändern und Löschen auch für geteilte Aufgaben des Partners — das ist bei einer gemeinsamen Liste gewollt. Die Rolle `anon` hat bewusst keine Policy. Die Spalten dafür legen [supabase/schema-0.2.sql](supabase/schema-0.2.sql) (`user_id`, `visibility`, `due_date`) und [supabase/schema-0.3.sql](supabase/schema-0.3.sql) (`deferred`) an, [supabase/schema-0.4.sql](supabase/schema-0.4.sql) ergänzt `sort_order`. Alle Skripte sind wiederholbar und müssen vom Nutzer im SQL Editor ausgeführt werden — Schema zuerst, RLS zuletzt. Stand 9.8.2026 sind alle drei gelaufen.

**Nicht verifiziert:** dass private Aufgaben zwischen zwei echten Accounts getrennt bleiben. Geprüft ist nur der Zugriff ohne Login. Siehe [handover.md](docs/handover.md).

Wichtig bei Schema-Änderungen: Das Frontend geht live, sobald auf `main` gepusht wird. Ein Push, bevor das passende SQL in Supabase gelaufen ist, macht die Seite für die Familie kaputt. Erst Skript, dann Push.

Solange RLS nicht aktiv ist, ist das Frontend-Gate reine Kosmetik: der `anon`-Key steht im Quelltext der öffentlichen Seite und erlaubt dann jeden Direktzugriff auf die Tabelle.

## Stolperfallen (waren schon einmal Bugs)

1. Das `<script src>` muss die echte Bundle-URL des UMD-Builds sein (`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2`) — `https://jsdelivr.net` allein lädt nur die CDN-Startseite.
2. Der globale Name der Bibliothek ist `supabase`. Der eigene Client heißt deshalb `db`; eine Zeile wie `const supabase = supabase.createClient(...)` wirft `SyntaxError`/`ReferenceError`. `db` nicht umbenennen.
3. `SUPABASE_URL` ist nur die Projekt-Basis-URL (`https://<ref>.supabase.co`), ohne `/rest/v1/` — den REST-Pfad hängt der Client selbst an.
4. Aufgaben-Text läuft in `renderTodos()` durch `escapeHtml()`, weil die `<li>` per `innerHTML` inklusive `onclick`-Attributen gebaut werden. Beim Erweitern des Templates beibehalten.
5. **Policies sind ODER-verknüpft.** In diesem Projekt lagen aus Supabase-Vorlagen vier Regeln „Erlaube … für alle" auf `{public}` mit `using (true)`. Daneben korrekte `{authenticated}`-Regeln zu stellen nützt nichts — eine einzige offene Regel genügt, und der öffentliche anon-Key darf wieder alles. `rls-todos.sql` löscht deshalb per `do`-Block *alle* Policies auf `todos` und baut nur die vier eigenen neu auf; Policies niemals über eine Namensliste aufräumen.
6. Zugriffsschutz nur am Frontend zu prüfen ist wertlos — die Login-Maske sah korrekt aus, während die Tabelle für jeden offen war. Immer ausgeloggt in der Browser-Konsole direkt gegen `db.from('todos')` testen, lesend **und** schreibend. Schreibtests nur gegen nicht existierende IDs, nie gegen echte Familiendaten.

## Repo-Eigenheit

Das Repo hat zwei Remotes auf dasselbe GitHub-Projekt: `Krahpokalypse` (vollständige URL, das ist der richtige) und `PhilippKrah` (unbrauchbar). `main` folgt `Krahpokalypse/main` — beim Pushen entsprechend `git push Krahpokalypse main`.

## Lokal ansehen

Datei direkt im Browser öffnen genügt für Layout-Änderungen. Für Supabase-Zugriffe besser über einen lokalen Server (`file://`-Origins können an CORS scheitern):

```bash
python -m http.server 8765
```

Danach `http://localhost:8765/index.html` aufrufen.

Es gibt keinen Linter und keine Build-Konfiguration im Repo, Tests nur für `lernen/` und `spiele/sternfracht/`.

## Sprache

Nutzer und Code kommunizieren auf Deutsch — UI-Texte, Kommentare und Commit-/Antwort-Sprache entsprechend Deutsch halten.
