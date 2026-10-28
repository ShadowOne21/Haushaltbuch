# Offline-KI: Architektur und sichere Integration (Entwicklungsstand)

## Gegenwärtig eingebaut
- FinanceAssistant in app/src/main/assets/assistant.js: ausschließlich lokale, regelbasierte Spracherkennung.
- FinanceFacts in app/src/main/assets/finance-facts.js: klar begrenzte, read-only JSON-Ergebnisse aus den vorhandenen Finanzberechnungen. Seit Oktober 2026 für Jahresvergleiche und Monatsverläufe mit dem Chat verbunden.
- Für sonstige Fragen bleibt der bisherige FinanceAssistant verfügbar.
- **Kein generatives Sprachmodell ist derzeit in der APK oder im Repository enthalten.** Die Existenz des Interfaces darf nicht als vollständige Offline-LLM-Integration beschrieben werden.

## Schnittstellenvertrag FinanceFacts v1
Folgende erlaubte Anfragen sind implementiert:
1. year_summary: berechnete Jahreseinnahmen, Ausgaben, Saldo und geplante Fixbeträge.
2. compare_years: zwei Jahre und absolute Veränderungen, mit Datenverfügbarkeitsprüfung.
3. monthly_trend: bis zu 12 Monatswerte für ein Jahr, leere Monate als fehlende Daten ausgewiesen.
4. category_summary: eine vorhandene Kategorie nach Jahr / optionalem Monat.

Regeln:
- Erlaubte Jahre: 1900–9999, Monatsindex: 0–11.
- Ausschließlich aggregierte Ergebnisse; keine Konto-IDs, IBANs, Transaktionsbeschreibungen oder veränderbaren Objekte.
- Das Sprachmodell darf keine Buchungen schreiben, löschen, korrigieren oder Bestätigungen umgehen.
- Fehlende Daten führen zu einer expliziten Fehlermeldung; kein erfundener Null-Euro-Beleg.
- Fixbeträge sind **Planwerte**, keine Zahlungsnachweise; Umbuchungen zählen nie als Einnahme oder Ausgabe.
- Beträge werden von der Buchhaltung berechnet; das Sprachmodell darf sie nicht selbst aus Rohdaten addieren.
- Finanz-Tools liefern Fakten, keinen Freibrief für umfassende finanzielle Entscheidungen.

## Vorgesehene On-Device-Laufzeit
Nach Prüfung der offiziellen Google-Android-Anleitung (Oktober 2026) ist **LiteRT-LM** der favorisierte Weg. Die frühere MediaPipe-LLM-Inference-API wird laut Google nur noch gepflegt, nicht mehr aktiv weiterentwickelt.

Offizielle Dokumentation:
- https://developers.google.com/edge/litert-lm/android
- https://github.com/google-ai-edge/LiteRT-LM
- https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference

Technischer Plan (noch nicht implementiert):
1. Erst vorhandenen Android-Gradle-Build nachweislich erfolgreich machen, bevor Kotlin/LiteRT-Abhängigkeiten hinzukommen.
2. LiteRT-LM-Version **fest pinnen** (nicht latest.release) und Android/Kotlin-/API-Kompatibilität verifizieren.
3. Kleines, lizenziell geeignetes, mehrsprachiges Modell auswählen (Deutsch/Arabisch) und seine lokale Größe, RAM-Nutzung, Geschwindigkeit und Energiebedarf auf realem Android testen.
4. Nutzer wählt eine bereits lokal gespeicherte .litertlm-Datei über den Android-Dateidialog. In den privaten App-Speicher übernehmen; lokale Dateigröße, Lesbarkeit, Modellformat, SHA-256 und verfügbare Speichermenge prüfen.
5. Kein automatischer Download und keine Android-INTERNET-Berechtigung; Modellbeschaffung geschieht unabhängig von der Haushaltsbuch-App.
6. In einer nativen Hintergrund-Thread/Coroutine die LLM-Laufzeit starten; bei fehlendem Modell oder zu wenig Gerätespeicher den regelbasierten Assistenten weiter anbieten.
7. Das LLM erhält nur explizit angefragte, minimal nötige FinanceFacts-Aggregate, niemals Rohbuchungen, IBAN, Backup-Passwörter oder Encryption-Keys.
8. Verifizierte Summen und Fehlermeldungen zeigt die App **direkt aus der Finanzengine** an. Generierte Erklärungen werden kenntlich gemacht und dürfen keine unbelegten Beträge ergänzen.
9. Kein automatisches Modelltraining auf privaten Finanzen, keine Telemetrie, keine Netzverbindungen.
10. Vor Freigabe testen: Beispielrechnungen über mehrere Jahre, Rückerstattungen, Umbuchungen, Negative, leere Zeiträume, Prompt-Injection, erfundene Zahlen, Deutsch/Arabisch, Speicher- und Akkuverbrauch sowie App-Sperre.

## Sicherheitsgrenze
Der LiteRT-LLM-Textgenerator wird später nur eine Erklärungskomponente. Die eigentliche Wahrheit für Geldbeträge liegt in der Finanzengine. Die bestehenden Browser-Regressions- und Node-Tests prüfen aktuell nur die lokale Fact-Schnittstelle, **nicht** die Modellqualität.

## Unabhängiger Release-Blocker
Auch nach erfolgreichem LLM-Einbau benötigen wir noch einen bestätigten Android-Build, Update-/Signaturschlüsselklärung, verschlüsselte Speicher-Migration und echte Gerätetests. Deshalb bleibt develop/v0.1 ein Entwicklungsbranch ohne Release-Tag.
