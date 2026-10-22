# Haushaltsbuch – Offline-Finanzassistent (Android)

Android-Prototyp für die lokale Haushaltsverwaltung. Der sichtbare App-Name bleibt **Haushaltsbuch**.

## Funktionen
- Einnahmen, Ausgaben, Kategorien und Konten mit Umbuchungen
- Fixkosten und fixe Einnahmen mit unterschiedlichen Gültigkeitszeiträumen
- Offline-Finanzassistent mit regelbasierter Frageerkennung
- Lokale Analysen, Monats- und Jahresübersichten
- Manuelle Sicherung und Wiederherstellung

## Sicherheitsstand und Einschränkungen
**Prototyp – nicht für Bank-Zugangsdaten geeignet.**
- Der Assistent enthält **noch kein generatives Offline-Sprachmodell**.
- Es gibt **noch keine automatische verschlüsselte Hintergrundsicherung**.
- Finanzdaten liegen gegenwärtig im WebView-localStorage statt in einer zusätzlich verschlüsselten Datenbank.
- Keine automatische Bankanbindung; keine Internetberechtigung benötigt.
- Die vorhandene Test-APK ist nicht für einen Play-Store-Release qualifiziert.

## Quellcode und Builds
Der Android-WebView-Prototyp enthält ein Android-/Gradle-Gerüst, eine HTML-/JavaScript-Oberfläche sowie Tests und alternative Build-Skripte. Ein regulärer Android-SDK-Build ist auf einem Entwicklerrechner zu testen.

**Wichtig:** Das private Signaturzertifikat aus den bisherigen Test-APKs ist nicht im Repository und darf nicht eingecheckt werden. Ohne Originalzertifikat ist ein direktes APK-Update nicht möglich.

## Geplant
1. Native verschlüsselte Datenhaltung (Room/SQLCipher, Android Keystore)
2. Verschlüsselte automatische lokale Backups mit WorkManager
3. Ein lokales KI-Sprachmodell mit prüfbaren Finanzabfragen
4. Gerätetests, Datenmigration, aktuelle Android-Ziel-API

Quelle: von ChatGPT erstelltes Projekt; Stand Oktober 2026.
