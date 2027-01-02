# FinanzPilot

Haushaltsbuch-App für Android und iOS, gebaut mit React Native, Expo SDK 58 und TypeScript.
Sie ersetzt später die Android-WebView-App im Hauptverzeichnis, die bis dahin unverändert bleibt.

**Stand:** Phase 4 (Automatisierung). Die App ordnet Kategorien über eigene Regeln, frühere Buchungen und bekannte
Händler zu und erkennt wiederkehrende Zahlungen. Budgets, Sparziele und Auswertungen folgen in Phase 5.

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
| `src/assistant` | Chat mit dem Assistenten, genaue Antworten aus den Buchungen, lokales KI-Modell (`model`) |
| `src/bookkeeping` | Gemeinsame Bausteine der Bildschirme für Konten und Buchungen |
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

## Assistent

`engine.ts` entscheidet, wer antwortet:

1. Rechenfragen und Fragen nach Summen oder Kontoständen beantwortet immer geprüfte Logik (`rules.ts`,
   `ledger-answers.ts`). Passt eine Frage nicht genau auf eine Regel, rät sie nicht.
2. Alles andere, auch Fragen ohne Bezug zu Geld, geht an das KI-Modell, falls es geladen ist. Es bekommt eine fertig ausgerechnete
   Zusammenfassung der letzten drei Monate (`facts.ts`), ohne IBANs und Notizen.
3. Ohne Modell antworten feste Texte.

Jede KI-Antwort ist gekennzeichnet. Nennt sie einen Betrag, der weder in den Daten noch in der Frage steht,
erscheint ein Hinweis. Falsch zugeordnete, aber vorhandene Beträge erkennt diese Prüfung nicht.

Das Modell ist Gemma 4 E2B (Apache-2.0, 3,3 GB) und läuft mit llama.cpp (`llama.rn`) auf dem Gerät. Es wird erst
auf Wunsch von Hugging Face geladen und gegen eine feste SHA-256-Prüfsumme geprüft. Nötig sind etwa 6 GB
Arbeitsspeicher. Beim Sperren verschwindet es samt Verlauf aus dem Arbeitsspeicher. `npm install` lädt für
`llama.rn` fertige Bibliotheken von GitHub.

Kleinere Modelle (Qwen3 1.7B, Qwen3.5 2B) haben im Vergleich Beträge erfunden oder sich verrechnet. Das iOS-Recht
für mehr Arbeitsspeicher steht in `app.json` und muss zur App-Kennung im Apple-Entwicklerkonto passen.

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
