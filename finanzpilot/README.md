# FinanzPilot

Haushaltsbuch-App für Android und iOS, gebaut mit React Native, Expo SDK 58 und TypeScript.
Sie ersetzt später die Android-WebView-App im Hauptverzeichnis, die bis dahin unverändert bleibt.

**Stand:** Alle neun Phasen des Konzepts sind umgesetzt, soweit das ohne Bankzugang und Store-Konten geht. Was vor der
Veröffentlichung fehlt, steht in [docs/veroeffentlichung.md](docs/veroeffentlichung.md).

## Starten

Voraussetzung ist Node.js 22.13 oder neuer.

```bash
cd finanzpilot
npm install
npm run web
```

Das öffnet die Vorschau im Browser. Sie hält Daten nur im Arbeitsspeicher und vergisst sie beim Neuladen,
eignet sich also nicht für echte Finanzdaten.

Auf dem Telefon braucht die App einen eigenen Entwicklungs-Build, weil Expo Go weder SQLCipher noch Argon2id
enthält:

- **Android:** `npx expo run:android` (mit Android Studio). Unter Windows sollte das Repository in einem kurzen
  Ordner wie `C:\fp` liegen, sonst kann der Build mit "Filename longer than 260 characters" abbrechen.
- **iOS:** `npx expo run:ios` (nur auf einem Mac) oder `npx eas-cli build --platform ios` (mit Expo-Konto und
  Apple-Entwicklerkonto)

## Prüfen

```bash
npm run typecheck
npm run lint
npm test
```

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app` | Bildschirme; jede Datei ist eine Route (Expo Router) |
| `src/navigation` | Tableiste, nativ auf dem Telefon, nachgebaut für den Browser |
| `src/components` | Wiederverwendbare Bausteine |
| `src/theme` | Farben, Abstände und Schriftgrößen für hell und dunkel |
| `src/domain` | Fachlogik ohne Oberfläche |
| `src/assistant` | Chat mit dem Assistenten; `engine.ts` ist die Stelle, an der ein KI-Modell andockt |
| `src/bookkeeping` | Gemeinsame Bausteine der Bildschirme für Konten und Buchungen |
| `src/bank` | Umsätze über Enable Banking abrufen und übernehmen |
| `src/backup` | Verschlüsseltes Backup |
| `src/notifications` | Mitteilungen des Betriebssystems |
| `src/csv` | Bankdateien lesen, Import planen, Buchungen exportieren |
| `src/receipts` | Quittungen fotografieren, auslesen und einsortieren |
| `src/security` | Schlüsselverwaltung und Verschlüsselung |
| `src/database` | Verschlüsselte Datenbank, Versionen und Repositories |
| `src/session` | Entsperren, automatische Sperre und Sichtschutz |

Dateien mit der Endung `.web.ts` gelten nur für die Browser-Vorschau.

## Sicherheit

- Ein zufälliger 256-Bit-Schlüssel verschlüsselt die Datenbank mit SQLCipher (AES-256).
- Das Master-Passwort ergibt über Argon2id (64 MiB, 3 Durchläufe, 4 Bahnen, nach RFC 9106) einen zweiten
  Schlüssel. Er verpackt den Datenbankschlüssel mit AES-256-GCM. Das Passwort wird nie gespeichert.
- Der verpackte Schlüssel liegt im Schlüsselbund (iOS) oder ist mit dem Keystore geschützt (Android) und
  wandert nicht auf andere Geräte.
- Biometrie ist freiwillig. Sie gibt eine zweite Kopie des Schlüssels frei, die ungültig wird, sobald sich die
  registrierten Finger oder Gesichter ändern.
- Nach fünf falschen Passwörtern wächst die Wartezeit von 30 Sekunden bis auf eine Stunde.
- "Schlüssel erneuern" verschlüsselt die Datenbank mit einem neuen Schlüssel. Bis das sicher abgeschlossen ist, liegt
  auch der alte noch verpackt vor, damit ein Absturz keine Daten kostet.
- Backups sind mit AES-256-GCM und einem eigenen Passwort verschlüsselt. Der Bankzugang ist nie enthalten.
- Fehlt SQLCipher in einem Build, öffnet die App keine Datenbank, statt unverschlüsselt zu speichern.

Grenzen: Solange die App entsperrt ist, liegt der Schlüssel im Arbeitsspeicher. Gegen ein manipuliertes
Betriebssystem (Root, Jailbreak) schützt das nicht. Die Wartezeit richtet sich nach der Uhr des Geräts.

## Haushaltsbuch

- Eine Buchung ist Ausgabe, Einnahme, Erstattung oder Umbuchung. Umbuchungen zwischen eigenen Konten zählen nie
  als Einnahme oder Ausgabe, Erstattungen mindern die Ausgaben ihrer Kategorie.
- Der Kontostand ist der Anfangsstand plus alle Buchungen bis heute. Wer den Kontostand ändert, verschiebt den
  Anfangsstand. Buchungen mit späterem Datum gelten als geplant.
- Ohne sichere Zuordnung bleibt eine Buchung auf "Kategorie prüfen".

### Automatische Zuordnung

`categorize.ts` schlägt Kategorien in dieser Reihenfolge vor: eigene Regel, letzte Buchung mit gleichem Namen,
mitgelieferte Händlerliste (`merchants.ts`). Passt nichts, bleibt es bei "Kategorie prüfen". Namen werden ohne
Filialnummern und Rechtsformen verglichen (`text.ts`).

### Wiederkehrende Zahlungen

`recurring.ts` sucht gleichmäßige Abstände bei ähnlichem Betrag und macht daraus Vorschläge, die man bestätigt oder
ablehnt. Gespeichert werden nur die Zahlung selbst und ausgefallene Termine. Welche Buchung zu welchem Termin gehört,
rechnet die App jedes Mal neu aus, damit gelöschte oder geänderte Buchungen nie falsch verknüpft bleiben.

### Auswertung, Budgets und Sparziele

Alle Summen entstehen in `analytics.ts`, `budgets.ts`, `goals.ts` und `forecast.ts` aus den Buchungen, gespeichert
werden nur die Vorgaben. Die Prognose besteht aus Gebuchtem, offenen festen Zahlungen und den durchschnittlichen
Alltagsausgaben der letzten bis zu drei vollständigen Monate. Die App zeigt sie immer als Schätzung.

### Neuigkeiten und Mitteilungen

`activity.ts` findet Ereignisse und gibt jedem einen eindeutigen Schlüssel, damit nichts doppelt gemeldet wird.
Einzelheiten stehen nur in der App. Mitteilungen des Betriebssystems haben immer denselben neutralen Text. Im
Hintergrund läuft nichts, weil die Datenbank dann gesperrt ist: Erinnerungen plant die App beim Öffnen voraus.

### Sparautomatik

Eingeschaltete Regeln erzeugen Entwürfe, je Anlass genau einen. Vor der Bestätigung prüft `checkTransfer` Konten,
Betrag, Stand, Mindestbestand und doppelte Überweisungen. Überweisen muss der Mensch selbst in seiner Banking-App.
Zahlungen auslösen darf nur ein zugelassener Zahlungsdienst.

### Bankabruf

Der Abruf läuft über Enable Banking, das nur lesenden Zugriff bekommt. Jeder Nutzer legt dort eine eigene Anwendung an
und hinterlegt ID und Schlüssel in der App. So steckt kein gemeinsames Geheimnis im Programm.

- Die Bank leitet nach der Freigabe auf `https://localhost/finanzpilot`. Dort antwortet nichts, man kopiert die Adresse
  zurück in die App. Ein eigener Server ist dadurch nicht nötig.
- Umsätze gehen durch dieselbe Prüfung wie der CSV-Import. Bekanntes wird ergänzt statt verdoppelt.
- Vorgemerkte Umsätze sind gekennzeichnet und werden ersetzt, sobald die Bank sie bucht oder streicht.

Der Abruf ist nur mit nachgestellten Antworten getestet, noch nicht mit einer echten Bank.

### CSV-Import

`read-statement.ts` erkennt Trennzeichen, Zeichensatz und Spalten am Namen, `plan-import.ts` entscheidet, was mit
jeder Zeile passiert, und die Vorschau zeigt es vor dem Speichern:

- Schon importierte Umsätze werden übersprungen, auch wenn sich Zeiträume überschneiden.
- Passt eine vorhandene Buchung nach Betrag und Tag (zum Beispiel eine Quittung), wird sie ergänzt statt doppelt
  angelegt. Das lässt sich je Zeile ändern.
- Umbuchungen erkennt die App an der IBAN eines eigenen Kontos, Kreditkartenabrechnungen am Text. Die Gegenseite
  aus der Datei des anderen Kontos wird verbunden.
- Alle Spalten der Bank bleiben gespeichert, auch wenn die Buchung später geändert wird.

Die Spaltennamen für Commerzbank, ING, DKB und Sparkasse sind noch nicht mit echten Exporten geprüft. Fehlt ein
Name, gehört er in `columnNames`. Echte Kontoauszüge gehören nicht in dieses Repository.

Der Export ist unverschlüsselt. Die App weist vor dem Speichern darauf hin.

## Quittungen

Die Texterkennung (Google ML Kit, Modell in der App enthalten) läuft auf dem Gerät. `parse-receipt.ts` sucht im
Text Händler, Datum, Endbetrag und Kategorie. Was nicht sicher erkannt wird, bleibt leer. Das Foto wird nach dem
Auslesen gelöscht. ML Kit sendet laut Google Nutzungs- und Leistungsdaten an Google, aber keine Bilder und
keinen erkannten Text.

ML Kit läuft nicht im iOS-Simulator, sondern nur auf einem echten iPhone.

## Regeln

- Geldbeträge sind immer ganze Cent (`Cents` in `src/domain/money.ts`), nie Kommazahlen.
- Bildschirme greifen nicht direkt auf die Datenbank zu, sondern über Services und Repositories.
- Farben und Abstände kommen aus `src/theme/tokens.ts`.
- `android/` und `ios/` erzeugt Expo aus `app.json`. Sie werden nicht eingecheckt.
