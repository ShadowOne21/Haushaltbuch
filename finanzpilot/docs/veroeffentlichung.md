# Veröffentlichung

## Was nur der Inhaber erledigen kann

1. Entwicklerkonten bei Google Play und Apple anlegen.
2. App-Kennung `com.shadow.finanzpilot` bestätigen. Nach der ersten Veröffentlichung lässt sie sich nicht mehr ändern.
3. Signaturschlüssel erzeugen und an zwei sicheren Orten aufbewahren. Ohne ihn sind später keine Updates möglich.
4. Die Lücken in [datenschutz.md](datenschutz.md) füllen und den Text im Internet veröffentlichen. Beide Stores
   verlangen die Adresse.
5. Mit Enable Banking klären, was für fremde Nutzer gilt. Der eingeschränkte Zugang ist nur für die eigenen, dort
   verknüpften Konten gedacht.

## Android signieren

Schlüssel einmalig erzeugen, außerhalb des Repositorys:

```bash
keytool -genkeypair -v -keystore finanzpilot.jks -alias finanzpilot -keyalg RSA -keysize 4096 -validity 10000
```

Danach in die `gradle.properties` im Benutzerordner (`C:\Users\<Name>\.gradle\gradle.properties`) eintragen:

```properties
FINANZPILOT_STORE_FILE=C:/Pfad/zu/finanzpilot.jks
FINANZPILOT_STORE_PASSWORD=...
FINANZPILOT_KEY_ALIAS=finanzpilot
FINANZPILOT_KEY_PASSWORD=...
```

Bauen, wobei `versionCode` in `app.json` bei jeder neuen Version steigen muss:

```bash
npx expo prebuild --platform android --clean
cd android
gradlew bundleRelease
```

Ohne diese Werte signiert der Build mit dem Debug-Schlüssel. Zum Ausprobieren reicht das, der Store lehnt es ab.

## iOS

Auf einem Mac `npx expo run:ios --configuration Release` oder ohne Mac
`npx eas-cli build --platform ios --profile production`. Der zweite Weg baut auf Servern von Expo.

## Angaben in den Stores

- **Datenschutz:** keine Datenerhebung durch den Anbieter. Nutzungs- und Leistungsdaten durch Google ML Kit angeben.
- **Finanzfunktionen (Google Play):** persönliche Budgetplanung, keine Kredite, keine Zahlungen, keine Anlageberatung.
- **Verschlüsselung (Apple):** Die App nutzt AES-256, RSA und Argon2id nur zum Schutz eigener Daten.
- **Berechtigungen:** Kamera (Quittungen), Biometrie (Entsperren), Mitteilungen, Internet (nur Bankabruf und ML Kit).

### Kurzbeschreibung

> Haushaltsbuch, Budgets und Sparziele. Verschlüsselt auf deinem Handy, ohne Cloud.

### Beschreibung

> FinanzPilot führt dein Haushaltsbuch und zeigt dir, wie dein Monat läuft. Importiere Umsätze deiner Bank,
> fotografiere Quittungen oder trage Buchungen von Hand ein. Die App ordnet sie Kategorien zu, erkennt Miete, Gehalt
> und Abos und schätzt, was am Monatsende übrig bleibt.
>
> Lege Budgets und Sparziele fest und lass dir vorschlagen, wann du wie viel zur Seite legst.
>
> Deine Daten bleiben verschlüsselt auf deinem Gerät. Es gibt kein Benutzerkonto und keine Werbung.

## Prüfliste auf echten Geräten

- [ ] Einrichten, sperren, entsperren, Passwort ändern
- [ ] Biometrie einschalten, entsperren, neuen Finger registrieren: danach muss das Passwort nötig sein
- [ ] Schlüssel erneuern, App beenden, mit Passwort und Biometrie entsperren
- [ ] CSV der eigenen Bank importieren, zweiter Import bringt nichts doppelt
- [ ] Quittung fotografieren
- [ ] Backup auf einem Gerät erstellen und auf einem anderen wiederherstellen
- [ ] Mitteilung auf dem Sperrbildschirm: keine Beträge oder Namen
- [ ] Bank verbinden, abrufen, erneuern, entfernen
- [ ] Sparvorschlag bestätigen und überweisen, beim nächsten Import keine doppelte Umbuchung
- [ ] Große Schrift, dunkler Modus, TalkBack und VoiceOver
- [ ] Release-Build starten, nicht nur den Entwicklungs-Build
