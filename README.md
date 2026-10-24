# Haushaltsbuch – Android (Entwicklungsstand 0.1)

**Status: Entwicklungsbranch, kein freigegebenes Release.**
Der sichtbare App-Name bleibt immer **Haushaltsbuch**.
GitHub: `ShadowOne21/Haushaltbuch` – der Repository-Name hat kein zweites „s“.
Verbindliche Regeln stehen in [PROJECT_RULES.md](PROJECT_RULES.md).
Der weitere Plan steht in [GitHub Issue #1](https://github.com/ShadowOne21/Haushaltbuch/issues/1).

## Gegenwärtig implementiert
- Lokale Einnahmen, Ausgaben, Kategorien und Monats-/Jahresansichten
- Fixkosten und fixe Einnahmen je Jahr und Monatszeitraum
- Manuell verwaltete Bankkonten, Bargeld und Umbuchungen
- Einträge bearbeiten und nach Bestätigung löschen
- Regelbasierter Offline-Finanzassistent für definierte Fragen
- Verschlüsselte Android-Datenspeicherung über **Android Keystore + AES-256-GCM + AtomicFile**
- Passwortverschlüsselte **manuelle** Backups (HBK1: AES-256-GCM, PBKDF2-HMAC-SHA256 mit 310.000 Iterationen, zufälliger Salt/Nonce)
- Offline-Dateiauswahl für das verschlüsselte Backup und dessen Wiederherstellung
- Migration bisheriger unverschlüsselter WebView-Daten beim ersten erfolgreichen Start (Original erst danach logisch entfernt)

**Noch nicht implementiert:** generatives lokales Sprachmodell, biometrische App-Sperre, automatische tägliche/wöchentliche verschlüsselte Hintergrund-Backups und eine native Room-Datenbank.

**Sicherheitsstatus:** Die neue verschlüsselte Datenspeicherung und Backup-Funktion wurden in den Quellcode integriert, sind aber **noch nicht auf realen Android-Geräten und nicht durch einen bestätigten SDK-Build geprüft**. Deshalb weiterhin **kein Einsatz für sensible Onlinebanking-Zugangsdaten**. Der Browser-Testmodus kann weiterhin `localStorage` für Testdaten nutzen; die native APK benötigt den Keystore-Bridge. Die App fordert keine `INTERNET`-Berechtigung an.



## Sicherheits- und Backup-Architektur (Entwicklungsstand)
- `SecureStore.java` speichert Finanzdaten verschlüsselt unter `getNoBackupFilesDir()`. Ein nicht lesbarer Speicher sperrt Änderungen, statt Daten durch leere Datensätze zu ersetzen.
- Der Keystore-Schlüssel kann nicht als Backup exportiert werden. Für Gerätewechsel müssen stattdessen **passwortgeschützte HBK1-Sicherungen** erstellt werden.
- `PortableBackup.java` übernimmt portable AES-GCM-Verschlüsselung. Das Wiederherstellungspasswort wird nicht in der App gespeichert. Falsche Passwörter oder veränderte Dateien werden abgewiesen.
- `BackupBridge.java` und die Android-Dateiauswahl speichern/lesen nur den **verschlüsselten** Backuptext. Wähle einen lokalen Geräteordner; je nach Android-Dokumentanbieter kann ein externer Speicheranbieter angeboten werden, auch wenn die App lokale Auswahl anfordert.
- **Achtung:** Der weiterhin verfügbare CSV-Export und Import alter JSON-Sicherungen sind **unverschlüsselt**. Nicht öffentlich teilen oder unsicher speichern.
- Beim ersten Update wird altes `localStorage` nach erfolgreicher Verschlüsselung aus dem logischen Speicher entfernt. Verbleibende physische Fragmente älterer WebView-Dateien können nicht garantiert sicher gelöscht werden.
- Eine App-Sperre und Sicherheitsprüfung gegen manipulierte/kompromittierte Geräte stehen noch aus.

## Entwicklerprüfungen der Sicherheitsfunktionen
```bash
python -m unittest discover -s tests -p test_secure_storage_ui.py -v
```
Die neuen Browser-Regressionstests simulieren die **Android-Bridges**; sie sind **kein kryptographischer Android-Integrationstest**. Vor einem Release sind Keystore-Tests auf echten Geräten, Datenmigrationen, die Backup-Wiederherstellung auf einem zweiten Gerät sowie Tests für beschädigte Dateien und Passwörter erforderlich.

## Versions- und Update-Kompatibilität
- `applicationId = com.shadow.haushaltsbuch.plus` (unverändert)
- Aktueller Entwicklungsstand: `versionName = 0.1`, `versionCode = 5` (muss weiter steigen).
- Nächste Entwicklungsnamen: `0.11`, `0.12`, `0.13`, …; erster stabiler Stand `1.0`.
- Früher gab es separat erstellte Test-APKs mit anderen Versionsnamen (z. B. `4.0`).
- **Originalsignatur fehlt in diesem GitHub-Repository.** Eine mit dem üblichen Debug-Schlüssel signierte APK ist **kein installierbares Update** über die alte Test-APK, auch wenn Paketkennung und versionCode stimmen. Vor Datenmigration: bestehende App sichern.

## Android-Projekt bauen

Voraussetzungen: Android SDK mit Plattform 35, JDK 17, Gradle 8.10.2 und Internetzugang **nur während des Entwicklungs-Builds**, um Werkzeuge/Abhängigkeiten zu laden.

```bash
gradle :app:assembleDebug
```

Die APK liegt danach unter `app/build/outputs/apk/debug/`.
Ein Debug-Build ist nicht für den Play Store freigegeben.

Für die Entwicklung und die statischen Prüfungen:

```bash
python -m unittest discover -s tests -p test_project.py -v
node --check app/src/main/assets/assistant.js
```

Für den optionalen Browser-Finanztest muss `playwright` samt Chromium installiert sein:

```bash
python -m unittest discover -s tests -p test_offline_ui.py -v
```

Das GitHub-Actions-Workflow `.github/workflows/android-ci.yml` ist eingerichtet. Ein erfolgreicher Android-SDK-Build auf GitHub und ein Test auf einem echten Smartphone müssen **noch überprüft** werden.

## Wichtige Projektdetails
- Die Paketkennung bleibt konstant, der sichtbare Name trägt keine Versionsnummer.
- Die lokale Datenkennung `de.haushaltsbuch.v1` wird für die spätere Migration beibehalten.
- Bestehende Buchungen und frühere Jahreswerte dürfen bei einem Update nicht verloren gehen.
- Keine Keystores, privaten Nutzerdateien, Backups oder Zugangsdaten in Git einchecken.
- Neue Funktionen erhalten eigene Commits. `main` ist für geprüfte Releases reserviert.

## Nächste Schritte
1. GitHub-Actions-Android-Build und Tests erfolgreich verifizieren; gegebenenfalls Buildfehler korrigieren.
2. Auf einem realen Android-Gerät starten und Datenmigration prüfen.
3. Ursprünglichen Signaturschlüssel sicher klären, bevor eine App als Update verteilt wird.
4. Erst dann `v0.1` releasen und `develop/v0.11` neu anlegen.
