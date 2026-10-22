# Haushaltsbuch – Android-Prototyp

**Status: unvollständiger Quellcode-Upload.** Dieses Repository enthält bislang das Android-Projektgerüst und die Konfiguration. Die eigentlichen lokalen WebView-Assets (`app/src/main/assets/index.html`, `assistant.js`), weitere Skripte, Tests und App-Icons fehlen noch. Damit ist das Projekt noch **nicht baubar**.

Die vollständige bereinigte Quellcode-Archivdatei wurde dem Nutzer separat im Chat bereitgestellt. Zum Vervollständigen das Archiv entpacken und die fehlenden Quelldateien einchecken; **keine** privaten Signaturschlüssel oder Finanzdaten hinzufügen.

## Umfang des Prototyps (aus vollständigem Archiv)
- Offline-Einnahmen, -Ausgaben, Kategorien, Konten und Umbuchungen
- Jahres- und Monats-Fixbeträge
- Regelbasierter Finanz-Chat (noch **kein** generatives LLM)
- Manuelle Datensicherung; **keine** fertige automatische verschlüsselte Hintergrundsicherung

## Sicherheit
**Nicht für echte Online-Banking-Zugangsdaten verwenden.** Die App nutzt WebView-localStorage ohne zusätzliche Datenbankverschlüsselung. Android-SDK-Build und Installation auf echten Geräten sind noch nicht verifiziert. Die Ziel-API muss vor einer Veröffentlichung aktualisiert werden.

## Projekt
Paketkennung: `com.shadow.haushaltsbuch.plus`; sichtbarer Name immer **Haushaltsbuch**. Keine Internet-Berechtigung. Das ursprüngliche APK-Signaturzertifikat ist absichtlich nicht enthalten.
