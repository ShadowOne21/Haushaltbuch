# FinanzPilot

Haushaltsbuch-App für Android und iOS, gebaut mit React Native, Expo SDK 58 und TypeScript.
Sie ersetzt später die Android-WebView-App im Hauptverzeichnis, die bis dahin unverändert bleibt.

**Stand:** Phase 2 (Sicherheit). Die App verschlüsselt ihre Datenbank mit einem Master-Passwort. Konten und
Buchungen folgen in Phase 3.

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

- **Android:** `npx expo run:android` (mit Android Studio)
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
