# Offline-KI – Implementierter Stand und offene Prüfung

Stand: 28.10.2026, Entwicklungsbranch `develop/v0.1`. Noch kein Release.

## Tatsächlich im Quellcode
- `assistant.js`: lokaler regelbasierter Finanzchat als Standard und Fallback.
- `finance-facts.js`: unveränderliche, begrenzte Summen für `year_summary`, `compare_years`, `monthly_trend`, `category_summary`.
- `OfflineLlmManager.kt`: native LiteRT-LM-Laufzeit `com.google.ai.edge.litertlm:litertlm-android:0.18.0`, CPU-Backend, Modellimport auf Hintergrund-Thread, SHA-256 der importierten Datei, einmalige Konversation pro Frage, Freigabe nativer Ressourcen.
- `LlmBridge.java` und `MainActivity.java`: lokale Android-Dateiauswahl sowie Antworten erst nach Entsperren der App.
- `index.html`: Schaltflächen für Modellimport und Entfernen, Modellstatus, optionaler generativer Chat; finanziell geprüfte Antworten bleiben separat.
- `tests/test_finance_facts.cjs` und `tests/test_local_llm_ui.py`: Tests für die Finanzschnittstelle und die WebView-Steuerung mit simuliertem Modell.

**Kein Modellgewicht ist im Repository oder in einer APK vorhanden.** Ein echtes Android-Ende-zu-Ende-Ergebnis (Modell einlesen, initialisieren und antworten) wurde **noch nicht bestätigt**. Die Kotlin-/Gradle-Abhängigkeiten sind eingebunden, ein erfolgreicher Android-Build fehlt weiterhin.

## Wie der Import vorgesehen ist
1. Nutzer besorgt unabhängig von der App eine **vertrauenswürdige, passende und lizenzierte** `.litertlm`-Datei.
2. In Haushaltsbuch: **Finanzassistent → Lokales KI-Modell → Auswählen**.
3. Android-Dokumentauswahl aus lokalen Downloads/Gerätespeicher. Keine Internetberechtigung, kein automatischer Download.
4. Datei wird in den privaten Speicher der App kopiert, SHA-256 ermittelt und Größe geprüft (derzeit 32 MiB bis 6 GiB). Die Hashsumme zeigt nur die Identität der **importierten Bytes**, nicht automatisch die Echtheit des Modells.
5. Das vorherige KI-Modell bleibt bis zum erfolgreichen Modellwechsel samt gespeicherter Metadaten als Rückfallkopie erhalten. Bei einem unterbrochenen Wechsel wird es wiederhergestellt, wenn die neue Modelldatei fehlt oder unvollständig ist. Nach einer möglicherweise bereits abgeschlossenen Umschaltung werden zweifelhafte Prüfsummen-Metadaten verworfen. Die App kennzeichnet eine Wiederherstellung.
   Die Bereinigung entfernt nur die explizit benannten Modelldateien und temporäre `import-*.part`-Dateien im privaten Modellverzeichnis; Finanzdaten/Backups bleiben unberührt.
6. Bei fehlendem oder nicht kompatiblem Modell greift die App auf den regelbasierten Chat zurück.

## Generierung und Schutzgrenzen
- Ausführung über `EngineConfig(modelPath=..., backend=Backend.CPU(), cacheDir=...)`, `Engine.initialize()`, `createConversation()`, `sendMessage()`, danach native Ressourcen schließen.
- CPU-Ausführung kann langsam sein, viel RAM benötigen oder wegen nicht unterstützter Geräte/Modellformate scheitern. Sie erfolgt außerhalb des UI-Threads.
- Nur die kurze Nutzerfrage und die von FinanceFacts generierte **formatierte Zusammenfassung** gelangen an das lokale Sprachmodell; keine Rohbuchungen, Konto-IDs, IBANs, Signaturschlüssel oder Sicherungspasswörter.
- Beträge aus der Finanzengine erscheinen direkt als separate Antwort. Generierte Erklärungen tragen die Kennzeichnung „nicht geprüft“.
- Antworten mit Ziffern oder typischen Währungsangaben werden unterdrückt. Dies **garantiert keine völlige Fehlerfreiheit**, beispielsweise können ausgeschriebene Zahlen oder unrichtige allgemeine Erklärungen vorkommen. Das Modell darf keine Buchungen verändern.
- Modellinferenz ist nur bei entsperrter App startbar; Rückmeldungen werden bei Sperre erst nach erneuter Anmeldung angezeigt.
- Keine Telemetrie, keine externe API und keine Netzwerkberechtigung.

## Noch zu erledigen
- [ ] Android-Gradle-Build erfolgreich abschließen, Kotlin- und LiteRT-LM-Abhängigkeiten verifizieren.
- [ ] LiteRT-Modell auswählen, dessen **Lizenz** prüfen und realen Modellimport/Lade- und Antwortvorgang auf Android testen.
- [ ] RAM-Verbrauch, Antwortzeit und Akkulaufzeit vor allem auf Geräten mit wenig RAM messen.
- [ ] Deutsche und arabische Antworten mit geeignetem multilingualen Modell testen.
- [ ] Modellvalidierung verbessern: verifizierte Release-Hashsumme, Umgang mit Abbruch und wenig Speicher, ggf. Warnung bei aus dem Internet bezogenen Modellen.
- [ ] Prüfen, dass keine falschen Finanzwerte als verlässlich erscheinen; adversariale Prompt-Injections testen.
- [ ] Alle bestehenden Buchhaltungs-, Keystore-, Backup- und Update-Tests bestehen.
- [ ] APK-Signaturschlüssel/Migration für bestehende Installationen klären.

Offizielle LiteRT-LM-Dokumentation:
- https://github.com/google-ai-edge/LiteRT-LM/blob/main/docs/api/kotlin/getting_started.md
- https://developer.android.com/agents/skills/device-ai/litert/litert-lm/skill
