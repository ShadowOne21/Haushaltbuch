# Haushaltsbuch – Offline-Finanzassistent (Android-Testversion 4.0)

Sichtbarer Name der App: **Haushaltsbuch**. Paketkennung `com.shadow.haushaltsbuch.plus`. Diese APK wurde mit dem vorherigen Test-Zertifikat signiert. Die App ist ein technischer **Prototyp**.

## Was enthalten ist

- Weiterhin offline nutzbare Haushaltsverwaltung (Einnahmen, Ausgaben, Kategorie, Fixbeträge nach Jahr und Monatsbereich, Konten und Umbuchungen).
- Dateneingabe, Bearbeiten und Löschen (mit eigener Bestätigung).
- Neuer Reiter **KI** mit einem **regelbasierten lokalen Analyse-Chat**: Jahres-/Monatsausgaben, Kategorien und Unterkategorien, Fixbeträge, Kontostände, Monatsvergleiche, Sparhinweise und einfache Prognosen/Simulationen.
- Der Chat fragt die vorhandenen App-Funktionen ab; Summen berechnet kein generatives Sprachmodell. Chatnachrichten werden nicht dauerhaft gespeichert.
- Keine Netzwerkberechtigung, keine Werbung oder eingebundenen Online-Skripte. Keine Bankverbindung.

## Was diese APK ausdrücklich noch NICHT bietet

1. **Kein generatives On-Device-Sprachmodell** (kein Gemma, Qwen, Llama o.ä.). Die natürliche Sprache wird mit lokal implementierten Regeln erkannt. Freie, beliebige Finanzfragen werden nicht in allen Fällen verstanden. Bei unbekannten Fragen zeigt der Assistent eine entsprechende Meldung.
2. **Keine native automatische Sicherung bei geschlossener App.** Die manuelle, unverschlüsselte Sicherung aus der bisherigen App ist noch vorhanden. Das separate V3-Quellprojekt für verschlüsselte, geplante Backups ist hier noch NICHT technisch integriert.
3. **Keine verschlüsselte aktive Datenbank und keine zusätzliche PIN-/Biometrie-App-Sperre.** Appdaten liegen im WebView-localStorage. Die App ist trotz Offline-Betrieb nicht für vertrauliche Bank-Zugangsdaten oder hochsensible Finanzinformationen freigegeben.
4. **Kein Google-Play-Release:** Die APK ist nur v1/JAR-signiert und verwendet einen älteren Android-Ziel-API-Level. Keine Tests auf einem physischen Android-Gerät durchgeführt.

## Installation und Datenmigration

- Vor jedem Update zuerst eine manuelle Datensicherung der bestehenden App erstellen und außerhalb des Telefons sicher aufbewahren.
- Diese APK verwendet dieselbe Paketkennung und dasselbe Zertifikat wie die Test-App „Haushaltsbuch 2“ und soll als Update darüber installiert werden können. Falls Android eine inkompatible Signatur meldet: Nicht die alte App deinstallieren, bevor alle Daten gesichert wurden.
- Die App speichert weiterhin unter `de.haushaltsbuch.v1`; bestehende V2-Daten werden beim Update grundsätzlich weiterverwendet, soweit Android den App-Datenspeicher übernimmt. Eine Garantie ohne Gerätetest ist nicht möglich.

## Bauen

Der SDK-lose Python-Builder erzeugt eine minimale WebView-APK (kein Android-Gradle-Build). Anforderungen: Python 3, Java JDK (`keytool` und `jarsigner`).

```bash
python build_without_sdk.py
```

Für erneute Updates mit gleicher Signatur braucht man das **private Original-Zertifikat**, das absichtlich **nicht** im Quellcode-Archiv enthalten ist. Wird ein neues Zertifikat erzeugt, akzeptiert Android die APK nicht als Update der bestehenden App.

## Tests

Das Skript `test_assistant.py` enthält Testdaten, die ausschließlich in einem isolierten Browser-Test verwendet werden; diese Daten sind **nicht** in der APK vorbelegt. Es prüft mehrere Finanzfragen, Kategorien, Monatsvergleiche, Kontostände und die Auswirkung einer Löschung.

### Nächste Entwicklungsschritte für die vollständige App

1. Native Android-Datenbank (SQLCipher/Room) und Schlüsselverwaltung mit Android Keystore.
2. Android WorkManager oder sichere Android-Alarmplanung mit verschlüsselter automatischer Datensicherung.
3. Ein echtes lokales quantisiertes Sprachmodell und seine native Inferenzlaufzeit in der Android-App integrieren; Auswahl je nach unterstützter Hardware, Lizenz und RAM.
4. Geschlossene Schnittstelle zwischen KI und geprüfter Finanz-Engine; LLM bekommt nur erforderliche aggregierte Daten, keine beliebigen Datei- oder Datenbankzugriffe.
5. Android-Geräte-/Sicherheits-/Migrationstests, aktuelle Ziel-API und vollständige APK/AAB-Signierung.


## GitHub-Projektstruktur

Dieses Repository enthält einen Android/Gradle-Projektaufbau aus dem vorherigen Prototyp sowie die aktuelle HTML/JavaScript-Oberfläche des Offline-Finanzassistenten. Ein regulärer Android-SDK-Build muss auf einem Entwicklerrechner separat geprüft werden.

**Wichtig:** Keine Keystores, Signing-Passwörter, echte Backups oder privaten Finanzdateien einchecken. Die ursprünglichen Signaturschlüssel sind absichtlich nicht enthalten; mit einem neuen Schlüssel signierte APKs sind kein direktes Update der bisherigen Test-App.
