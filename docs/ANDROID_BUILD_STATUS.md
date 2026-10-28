# Android-Build- und Integrationsstatus

Stand: 28.10.2026 | Branch: `develop/v0.1` | **Kein Release**

## Bereits überprüft
- Android-App-ID: `com.shadow.haushaltsbuch.plus` (unverändert).
- App-Name: `Haushaltsbuch` (unverändert).
- Versionsstand: `versionName=0.1`, `versionCode=5`.
- Kotlin 2.4.21 ist veröffentlicht und laut offizieller Kotlin-Kompatibilitätstabelle mit Gradle 8.10.2 sowie Android Gradle Plugin 8.7.3 vereinbar.
- LiteRT-LM-Android 0.18.0 und WorkManager 2.11.2 sind veröffentlichte Bibliotheksversionen.
- Die Kotlin-Engineinitialisierung liegt in einem einzelnen Hintergrund-Executor; `Engine.close()` wird nur nach erfolgreicher `initialize()` verwendet.
- Die LiteRT-Message-Antwort wird über `Message.toString()` abgerufen (Quelle: offizielle Klasse `Message.kt`).
- JavaScript-Syntax der Inline- und Assistant-Skripte geprüft; 30 unabhängige Node-Assertions zu `FinanceFacts` erfolgreich.
- Keine INTERNET-Berechtigung im Projektmanifest.
- Keine Modellgewichte, Keystores oder privaten Finanzdaten im Quellcode.

## Neue Entwicklungsprüfungen (28.10.2026)
- GitHub-Actions-Workflow in drei unabhängige Jobs aufgeteilt: `static`, `android`, `browser`. Ein Gradle-Fehler blockiert damit nicht länger die anderen Ergebnisse.
- Android-Gradle-Datei setzt Java- und Kotlin-Bytecode einheitlich auf Java 17.
- Eine ältere statische Prüfung bezog sich irrtümlich auf `loadedEngine`; sie wurde auf die tatsächliche `preparedEngine`-Variable angepasst.
- Der lokale Modellimport prüft die Metadaten-Dateigröße und bei längeren Kopiervorgängen erneut den freien Gerätespeicher, mit einer 128-MiB-Sicherheitsreserve.
- KI-Modellgewichte (`.litertlm`, `.gguf`, `.safetensors`) sind über `.gitignore` ausgeschlossen. Die statischen Sicherheitsprüfungen testen das.
- Die bestätigten Bibliotheksversionen passen zur bisherigen API-Basis: Kotlin 2.4.21, LiteRT-LM 0.18.0, WorkManager 2.11.2, Android minSdk 24.
- **Achtung:** Es liegt weiterhin kein erfolgreiches Android-SDK-Buildresultat vor. Das Installieren der SDK-Werkzeuge war in dieser Umgebung nicht möglich.

## Weitere geprüfte Korrekturen (28.10.2026)
- **Keine lokale APK-Kompilierung:** In der aktuellen Ausführungsumgebung fehlen Gradle und Android SDK; die benötigten Maven-Server können nicht erreicht werden. Daraus darf kein erfolgreicher Android-Build abgeleitet werden.
- Modellimport-Rückmeldungen werden von der nativen Activity jetzt bis zur Entsperrung zurückgestellt, statt bei einem zwischenzeitlichen Hintergrundwechsel verloren zu gehen (`MainActivity.java`).
- Abgelehnte KI-Anfragen bekommen eine Fehlerantwort, damit der Chat nicht dauerhaft den Status „beschäftigt“ behält.
- Der regelbasierte Assistent verwechselt konzeptionelle Fragen (etwa „Unterschied zwischen Budget und Reserve“) nicht mehr mit Monatsvergleichen. Echte Vergleiche mit Ausgaben oder benannten Monaten bleiben erhalten.
- Das optionale lokale Sprachmodell kann qualitative Fragen auch zusätzlich zu bestehenden Regelauskünften bearbeiten; weiterhin **nur** mit dem Fragewortlaut und bei Bedarf den explizit freigegebenen FinanceFacts-Aggregaten.
- **Direkt ausgeführt:** vier isolierte JavaScript-Assertions zu den neuen Erkennungsfällen erfolgreich; Quellcodeprüfungen für den nativen Rückmeldeweg erfolgreich.
- **Noch nicht direkt ausgeführt:** GitHub-Actions-Android-Build und Browser-Regressionen. Die zugehörigen Tests wurden im Repository und im CI-Workflow ergänzt, aber nur ein echter CI-/Gerätelauf kann den Erfolg belegen.

## Kryptografie-Regressionsprüfung (28.10.2026)
- Neu: `tests/run_portable_backup_crypto.sh` kompiliert den echten `PortableBackup.java` mit JDK 17 und minimalen Android-API-Stubs (`Build.VERSION`, `Base64`). Dieser Test braucht keinen Android-SDK-Download.
- Die Abdeckung umfasst Android-API-Pfad 24 ↔ 35, Unicode-Passwörter, verschlüsselte HBK1-Dateien, ungültige Passwörter, manipulierte GCM-Tags und die Wiederherstellung von automatisch erstellten Backups.
- **Lokal direkt ausgeführt:** zehn unabhängige Kryptografie-Prüfungen gegen den Java-Code unter einem Host-JVM-Testaufbau erfolgreich. Die vollständige neue Repo-Testklasse ist für GitHub Actions eingebunden, aber deren dortiger Lauf wurde noch nicht bestätigt.
- Die temporären 256-Bit-PBKDF2-Schlüssel werden nun auch bei falsch eingegebenen Passwörtern oder beschädigten Sicherungsdateien in einem `finally`-Block überschrieben.
- Einschränkung: Die JVM-Simulation ersetzt nicht Android Keystore, Dokumentanbieter, Dateiberechtigungen, Gerätewechsel oder den vollständigen Android-Build.

## Absicherung unterbrochener KI-Modellimporte (28.10.2026)
- `ModelFileRecovery.java` ist Android-unabhängig und kann mit JDK 17 auf dem Entwicklungsrechner geprüft werden.
- Die App stellt ein altes lokales Modell nach einem Absturz zwischen Umbenennen und Ersetzen wieder her. Eine unvollständige neue Modelldatei wird zugunsten des alten Modells verworfen.
- Die Modelldatei-Prüfsummenmetadaten werden nur nach erfolgreichem Import gespeichert. Misslingt ihre Speicherung, wird der Austausch möglichst zurückgerollt.
- Beim nächsten Start werden übrig gebliebene temporäre `import-*.part`-Dateien entfernt. Ein etwaiger automatischer Rückfall wird im KI-Modellstatus angezeigt.
- Lokaler Host-JDK-Durchlauf einer entsprechenden Implementierung mit **16 Testszenarien erfolgreich**; die vollständige GitHub-Testdatei `tests/jvm/ModelFileRecoveryTest.java` ist zusätzlich in den `static`-Job eingebunden.
- Ein erfolgreicher Android-Gradle-Build und echte Android-Modellimporte sind nach wie vor **nicht bestätigt**.

## Automatische Backups: Fehler bei verlorenem Ordnerzugriff (28.10.2026)
- Der `AutoBackupWorker` führt den täglichen bzw. wöchentlichen WorkManager-Auftrag **einmal pro normaler Periode** aus. Ein dauerhaft ungültiger Ordner oder eine entzogene Schreibberechtigung führt nicht mehr zu wiederholten exponentiellen Kurzzeit-Retries.
- `AutomaticBackup.perform()` dokumentiert das Problem weiterhin in `lastError`. Die Einstellungen zeigen den letzten Fehler und empfehlen, lokalen Zielordner und Schreibrechte erneut auszuwählen.
- WorkManager-`Result.success()` bezeichnet in diesem Fall ausschließlich den Abschluss **des periodischen Ausführungsversuchs** und ist **kein Beleg einer erfolgreichen Backup-Datei**. Tatsächliche Erfolge werden separat in `lastSuccess` gespeichert; eine falsche Erfolgsmeldung bei fehlender Sicherung ist zu vermeiden.
- Ein statischer Regressionstest untersagt `Result.retry()` in `AutoBackupWorker`. Echte Android-Hintergrundausführung muss weiterhin auf Geräten geprüft werden.
- Die Kontoinformation im UI wurde an die native verschlüsselte Speicherung angepasst; der Browser-Testmodus verwendet weiterhin gegebenenfalls unverschlüsselten lokalen Test-Speicher.

## Noch NICHT bestätigt
- [ ] Android-APK mit tatsächlicher SDK-/Gradle-Kompilierung gebaut.
- [ ] GitHub-Actions-Job mit grünem Resultat nachgewiesen.
- [ ] Kotlin-/Java-Interop und AndroidX-Abhängigkeiten in einem echten Android-Projekt kompiliert.
- [ ] Eine reale `.litertlm`-Datei importiert und erfolgreich initialisiert.
- [ ] Echte Modellantwort nach Fingerabdruck-/PIN-Entsperrung.
- [ ] Verschlüsselung, manuelle und automatische Backups, Datenmigration und Wiederherstellung auf zwei Geräten.
- [ ] Signaturmigrationsweg für bisher installierte Test-APKs.
- [ ] RAM-/Performance-Messung, deutsche/arabische Modellqualität, Qualität generierter Finanzantworten.

## Build auf einem Entwicklungsrechner / GitHub Actions

Benötigt:
- Android SDK 35 inklusive Platform/Build Tools und Gradle Android SDK-Lizenzen
- JDK 17
- Gradle 8.10.2
- Internetzugang nur während des BUILDs für Google Maven/Gradle-Dependencies
- Für Unit-/Browser-Regression: Python 3, Node 22, Playwright/Chromium

```bash
python -m unittest discover -s tests -p test_project.py -v
node --check app/src/main/assets/assistant.js
node --check app/src/main/assets/finance-facts.js
node tests/test_finance_facts.cjs
gradle --no-daemon :app:assembleDebug --stacktrace
```

Das Repository hat bereits den Workflow `.github/workflows/android-ci.yml` (Push nach develop/** und PR nach main). GitHub-Actions-Läufe konnten in der aktuellen Sitzung nicht als erfolgreich bestätigt werden. Die CI-Datei oder ein Commit allein beweisen **keinen** erfolgreichen Build. Falls keine Läufe erscheinen: GitHub Actions-Berechtigungen prüfen.

Offizielle Dokumentation:
- Kotlin/AGP-Kompatibilität: https://kotlinlang.org/docs/gradle-configure-project.html
- LiteRT-LM Kotlin: https://github.com/google-ai-edge/LiteRT-LM/blob/main/docs/api/kotlin/getting_started.md
- LiteRT-LM Message: https://github.com/google-ai-edge/LiteRT-LM/blob/main/kotlin/java/com/google/ai/edge/litertlm/Message.kt
- WorkManager: https://developer.android.com/jetpack/androidx/releases/work

## Wichtige Freigaberegel
`main` und ein Release-Tag dürfen erst nach erfolgreichem Build, Gesamt-Akzeptanztest und gesicherter Signatur-/Datenmigration geändert werden. Debug-APKs aus GitHub Actions sind nicht automatisch Updates bestehender, anders signierter Installationen. Der ursprüngliche Signaturschlüssel gehört niemals in GitHub.
