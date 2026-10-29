# Haushaltsbuch – Android (Entwicklungsstand 0.1)

**Status: Entwicklungsbranch, kein freigegebenes Release.**
Der sichtbare App-Name bleibt immer **Haushaltsbuch**.
GitHub: `ShadowOne21/Haushaltbuch` – der Repository-Name hat kein zweites „s“.
Verbindliche Regeln stehen in [PROJECT_RULES.md](PROJECT_RULES.md).
Der weitere Plan steht in [GitHub Issue #1](https://github.com/ShadowOne21/Haushaltbuch/issues/1).
Technisch geprüfte Versionen und offene Android-Build-Punkte: [Build-Status](docs/ANDROID_BUILD_STATUS.md).

## Gegenwärtig implementiert
- Lokale Einnahmen, Ausgaben, Kategorien und Monats-/Jahresansichten
- Fixkosten und fixe Einnahmen je Jahr und Monatszeitraum
- Optionale In-App-Zahlungserinnerungen für bestehende jährliche Fixkosten: Fälligkeitstag 1–31, Vorlauf 0–30 Tage, Anzeige für den aktuellen Zeitraum sowie monatlich getrenntes Abhaken. 29.–31. wird im kurzen Monat auf Monatsende begrenzt. Keine Systembenachrichtigung bei geschlossener App, kein Zahlungsauftrag oder doppelte Ausgabenbuchung. Status gehört zu verschlüsseltem Speicher und Backups.
- Manuell verwaltete Bankkonten, Bargeld und Umbuchungen
- Monatsbudgets und Ausgabenlimits je Kategorie und Monat mit Cent-genauer Berechnung, 80-%-Hinweis und Überschreitungswarnung. Ausgaben enthalten geplante Fixkosten und Netto-Buchungen ohne Umbuchungen; Limitdaten gehören zu den verschlüsselten App-Daten und HBK1-Backups.
- Manuell verwaltete Sparziele: Name, Zielbetrag, Wunschdatum, gesparter Betrag, Fortschritt und Restbetrag. Datierte Einzahlungen und Entnahmen mit optionalen Notizen erscheinen in einer lokalen Historie. Vorherige Beträge ohne Historie bleiben als undatierter Anfangsbestand erhalten. Optionaler Monatssparplan je Ziel mit deterministischer Offline-Prognose (erste angenommene Zahlung am 1. des nächsten Monats, ohne Zinsen/Entnahmen). Keine automatische Kontobewegung, keine Doppelzählung. Die Daten werden verschlüsselt und mit HBK1 gesichert.
- Einträge bearbeiten und nach Bestätigung löschen
- Regelbasierter Offline-Finanzassistent für definierte Fragen
- Zusätzliche read-only FinanceFacts-Schnittstelle für Jahresvergleiche und Monatsverläufe mit expliziten Datenlücken (Vorbereitung auf generative Offline-KI)
- Verschlüsselte Android-Datenspeicherung über **Android Keystore + AES-256-GCM + AtomicFile**
- Wiederkehrende Offline-Backups dokumentieren verlorene Ordnerberechtigungen im Status und vermeiden ständige Wiederholungsversuche (neuer Entwicklungsstand)
- Passwortverschlüsselte **manuelle** Backups (HBK1: AES-256-GCM, PBKDF2-HMAC-SHA256 mit 310.000 Iterationen, zufälliger Salt/Nonce)
- Offline-Dateiauswahl für das verschlüsselte Backup und dessen Wiederherstellung
- Migration bisheriger unverschlüsselter WebView-Daten beim ersten erfolgreichen Start (Original erst danach logisch entfernt)
- Unterbrochene lokale KI-Modellimporte werden beim App-Neustart erkannt; das vorherige Modell wird gegebenenfalls wiederhergestellt und temporäre Dateien entfernt

**Noch nicht bereitgestellt:** eine geprüfte generative KI mit Modellgewichten und eine native Room-Datenbank. **LiteRT-LM ist jetzt als lokale CPU-Laufzeit mit manuellem Modellimport im Quellcode eingebunden**, aber es ist kein Sprachmodell enthalten, und reale Gerätetests stehen aus (Android-Debug-APK inzwischen erfolgreich kompiliert). Automatische Backups und App-Sperre sind im Code enthalten; die echte Keystore-Verschlüsselung und der gesperrte Start ohne Geräte-PIN wurden auf einem Android-29-Emulator erfolgreich geprüft. Reale Gerätetests und der vollständige PIN-Anmeldefluss stehen aus.

**Sicherheitsstatus:** Die neue verschlüsselte Datenspeicherung und Backup-Funktion wurden in den Quellcode integriert, sind aber **noch nicht auf realen Android-Geräten geprüft**. Die Android-Debug-APK ist erfolgreich durch Gradle kompiliert worden; das ersetzt weder Geräte- noch Sicherheits-Integrationstests. Deshalb weiterhin **kein Einsatz für sensible Onlinebanking-Zugangsdaten**. Der Browser-Testmodus kann weiterhin `localStorage` für Testdaten nutzen; die native APK benötigt den Keystore-Bridge. Die App fordert keine `INTERNET`-Berechtigung an.



## Offline-Finanzassistent – Stand und nächster Schritt

- `assistant.js` beantwortet bekannte Finanzfragen weiterhin **regelbasiert** vollständig offline.
- `finance-facts.js` stellt **nur berechnete, unveränderliche Aggregate** bereit. Der Chat kann jetzt Jahresvergleiche und Monatsverläufe mit Hinweisen auf fehlende Daten ausgeben. Änderungen an Buchungen und Zugriff auf Konto-IDs/IBANs sind nicht Teil dieser Schnittstelle.
- Neue Chat-Kurzbefehle: **Jahresvergleich** und **Monatsverlauf**.
- Automatische Entwicklerprüfungen: `node tests/test_finance_facts.cjs`; ein lokaler isolierter JavaScript-Test hat 30 Prüfungen bestanden.
- **Neu: native LiteRT-LM-Laufzeit 0.18.0** (CPU) mit lokalem `.litertlm`-Import, SHA-256-Prüfsumme und optionaler generativer Erklärung. Ein Modell muss vom Nutzer separat legal bezogen und manuell ausgewählt werden. Ohne Modell bleibt der Regelassistent nutzbar. Die Laufzeit ist im Code, und wurde beim Android-Debug-Build erfolgreich kompiliert. Eine echte Modellantwort auf dem Handy ist **noch nicht nachgewiesen**. Antworten des Modells sind unverifiziert; Ziffern und Währungsausdrücke werden in generierten Antworten vorsorglich unterdrückt.
- Siehe [Offline-LLM-Architektur](docs/OFFLINE_LLM_ARCHITEKTUR.md) für Modellimport, Datenschutz und benötigte Android-Tests.

## Sicherheits- und Backup-Architektur (Entwicklungsstand)
- `SecureStore.java` speichert Finanzdaten verschlüsselt unter `getNoBackupFilesDir()`. Ein nicht lesbarer Speicher sperrt Änderungen, statt Daten durch leere Datensätze zu ersetzen.
- Der Keystore-Schlüssel kann nicht als Backup exportiert werden. Für Gerätewechsel müssen stattdessen **passwortgeschützte HBK1-Sicherungen** erstellt werden.
- `PortableBackup.java` übernimmt portable AES-GCM-Verschlüsselung. Das Wiederherstellungspasswort wird nicht in der App gespeichert. Falsche Passwörter oder veränderte Dateien werden abgewiesen.
- `BackupBridge.java` und die Android-Dateiauswahl speichern/lesen nur den **verschlüsselten** Backuptext. Wähle einen lokalen Geräteordner; je nach Android-Dokumentanbieter kann ein externer Speicheranbieter angeboten werden, auch wenn die App lokale Auswahl anfordert.
- **Achtung:** Der weiterhin verfügbare CSV-Export und Import alter JSON-Sicherungen sind **unverschlüsselt**. Nicht öffentlich teilen oder unsicher speichern.
- Beim ersten Update wird altes `localStorage` nach erfolgreicher Verschlüsselung aus dem logischen Speicher entfernt. Verbleibende physische Fragmente älterer WebView-Dateien können nicht garantiert sicher gelöscht werden.
- Eine native App-Sperre durch Biometrie/Geräte-PIN ist jetzt im Entwicklungsbranch implementiert; eine Sicherheitsprüfung gegen kompromittierte Geräte steht noch aus.

## Native App-Sperre (29.10.2026 – Android-29-Emulatortests erweitert)

- Die App verlangt eine **bereits konfigurierte sichere Android-Bildschirmsperre** (PIN, Muster oder Passwort). Ohne sichere Gerätesperre bleiben die Finanzdaten in der App verschlossen. Eine eigene App-PIN wird **nicht** gespeichert.
- Android 11 und neuer: `androidx.biometric:biometric:1.1.0` verwendet `BIOMETRIC_STRONG | DEVICE_CREDENTIAL`, also starke Biometrie oder die Geräte-PIN.
- Android 9–10: starke Biometrie, falls verfügbar, mit System-PIN als Alternative. Android 7–8: Bestätigung über die sichere Android-Gerätesperre.
- `AppLockController.java` startet die Authentifizierung vor dem ersten Laden der WebView. Beim Wechsel in den Hintergrund wird die Finanzansicht sofort ausgeblendet und beim erneuten Öffnen eine Anmeldung verlangt.
- `FLAG_SECURE` erschwert Screenshots, Bildschirmaufnahmen und Einblicke über die Liste zuletzt verwendeter Apps.
- Verschlüsselte Backups laufen weiterhin über den unabhängigen Hintergrunddienst: Die App-Sperre verhindert **nur den Zugriff auf die Benutzeroberfläche** und ist kein Ersatz für die verschlüsselte Speicherung oder einen hardware-authentifizierten Schlüssel pro Datenlesevorgang.
- JavaScript-Rückmeldungen von Android-Dateiauswahl und Backup-Setup werden bei gesperrter Anzeige bis zur Entsperrung zurückgestellt.
- **Verpflichtende Tests vor Freigabe:** Fingerabdruck/Face/PIN, fehlende Geräte-PIN, Abbruch, Rückkehr aus Hintergrund, Bildschirmaufnahme, Android 7–15+ sowie Dateien auswählen bei zwischenzeitlicher Sperre. Ein erfolgreicher Android-Build und Emulatorprüfungen sind bestätigt. Reale Smartphone-Tests, erfolgreicher PIN-Anmeldefluss und Gerätewechsel bleiben offen.

## Automatische verschlüsselte Offline-Backups (neu im Entwicklungsbranch)
- `AutomaticBackup.java`, `BackupSchedule.java` und `AutoBackupWorker.java` nutzen Android WorkManager 2.11.2 mit **einmaligen, verketteten Aufträgen**, deren nächste Ausführung nach jedem Backup-Versuch anhand der aktuellen lokalen Kalenderzeit berechnet wird. Damit bleibt das gewünschte Zeitfenster bei normalen Sommer-/Winterzeitwechseln erhalten (kein starres 24-Stunden-Intervall).
- Einstellbar unter **Mehr → Automatische Sicherung einstellen**: Häufigkeit, Wochentag, Uhrzeit, Passwort (mindestens zwölf Zeichen), lokaler Zielordner. **Aus** beendet den Wiederholungsauftrag.
- Die Android-Dateiauswahl fordert dauerhafte Schreibberechtigung für einen Ordner des **lokalen Android-Speicheranbieters** an. Cloud-Dokumentanbieter sind für die automatische Sicherung nicht erlaubt.
- Das Passwort wird **nicht** dauerhaft gespeichert. Ein daraus per PBKDF2-HMAC-SHA256 abgeleiteter Schlüssel wird zusätzlich mit einem separaten AES-GCM-Key aus dem Android Keystore geschützt. Die selbst erzeugten `.hbk`-Dateien bleiben durch Eingabe des ursprünglichen Passworts wiederherstellbar.
- Jeder Backup-Lauf liest die Finanzdaten direkt aus dem nativen verschlüsselten Speicher, erstellt ein passwortgeschütztes HBK1-Dokument und schreibt es über den Android-Speicheranbieter. Es ist kein WebView, Netzwerk oder KI-Server dafür erforderlich.
- Statusanzeige: gewünschte Planung, letzte erfolgreiche Sicherung und Fehlermeldung ohne sensible Finanzdaten.
- **Sommerzeit und Zeitzonen:** `BackupClockReceiver.java` nimmt System-Broadcasts für Uhrzeit-/Zeitzonenänderungen und Neustarts entgegen, berechnet die nächste lokale Sollzeit neu und ersetzt veraltete Aufgaben. Bei normalen Kalenderwechseln berechnet jeder Worker den nächsten Tag/Wochentag von Grund auf. Bei einer **nicht existierenden Uhrzeit** während des Frühjahrswechsels (z. B. 02:30 Uhr) wird der Termin einmalig auf 03:30 Uhr verschoben; am folgenden Tag wird wieder 02:30 Uhr verwendet. Der alte periodische Hintergrundauftrag wird beim ersten Appstart nach dem Update migriert; das Passwort wird dazu nicht erneut benötigt.
- **Statusanzeige:** Unter `Mehr → Automatische Sicherung einstellen` zeigt die App den **nächsten geplanten Start** zusätzlich zum letzten erfolgreichen Backup. Dieser Wert ist eine Planung, **keine zugesicherte Ausführungszeit**.
- **Kein punktgenauer Zeitpunkt:** Android kann WorkManager-Aufträge wegen Energiesparen, ausgeschaltetem Gerät oder Betriebssystembegrenzungen später starten oder unterbrechen. Eine exakt minutengenaue Hintergrundsicherung kann nicht garantiert werden; bei Verzögerung wird der folgende Termin anhand der aktuellen Uhrzeit neu geplant.
- **Automatische Aufbewahrungsgrenze:** Unter **Mehr → Automatische Sicherung einstellen** kann gewählt werden, ob höchstens **7, 14 oder 30** automatische Dateien der aktuellen Konfiguration erhalten bleiben (Standard: 14). Erst nach einem erfolgreichen Backup-Lauf und einer vollständigen Byte-für-Byte-Leseprüfung der neu geschriebenen Datei werden ältere Dateien geprüft und gegebenenfalls gelöscht.
- **Sichere Löschgrenze:** Die App enumeriert keine Benutzerordner und löscht keine manuellen Backups. Sie merkt sich ausschließlich selbst erstellte Dokument-URIs der aktuellen Konfiguration und prüft unmittelbar vor dem Löschen lokalen Speicheranbieter, Dateiname und Dateityp. Umbenannte Dateien, manuell angelegte Dateien und automatische Sicherungen aus früheren Konfigurationen werden nicht gelöscht. Sind Dateizugriff oder Löschberechtigung entzogen, bleiben Dateien bestehen und die App zeigt einen Fehler im Status.
- **Rest-Risiko:** Nach Neuinstallation, geänderter Konfiguration, Absturz zwischen Dateischreiben und Eintrag in die interne Liste oder fehlerhaften Löschvorgängen können zusätzliche Backup-Dateien zurückbleiben. Der Benutzer muss den Speicherverbrauch gelegentlich kontrollieren.
- **Sicherheitstradeoff:** Damit Sicherungen bei geschlossener App möglich sind, ist der geschützte abgeleitete Schlüssel ohne erneute Biometrie abrufbar. Das schützt vor Klartext auf dem Datenträger, aber nicht vollständig vor einem kompromittierten/entsperrten Android-System.
- **Noch nicht nachgewiesen für diesen Entwicklungsstand:** neuer Android-Gradle-Build, System-Broadcast-Neuplanung, native SAF-Ordnerrechte samt Lösch-/Leseprüfung, tatsächliche WorkManager-Hintergrundaustführung und Wiederherstellung auf einem realen Gerät. Für einen älteren Entwicklungsstand wurde bereits eine Debug-APK gebaut; der neue CI-Lauf muss separat bestätigt werden. Das ist kein fertiger Sicherheitsnachweis.

## Kalenderzeit- und Sommerzeit-Tests

Der neue Host-JDK-Test überprüft die tatsächliche produktive `BackupSchedule.java` ohne Android SDK (16 Assertions, darunter die Frühjahrs- und Herbstumstellung sowie Europe/Berlin, America/New_York und Asia/Tokyo):

```bash
bash tests/run_backup_schedule.sh
```

Eine lokal ausgeführte, inhaltlich entsprechende Java-Testreihe mit 14 Zeitpunkten war erfolgreich; CI muss für den vollständigen Repository-Test noch separat bestätigt werden.

## Entwicklerprüfungen der Sicherheitsfunktionen
```bash
python -m unittest discover -s tests -p test_secure_storage_ui.py -v
```
Die neuen Browser-Regressionstests simulieren die **Android-Bridges**; sie sind **kein kryptographischer Android-Integrationstest**. Vor einem Release sind Keystore-Tests auf echten Geräten, Datenmigrationen, die Backup-Wiederherstellung auf einem zweiten Gerät sowie Tests für beschädigte Dateien und Passwörter erforderlich.

## Versions- und Update-Kompatibilität
- `applicationId = com.shadow.haushaltsbuch.plus` (unverändert)
- Aktueller Entwicklungsstand: `versionName = 0.1`, `versionCode = 10` (gestiegen für die neue Test-APK; muss bei weiteren Builds/Versionen weiter steigen).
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

Auch die portable Backup-Verschlüsselung wird ohne Android SDK durch einen JVM-Test geprüft. Er kompiliert den tatsächlich verwendeten `PortableBackup.java` mit ausschließlich zwei minimalen Android-Test-Stubs:

```bash
bash tests/run_portable_backup_crypto.sh
```

Die Tests prüfen manuelle und zeitgesteuerte HBK1-Sicherungen, AES-GCM-Manipulationsschutz, falsche Passwörter, zufällige Nonces und den PBKDF2-Schlüsselvergleich zwischen simulierten Android-7- und neueren API-Pfaden. Das ist **kein Ersatz für echte Android-Keystore- oder SAF-Dateitests**.

Für die Entwicklung und die statischen Prüfungen:

```bash
python -m unittest discover -s tests -p test_project.py -v
node --check app/src/main/assets/assistant.js
```

Für den optionalen Browser-Finanztest muss `playwright` samt Chromium installiert sein:

```bash
python -m unittest discover -s tests -p test_offline_ui.py -v
```

GitHub Actions prüft jetzt in drei unabhängigen Jobs: `static` (Finanz- und Projektverträge), `android` (Debug-APK-Kompilierung) und `browser` (Offline-Oberflächentests). Der erste erfolgreiche Lauf war [#40707208290](https://github.com/ShadowOne21/Haushaltbuch/actions/runs/40707208290): **3/3 Jobs grün**. Das GitHub-Actions-Workflow `.github/workflows/android-ci.yml` ist eingerichtet. GitHub hat eine **Debug-APK erstellt**. Ein realer Smartphone-Test, die alte App-Signatur und die sichere Datenmigration bleiben offen; siehe [Build-Status](docs/ANDROID_BUILD_STATUS.md).

## Wichtige Projektdetails
- Die Paketkennung bleibt konstant, der sichtbare Name trägt keine Versionsnummer.
- Die lokale Datenkennung `de.haushaltsbuch.v1` wird für die spätere Migration beibehalten.
- Bestehende Buchungen und frühere Jahreswerte dürfen bei einem Update nicht verloren gehen.
- Keine Keystores, privaten Nutzerdateien, Backups oder Zugangsdaten in Git einchecken.
- Neue Funktionen erhalten eigene Commits. `main` ist für geprüfte Releases reserviert.

## Nächste Schritte
1. ✅ Erster GitHub-Actions-Debug-Build und alle drei CI-Jobs erfolgreich (Lauf #40707208290); eine zusätzliche APK-Inhaltsprüfung wird eingeführt.
2. Auf einem realen Android-Gerät starten und Datenmigration prüfen.
3. Ursprünglichen Signaturschlüssel sicher klären, bevor eine App als Update verteilt wird.
4. Erst dann `v0.1` releasen und `develop/v0.11` neu anlegen.
