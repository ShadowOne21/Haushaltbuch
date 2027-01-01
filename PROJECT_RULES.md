# Verbindliche Projektregeln – Haushaltsbuch

Diese Regeln gelten für alle weiteren Änderungen am Android-Projekt.
Weitere projektübergreifende Vorgaben werden im Projekt „Programme für Alltag“ geführt.

## 1. Produkt und Datenschutz
- Sichtbarer App-Name ist **immer** `Haushaltsbuch` (keine Version im Namen).
- Die App bleibt vollständig offline nutzbar, ohne Werbetracker, Backend, externe KI-API oder automatische Cloud-Synchronisierung.
- Keine produktive `INTERNET`-Berechtigung. Browser- und Buildtests dürfen externe Abhängigkeiten **nur während der Entwicklung** abrufen.
- Keine Onlinebanking-Zugangsdaten, privaten Finanzdaten, Gerätebackups oder Signaturschlüssel in Git/GitHub.
- Vor echten sensiblen Daten: verschlüsselte Datenbank, App-Sperre und verschlüsselte Backups nachweislich implementieren.

## 2. App-Identität und Updates
- `applicationId` bleibt **`com.shadow.haushaltsbuch.plus`** und darf nicht ohne ausdrückliche Migrationsentscheidung geändert werden.
- Android-`versionCode` steigt bei **jeder installierbaren neuen APK** monoton.
- Jedes Update ersetzt die installierte App und behält die Daten. Nie eine zweite App mit anderer `applicationId` daneben installieren und nie vorher deinstallieren. Einspielen mit `python tools/update_app.py <apk>`; das Skript lehnt eine andere App-ID, eine andere Signatur und einen nicht gestiegenen `versionCode` ab.
- Derselbe **Original-Signaturschlüssel** muss für echte Updates bestehender Installationen verwendet werden. Der Schlüssel gehört **niemals ins Repository**.
- Der Originalschlüssel ist aktuell **nicht** verfügbar. Eine neu signierte APK darf deshalb **nicht** als normales Update versprochen werden.
- Alle Versionen müssen alte Finanzdaten erhalten bzw. vorab eine geprüfte Datenmigration und Wiederherstellung anbieten.

## 3. Versionsfolge
Entwicklungsfolge ausdrücklich: `0.1 → 0.11 → 0.12 → 0.13 → …`.
Die erste umfassend getestete, stabile Version erhält `1.0`.
- Release-Tags: `v0.1`, `v0.11`, `v0.12` … `v1.0`.
- Keine Umnummerierung nach dem üblichen `0.2`-Schema.
- Versionsnamen sind vom monoton steigenden Android-`versionCode` getrennt.

## 4. Git-Workflow
1. `main` hält ausschließlich überprüfte Releases.
2. Je Version eigener Entwicklungsbranch, z. B. `develop/v0.1`.
3. **Jede fertiggestellte Funktion mindestens ein eigener sinnvoller Commit**; Bugfixes, Tests und Dokumentation ebenso nachvollziehbar committen.
4. Erst nach passenden automatisierten Tests und Android-Gerätetest den Release in `main` übernehmen, taggen und pushen.
5. **Direkt nach jedem abgeschlossenen Release einen neuen Entwicklungsbranch von `main` erstellen**, z. B. `develop/v0.11`.
6. Kein Force-Push auf `main`; signierte Veröffentlichungen und ihre Tags nicht nachträglich ersetzen.
7. Entwicklungsbranches dürfen für Code-Review und CI nach GitHub gepusht werden, sind aber keine Releases.

## 5. Fachliche Korrektheit
- Jahresauswahl ohne künstliche Grenze wie 2028; Fixbeträge können sich im laufenden Jahr ändern.
- Beträge langfristig als Integer-Cent/Decimal speichern, nicht mit Float als Quelle der Wahrheit.
- Geplante Fixbeträge getrennt von echten Kontobewegungen; keine Doppelzählung.
- Umbuchung Bank ↔ Bargeld ist keine Einnahme oder Ausgabe.
- Löschen und Bearbeiten muss mit Bestätigung und korrekter Neuberechnung funktionieren.
- Offline-KI darf Zahlen nur von einer geprüften Finanz-Engine beziehen und ohne Zustimmung keine Daten verändern.
- Automatische verschlüsselte Offline-Sicherung: täglich oder wöchentlich, gewünschte Uhrzeit, lokaler Ordner; Android-Hintergrundbeschränkungen beachten.

## 6. Reale Projektlage
Die bisherige WebView-App ist ein **Prototyp** mit regelbasiertem Assistenten und einer neuen read-only FinanceFacts-Schnittstelle für geprüfte Jahres-/Monatsanalysen; eine **native LiteRT-LM-Laufzeit für optional importierte lokale Modelle** ist im Entwicklungsbranch hinzugefügt, aber **kein Modell enthalten und kein erfolgreicher Android-LLM-Gerätetest** nachgewiesen und noch **keine vollständige native verschlüsselte Hintergrundsicherung**. Native Keystore-verschlüsselte Speicherung sowie manuelle **und automatische** passwortgeschützte HBK1-Backups (täglich/wöchentlich, lokale Ordnerauswahl) sind jetzt **im Entwicklungsbranch implementiert, aber noch nicht auf realem Android bestätigt**. Browser-Regressionstests simulieren die Android-Bridges, ersetzen aber keine Gerätetests. Der Browser-Testmodus kann weiter `localStorage` nutzen. Die native Speicherung migriert Altbestände nach erfolgreicher Übernahme. Eine native App-Sperre mit Android-Geräte-PIN und starker Biometrie ist im Entwicklungsbranch ergänzt, jedoch noch nicht auf echten Geräten geprüft. Das echte lokale Sprachmodell fehlt weiterhin. Der WorkManager-Backup-Zeitpunkt ist nicht sekundengenau. Neue einmalige WorkManager-Aufträge berechnen den nächsten geplanten lokalen Sicherungszeitpunkt nach jedem Lauf neu; Zeit-/Zeitzonenwechsel und Neustarts lösen eine Neuplanung aus, und die frühere periodische Planung wird beim Appstart migriert. Eine fehlende Uhrzeit bei der Frühjahrsumstellung wird einmalig nach vorn verschoben. Neue automatische Backups können jetzt nach vollständiger Leseprüfung alte, für die aktive Konfiguration erfasste Backup-Dateien auf eine auswählbare Grenze von 7/14/30 Dateien begrenzen; manuelle und umbenannte Sicherungen bleiben bestehen. Diese Funktion benötigt noch Android-Gerätetests. Bis zur bestätigten Sicherheitsmigration und Gerätetests keine sensiblen Bankzugangsdaten verwenden.

Die Versionsnummer `0.1` bezeichnet hier die **neue Entwicklungs-/Release-Folge**, nicht die frühere Test-APK-Bezeichnung „4.0“.
