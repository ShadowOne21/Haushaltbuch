# FinanzPilot

Haushaltsbuch-App für Android und iOS, gebaut mit React Native, Expo SDK 58 und TypeScript.
Sie ersetzt später die Android-WebView-App im Hauptverzeichnis, die bis dahin unverändert bleibt.

**Stand:** Phase 1 (technische Grundlage). Die App zeigt Navigation und Designsystem, speichert aber
noch keine Daten.

## Starten

Voraussetzung ist Node.js 22.13 oder neuer.

```bash
cd finanzpilot
npm install
npm start
```

Danach den QR-Code mit der App „Expo Go“ auf dem Telefon scannen (Computer und Telefon im selben WLAN)
oder im Terminal `w` drücken, um die Vorschau im Browser zu öffnen.

Expo Go reicht nur für Phase 1. SQLCipher und die Schlüsselverwaltung aus Phase 2 brauchen einen eigenen
Entwicklungs-Build.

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

## Regeln

- Geldbeträge sind immer ganze Cent (`Cents` in `src/domain/money.ts`), nie Kommazahlen.
- Bildschirme greifen nicht direkt auf die Datenbank zu, sondern über Services und Repositories.
- Farben und Abstände kommen aus `src/theme/tokens.ts`.
- `android/` und `ios/` erzeugt Expo aus `app.json`. Sie werden nicht eingecheckt.
