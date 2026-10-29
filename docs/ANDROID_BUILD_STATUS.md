# Android-Build- und Integrationsstatus

Stand: 28.10.2026 | Branch: `develop/v0.1` | **Kein Release**

## Aktuelle Android-Emulator-Integrationstests (29.10.2026)

- **Bestätigt:** [GitHub Actions #40710478290](https://github.com/ShadowOne21/Haushaltbuch/actions/runs/40710478290) und [#40730703753](https://github.com/ShadowOne21/Haushaltbuch/actions/runs/40730703753) mit jeweils erfolgreich abgeschlossenen CI-Jobs, einschließlich der Android-29-Emulatorprüfungen.
- **Bestätigt:** Echter Android Keystore auf dem Emulator, AES-GCM-Manipulationsschutz, portable passwortgeschützte HBK1-Backups und gesperrter Start ohne Gerätesperre.
- **Neu, noch nicht als bestanden bestätigt:** `AppLockWithPinInstrumentedTest.java` und `tests/run_android_pin_lock.sh`: unabhängiger Android-29-Emulator mit temporärer Geräte-PIN (ohne Geräte-PIN-Sicherung zu verändern oder Nutzergeräte anzufassen).
- **Neu, noch nicht als bestanden bestätigt:** `LocalLlmInstrumentedTest.java`: Kotlin-Laufzeit ohne Modell, Ablehnung externer URLs und geordneter Fallback.
- **Neu, noch nicht als bestanden bestätigt:** `SecureStorageInstrumentedTest.java` prüft zusätzlich, dass eine neue Store-Instanz den alten verschlüsselten Datensatz lesen kann und abgelehnte/leere/zu große Schreibvorgänge die gespeicherten Daten erhalten.
- **Grenzen:** Eine echte Anmeldung nach PIN-Eingabe oder per Fingerabdruck, ein tatsächlicher `.litertlm`-Inferenzlauf, SAF-/WorkManager-Backups und der Update-/Signaturpfad sind weiterhin nicht nachgewiesen.

## Nachgewiesener GitHub-Android-Build (28.10.2026)

- [x] [GitHub Actions Run #40707208290](https://github.com/ShadowOne21/Haushaltbuch/actions/runs/40707208290), Commit `d9e495c`: **alle drei Jobs erfolgreich**.
- [x] `Build Android debug APK (not a release)`: `gradle --no-daemon :app:assembleDebug --stacktrace` erfolgreich.
- [x] `Python and JavaScript checks`: erfolgreich, einschließlich JVM-Backup-Kryptografie und Modell-Crash-Recovery.
- [x] `Offline UI regression tests`: erfolgreich, einschließlich IBAN-Datenschutzprüfung.
- [x] Es existiert das GitHub-Artefakt `haushaltsbuch-debug-only-not-a-signed-release` (Artefakt-ID `12823349927`, rund 26,9 MB komprimiert).
- [x] Die APK-Inhaltsprüfung `tests/verify_debug_apk.sh` wurde im [Lauf #40708040956](https://github.com/ShadowOne21/Haushaltbuch/actions/runs/40708040956) erfolgreich durchgeführt.
- [ ] Auf einem echten Android-Gerät: Appstart, Gerätesperre, Verschlüsselung, automatische Backups, Import, Rücksicherung und LiteRT-Modelllauf.
- [ ] Signaturkompatibilität zu früheren Test-APKs und sicherer Migrationsweg.

Ein erfolgreicher **Debug-Build ist kein Release**. Die Debug-Signatur kann vom Schlüssel älterer Installationen abweichen. Die Debug-APK ist noch kein zugesichertes Update.

## Bereits überprüft
- Android-App-ID: `com.shadow.haushaltsbuch.plus` (unverändert).
- App-Name: `Haushaltsbuch` (unverändert).
- Versionsstand: `versionName=0.1`, `versionCode=7` (neu im separaten Entwicklungsbranch mit Budgets; kein freigegebenes Update).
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
- **Aktualisierung:** Der vollständige Android-Debug-Build auf GitHub Actions ist erfolgreich (Run #40707208290). Die lokale Container-Umgebung hat selbst weiterhin kein Android SDK.

## Weitere geprüfte Korrekturen (28.10.2026)
- **Keine lokale APK-Kompilierung:** In der aktuellen Ausführungsumgebung fehlen Gradle und Android SDK; die benötigten Maven-Server können nicht erreicht werden. Daraus darf kein erfolgreicher Android-Build abgeleitet werden.
- Modellimport-Rückmeldungen werden von der nativen Activity jetzt bis zur Entsperrung zurückgestellt, statt bei einem zwischenzeitlichen Hintergrundwechsel verloren zu gehen (`MainActivity.java`).
- Abgelehnte KI-Anfragen bekommen eine Fehlerantwort, damit der Chat nicht dauerhaft den Status „beschäftigt“ behält.
- Der regelbasierte Assistent verwechselt konzeptionelle Fragen (etwa „Unterschied zwischen Budget und Reserve“) nicht mehr mit Monatsvergleichen. Echte Vergleiche mit Ausgaben oder benannten Monaten bleiben erhalten.
- Das optionale lokale Sprachmodell kann qualitative Fragen auch zusätzlich zu bestehenden Regelauskünften bearbeiten; weiterhin **nur** mit dem Fragewortlaut und bei Bedarf den explizit freigegebenen FinanceFacts-Aggregaten.
- **Direkt ausgeführt:** vier isolierte JavaScript-Assertions zu den neuen Erkennungsfällen erfolgreich; Quellcodeprüfungen für den nativen Rückmeldeweg erfolgreich.
- **Inzwischen direkt ausgeführt:** GitHub Actions hat Android-Debug-Kompilierung und Browser-Regressionen erfolgreich abgeschlossen (Run #40707208290). Echte Android-Geräte- und Modellinferenztests stehen weiterhin aus.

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
- **Der Android-Gradle-Build ist nun erfolgreich bestätigt** (Run #40707208290). Echte Android-Modellimporte und Gerätetests stehen weiterhin aus.

## Automatische Backups: Fehler bei verlorenem Ordnerzugriff (28.10.2026)
- Der `AutoBackupWorker` führt den täglichen bzw. wöchentlichen WorkManager-Auftrag **einmal pro normaler Periode** aus. Ein dauerhaft ungültiger Ordner oder eine entzogene Schreibberechtigung führt nicht mehr zu wiederholten exponentiellen Kurzzeit-Retries.
- `AutomaticBackup.perform()` dokumentiert das Problem weiterhin in `lastError`. Die Einstellungen zeigen den letzten Fehler und empfehlen, lokalen Zielordner und Schreibrechte erneut auszuwählen.
- WorkManager-`Result.success()` bezeichnet in diesem Fall ausschließlich den Abschluss **des periodischen Ausführungsversuchs** und ist **kein Beleg einer erfolgreichen Backup-Datei**. Tatsächliche Erfolge werden separat in `lastSuccess` gespeichert; eine falsche Erfolgsmeldung bei fehlender Sicherung ist zu vermeiden.
- Ein statischer Regressionstest untersagt `Result.retry()` in `AutoBackupWorker`. Echte Android-Hintergrundausführung muss weiterhin auf Geräten geprüft werden.
- Die Kontoinformation im UI wurde an die native verschlüsselte Speicherung angepasst; der Browser-Testmodus verwendet weiterhin gegebenenfalls unverschlüsselten lokalen Test-Speicher.

## Noch NICHT bestätigt
- [x] Android-Debug-APK mit tatsächlicher SDK-/Gradle-Kompilierung gebaut (Run #40707208290).
- [x] GitHub-Actions-Jobs erfolgreich (alle drei im Run #40707208290).
- [x] Kotlin-/Java-Interop und AndroidX-Abhängigkeiten im Debug-APK-Build erfolgreich kompiliert.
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

Das Repository hat bereits den Workflow `.github/workflows/android-ci.yml` (Push nach develop/** und PR nach main). Der erfolgreiche GitHub-Actions-Lauf #40707208290 zeigt die vollständige Android-Debug-Kompilierung sowie grüne Browser- und statische Tests. Für den neuen APK-Inhaltscheck die Folge-Läufe auf [GitHub Actions](https://github.com/ShadowOne21/Haushaltbuch/actions) prüfen.

Offizielle Dokumentation:
- Kotlin/AGP-Kompatibilität: https://kotlinlang.org/docs/gradle-configure-project.html
- LiteRT-LM Kotlin: https://github.com/google-ai-edge/LiteRT-LM/blob/main/docs/api/kotlin/getting_started.md
- LiteRT-LM Message: https://github.com/google-ai-edge/LiteRT-LM/blob/main/kotlin/java/com/google/ai/edge/litertlm/Message.kt
- WorkManager: https://developer.android.com/jetpack/androidx/releases/work

## Wichtige Freigaberegel
`main` und ein Release-Tag dürfen erst nach erfolgreichem Build, Gesamt-Akzeptanztest und gesicherter Signatur-/Datenmigration geändert werden. Debug-APKs aus GitHub Actions sind nicht automatisch Updates bestehender, anders signierter Installationen. Der ursprüngliche Signaturschlüssel gehört niemals in GitHub.

## Neue Aufbewahrungsfunktion (28.10.2026; noch nicht auf Android bestätigt)
- Auf dem Entwicklungsbranch sind Aufbewahrungsgrenzen von 7/14/30 Dateien auswählbar; die Begrenzung gilt nur für die aktive automatische Backup-Konfiguration.
- Jede neu angelegte HBK1-Datei wird nach dem Schließen erneut über den Android-Dokumentanbieter gelesen und vollständig mit den geschriebenen Bytes verglichen. Ohne erfolgreiche Prüfung werden keine älteren Sicherungen gelöscht.
- Für automatische Löschung kommen nur die von der App gespeicherten Dokument-URIs in Frage. Es findet keine Dateisuche im Nutzerordner statt. Vor dem Löschen werden Anbieter, Dokument-URI, unveränderter automatisch erzeugter Dateiname und MIME-Typ verifiziert. Umbenannte und manuell erzeugte Dateien bleiben unberührt.
- Der Schutz ist ausdrücklich konservativ: fehlende Berechtigungen und fehlgeschlagene Löschungen führen zu einer Statuswarnung statt zum Löschen weiterer Dateien. Backup-Dateien früherer Konfigurationen werden nicht nachträglich beseitigt.
- JVM-Verhaltenstest `bash tests/run_backup_retention.sh`, statische Projektverträge und simulierte Android-UI-Regression sind in den GitHub-CI-Workflow aufgenommen; ein erfolgreicher neuer CI-Lauf und der native Android-Gerätetest sind noch offen.

## Kalenderbasierte automatische Sicherungen (28.10.2026; Entwicklung, nicht freigegeben)

- [x] Der zuvor starre periodische WorkManager-Auftrag wurde durch eine Folge einzeln geplanter WorkManager-Aufträge ersetzt. Nach jeder Sicherung wird anhand von Wochentag, Uhrzeit und aktueller Gerätezeitzone der nächste lokale Termin bestimmt.
- [x] Die App empfängt `TIME_SET`, `TIMEZONE_CHANGED` und `BOOT_COMPLETED`, um den aktuell geplanten Termin neu zu berechnen. Der alte periodische Auftrag wird beim Appstart nach dem Update migriert.
- [x] Veraltete Worker können durch einen persistierten Zufallstoken (`scheduleGeneration`) keinen zusätzlichen Folgeauftrag erzeugen. Der Token enthält keine Finanzdaten.
- [x] Die Einstellungen zeigen den nächsten geplanten Startzeitpunkt, ohne die Android-Ausführung minutengenau zu versprechen.
- [x] Lokal 14 konkrete Java-Zeitfalltests bestanden: Sommer-/Winterzeit, nicht existierende lokale 02:30 Uhr, Rückkehr zu 02:30 Uhr am Folgetag, Wochenintervalle und Europa/Berlin, New York und Tokio.
- [x] Der vollständige Repository-Host-JVM-Test `bash tests/run_backup_schedule.sh` und aktualisierte Projektverträge sind im GitHub-Actions-Workflow eingebunden.
- [ ] Für diesen Stand fehlen bestätigter neuer Gradle-/Emulator-Lauf sowie reale Android-Tests für WorkManager nach Zeit-/Zeitzonenänderungen, Energiesparmodus und Geräte-Neustart.
- [ ] Eine Hintergrundausführung exakt zur Soll-Uhrzeit kann wegen Android-Doze/WorkManager nicht versprochen werden.

Siehe offizielle Android-Dokumentation: https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work und https://developer.android.com/develop/background-work/background-tasks/broadcasts/broadcast-exceptions


## Sparziele (29.10.2026, Entwicklung, nicht freigegeben)
- Sparziele sind lokal gespeicherte Fortschrittsnotizen, keine Kontoübertragungen oder Finanzbuchungen.
- Integer-Cent-Zielbetrag, gesparter Betrag und optionales Wunschdatum; bestehende verschlüsselte Speicherung und HBK1-Backup umfassen auch `savingsGoals`.
- Ältere Schema-2-Backups ohne `savingsGoals` bleiben importierbar. Ungültige Sparziele sperren das Laden/den Import statt Daten still zu ersetzen.
- `versionCode=9`, `versionName=0.1`. Signatur, Migration auf Altinstallationen und realer Gerätetest weiterhin offen.
- CI-Ergebnis für diese Funktion ist gesondert zu bestätigen.


## Sparziel-Historie (29.10.2026, Entwicklungsbranch)

- Jede neue manuelle Sparbewegung enthält eine eindeutige Kennung, gültiges Datum, vorzeichenbehaftete Integer-Cent-Differenz und optionale Notiz (max. 120 Zeichen).
- Bisherige gespeicherte Beträge ohne Einzelbuchungen bleiben als undatierter Anfangsbestand erhalten; es werden keine historischen Datumsangaben erfunden.
- Änderungen erzeugen neue Historieneinträge. Korrekturen erfolgen durch Gegenbuchung, nicht durch unbemerkte Änderung vorhandener Einträge.
- Datenmodell validiert den rekonstruierten Endbestand und weist doppelte IDs, ungültige Daten, übermäßige History sowie negative Zwischenbestände zurück. Import/Start werden bei ungültigem Ledger abgebrochen.
- Sparzieländerungen sind von echten Buchungen und Kontobewegungen getrennt. Bereits bestehender Keystore und HBK1 enthalten die History-Daten im bisherigen Schema 2.
- Test-APK: versionCode 8, sichtbarer App-Name unverändert, kein Release. Echte Migration/Signatur-Kompatibilität weiterhin offen.


## Sparziel-Prognose (29.10.2026; Entwicklung, nicht freigegeben)
- Pro Sparziel ist eine optionale monatliche Sparrate in Integer-Cent speicherbar (0 = kein Plan), auch mit Altbeständen und vorhandener Historie.
- Reine Offline-Prognose: ab dem 1. des nächsten Kalendermonats, konstante Zahlung je Monat, ohne Zinsen, weitere Entnahmen, Gebühr oder Inflation; kein Hintergrundauftrag und keine automatische Überweisung.
- Berechnet verbleibende Cent, nötige volle Monate und den ersten Tag des rechnerischen Zielmonats; optionaler Wunschdatum-Vergleich. Sehr langfristige Prognosen (>100 Jahre) bekommen keine konkrete Datumsbehauptung.
- Planänderungen beeinflussen weder die echte Buchhaltung noch Sparhistorie oder aktuellen Sparstand. Der optionale Wert reist im bestehenden Keystore-/HBK1-Datenformat mit; ältere Backups ohne Feld bleiben importierbar.
- Debug-APK: versionCode 10, versionName 0.1. Für die neuen Änderungen sind abschließender CI-Lauf, Signatur-/Migrationstest und reale Gerätetests erforderlich.


## In-App-Fälligkeitserinnerungen (29.10.2026; Entwicklung, kein Release)

- Bisherige jährliche Fixkosten erhalten optional Fälligkeitstag 1–31 und einen Vorlauf in Tagen. Im Februar und in 30-Tage-Monaten wird auf den letzten Monatstag begrenzt.
- Die App zeigt offene, heutige und bis 30 Tage überfällige Termine beim Öffnen an. Das Abhaken ist monatsbezogen und bedeutet ausdrücklich keine Bankzahlung; echte Buchungen bleiben unberührt.
- Erinnerungen laufen offline, aber **keine Android-Systembenachrichtigungen bei geschlossener App** und keine Hintergrundalarme. Derzeit keine neue Android-Berechtigung.
- Alte Daten ohne Fälligkeit bleiben ohne Erinnerung; das Feld `fixedReminders` ist optional beim Altimport. Validierung für Fälligkeiten, eindeutige Monatsbestätigungen und Restore. Entfernen eines Fixkosteneintrags entfernt zugehörige Abhak-Daten.
- Neue Debug-APK mit versionCode 10, versionName 0.1. Reale Gerätesicherung, Installationsupdate/Signatur und neue CI-Prüfung noch offen.

- Bearbeiten des Fälligkeitstages oder Monatsbereichs setzt die zugehörigen Abhak-Markierungen zurück, damit geänderte Fälligkeiten nicht unsichtbar bleiben.
