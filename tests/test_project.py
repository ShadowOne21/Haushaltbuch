"""Basic packaging/privacy regressions for the offline Android prototype."""
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
A='{http://schemas.android.com/apk/res/android}'

class ProjectContractTests(unittest.TestCase):
    def test_package_and_version(self):
        gradle=(ROOT/'app/build.gradle').read_text()
        self.assertIn("applicationId 'com.shadow.haushaltsbuch.plus'", gradle)
        self.assertRegex(gradle, r'versionCode\s+([5-9]|[1-9][0-9]+)\b')
        self.assertIn("versionName '0.1'", gradle)

    def test_fixed_name_and_no_internet_or_cloud_backup(self):
        root=ET.parse(ROOT/'app/src/main/AndroidManifest.xml').getroot()
        app=root.find('application')
        self.assertEqual(app.attrib[A+'label'], 'Haushaltsbuch')
        self.assertEqual(app.attrib[A+'allowBackup'], 'false')
        self.assertFalse(any(p.attrib.get(A+'name')=='android.permission.INTERNET'
            for p in root.findall('uses-permission')))

    def test_assets_and_res_icon(self):
        for path in (
            'app/src/main/assets/index.html',
            'app/src/main/assets/assistant.js',
            'app/src/main/assets/app_icon.png',
            'app/src/main/res/drawable/ic_launcher.png',
            'app/src/main/java/com/shadow/haushaltsbuch/MainActivity.java'
        ):
            with self.subTest(path=path):
                self.assertTrue((ROOT/path).is_file(), path)
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        self.assertIn('<script src="assistant.js"></script>',html)
        self.assertIn('<script src="finance-facts.js"></script>',html)
        self.assertIn('<script src="monthly-budget.js"></script>',html)
        self.assertIn('<script src="category-budget.js"></script>',html)
        self.assertIn('<script src="savings-goals.js"></script>',html)
        self.assertIn("savingsGoals:Array.isArray(x.savingsGoals)",html)
        self.assertIn("window.SavingsGoals.validateAll",html)
        self.assertIn("window.SavingsGoals.history",html)
        self.assertIn("window.SavingsGoals.adjust(data.savingsGoals,id,delta,date,note,uid())",html)
        self.assertIn("savingsAdjustDate",html)
        self.assertIn("savingsAdjustNote",html)
        self.assertIn('categoryBudgets:Array.isArray(x.categoryBudgets)',html)
        self.assertIn('data.categoryBudgets=window.CategoryBudget.upsert',html)
        self.assertIn('storageBlocked',html)
        self.assertIn('de.haushaltsbuch.v1',html)
        self.assertNotIn('<script src="https://', html)

    def test_automatic_backup_is_local_encrypted_and_scheduled(self):
        gradle=(ROOT/'app/build.gradle').read_text()
        self.assertIn("androidx.work:work-runtime:2.11.2",gradle)
        base=ROOT/'app/src/main/java/com/shadow/haushaltsbuch'
        scheduler=(base/'AutomaticBackup.java').read_text()
        worker=(base/'AutoBackupWorker.java').read_text()
        portable=(base/'PortableBackup.java').read_text()
        activity=(base/'MainActivity.java').read_text()
        bridge=(base/'BackupBridge.java').read_text()
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        self.assertIn('enqueueUniqueWork(WORK_NAME, policy, work)',scheduler)
        self.assertIn('ExistingWorkPolicy.REPLACE',scheduler)
        self.assertIn('ExistingWorkPolicy.APPEND_OR_REPLACE',scheduler)
        self.assertIn('setInitialDelay(Math.max(1000, next - now), TimeUnit.MILLISECONDS)',scheduler)
        self.assertNotIn('enqueueUniquePeriodicWork(',scheduler)
        self.assertIn('"com.android.externalstorage.documents"',scheduler)
        self.assertIn('takePersistableUriPermission',activity)
        self.assertIn('ACTION_OPEN_DOCUMENT_TREE',activity)
        secure=(base/'SecureStore.java').read_text()
        self.assertIn('getNoBackupFilesDir()', secure)
        # Android Keystore refuses caller-selected GCM IVs when randomized encryption
        # is required. The IV must be obtained from Cipher.getIV() after init().
        self.assertIn('cipher.init(Cipher.ENCRYPT_MODE, key());',secure)
        self.assertIn('byte[] nonce = cipher.getIV();',secure)
        self.assertIn('aes.init(Cipher.ENCRYPT_MODE, wrapKey());',scheduler)
        self.assertIn('byte[] nonce = aes.getIV();',scheduler)
        self.assertIn('PortableBackup.encryptWithDerivedKey',scheduler)
        self.assertIn('new SecureStore(context).read()',scheduler)
        self.assertIn('extends Worker',worker)
        # A revoked local SAF folder must not cause aggressive retries.
        # After the attempt the worker schedules a new local-time calendar slot.
        self.assertIn('AutomaticBackup.perform(context);',worker)
        self.assertIn('AutomaticBackup.scheduleFollowingRun(context, generation);',worker)
        self.assertIn('AutomaticBackup.isCurrentGeneration(context, generation)',worker)
        self.assertIn('return Result.success();',worker)
        self.assertNotIn('Result.retry()',worker)
        self.assertIn('deriveForSchedule',portable)
        self.assertIn('new SecureRandom().nextBytes(iv)',portable)
        self.assertIn('chooseAutomaticFolder(',bridge)
        self.assertIn('disableAutomatic()',bridge)
        self.assertIn('openAutomaticBackup()',html)
        self.assertNotIn('.putString("password"',scheduler)
        self.assertNotIn('NetworkType.CONNECTED',scheduler)

    def test_automatic_backup_retention_uses_verified_tracked_files(self):
        base=ROOT/'app/src/main/java/com/shadow/haushaltsbuch'
        storage=(base/'AutomaticBackup.java').read_text()
        retention=(base/'BackupRetention.java').read_text()
        activity=(base/'MainActivity.java').read_text()
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        self.assertIn('readbackMatches(context.getContentResolver(), created, bytes)',storage)
        self.assertLess(storage.index('readbackMatches(context.getContentResolver(), created, bytes)'),
                        storage.index('BackupRetention.rotate(tracked, current, keep,'))
        self.assertIn('encodeTrackedWithNew(tracked, current)',storage)
        self.assertIn('session.equals(latest.getString("session", ""))',storage)
        self.assertIn('BackupRetention.validKeep(keep)',storage)
        self.assertIn('DocumentsContract.deleteDocument(',storage)
        self.assertNotIn('queryChildDocuments(',storage)
        self.assertIn('deleteTrackedDocument(context, folder, uri)',storage)
        self.assertIn('DocumentsContract.Document.COLUMN_DISPLAY_NAME',storage)
        self.assertIn('DocumentsContract.Document.COLUMN_MIME_TYPE',storage)
        self.assertIn('application/octet-stream',storage)
        self.assertIn('LinkedHashSet<String> recorded',retention)
        self.assertIn('verifiedNewDocument',retention)
        self.assertIn('pendingAutoKeep',activity)
        self.assertIn('autoKeep',html)
        self.assertIn('umbenannte Dateien bleiben erhalten',html)
        self.assertIn('bash tests/run_backup_retention.sh',ci)

    def test_wall_clock_backup_rescheduling_and_migration_contracts(self):
        base=ROOT/'app/src/main/java/com/shadow/haushaltsbuch'
        scheduler=(base/'AutomaticBackup.java').read_text()
        worker=(base/'AutoBackupWorker.java').read_text()
        clock=(base/'BackupSchedule.java').read_text()
        receiver=(base/'BackupClockReceiver.java').read_text()
        activity=(base/'MainActivity.java').read_text()
        manifest=ET.parse(ROOT/'app/src/main/AndroidManifest.xml').getroot()
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        self.assertIn('BackupSchedule.nextRun(',scheduler)
        self.assertIn('java.util.TimeZone.getDefault()',scheduler)
        self.assertIn('Calendar.DAY_OF_MONTH',clock)
        self.assertIn('scheduleGeneration',scheduler)
        self.assertIn('scheduleGeneration',worker)
        self.assertIn('ExistingWorkPolicy.APPEND_OR_REPLACE',scheduler)
        self.assertIn('ExistingWorkPolicy.REPLACE',scheduler)
        self.assertIn('LEGACY_PERIODIC_NAME',scheduler)
        self.assertIn('reconcileSchedule(',scheduler)
        self.assertIn('replanForClockChange(',scheduler)
        self.assertIn('AutomaticBackup.reconcileSchedule(getApplicationContext())',activity)
        self.assertIn('replanForClockChange(context.getApplicationContext())',receiver)
        self.assertIn('nextScheduledAt',scheduler)
        permissions={e.attrib.get(A+'name') for e in manifest.findall('uses-permission')}
        self.assertIn('android.permission.RECEIVE_BOOT_COMPLETED',permissions)
        receivers=manifest.findall('application/receiver')
        backup=[e for e in receivers
                if e.attrib.get(A+'name')=='com.shadow.haushaltsbuch.BackupClockReceiver']
        self.assertEqual(len(backup),1)
        self.assertEqual(backup[0].attrib.get(A+'exported'),'false')
        actions={e.attrib.get(A+'name') for e in backup[0].findall('intent-filter/action')}
        self.assertEqual(actions,{'android.intent.action.TIME_SET',
                                  'android.intent.action.TIMEZONE_CHANGED',
                                  'android.intent.action.BOOT_COMPLETED'})
        self.assertIn('bash tests/run_backup_schedule.sh',ci)

    def test_native_app_lock_is_fail_closed_and_offline(self):
        gradle=(ROOT/'app/build.gradle').read_text()
        self.assertIn("androidx.biometric:biometric:1.1.0",gradle)
        manifest=ET.parse(ROOT/'app/src/main/AndroidManifest.xml').getroot()
        permission_names={e.attrib.get(A+'name') for e in manifest.findall('uses-permission')}
        self.assertIn('android.permission.USE_BIOMETRIC',permission_names)
        self.assertNotIn('android.permission.INTERNET',permission_names)
        base=ROOT/'app/src/main/java/com/shadow/haushaltsbuch'
        activity=(base/'MainActivity.java').read_text()
        lock=(base/'AppLockController.java').read_text()
        self.assertIn('extends FragmentActivity',activity)
        self.assertIn('FLAG_SECURE',activity)
        self.assertIn('new AppLockController(this, appRoot,',activity)
        self.assertIn('void onPause()',activity)
        self.assertIn('appLock.onPause()',activity)
        self.assertIn('view.setVisibility(View.INVISIBLE)',activity)
        self.assertIn('private void showProtectedContent()',activity)
        self.assertIn('private void initializeWebView()',activity)
        self.assertIn('view.loadUrl("file:///android_asset/index.html")',activity)
        self.assertLess(activity.index('new AppLockController(this, appRoot,'),
                        activity.index('private void initializeWebView()'))
        self.assertIn('runJavascriptWhenUnlocked(',activity)
        self.assertIn('appLock.onCredentialActivityResult(requestCode, resultCode)',activity)
        self.assertIn('appLock.isUnlocked()',activity)
        self.assertIn('keyguard.isDeviceSecure()',lock)
        self.assertIn('if (!hasDeviceLock())',lock)
        self.assertIn('Build.VERSION.SDK_INT >= 30',lock)
        self.assertIn('BiometricManager.Authenticators.BIOMETRIC_STRONG',lock)
        self.assertIn('BiometricManager.Authenticators.DEVICE_CREDENTIAL',lock)
        self.assertIn('Build.VERSION.SDK_INT >= 28',lock)
        self.assertIn('KeyguardManager',lock)
        self.assertIn('createConfirmDeviceCredentialIntent(',lock)
        self.assertIn('onAuthenticationSucceeded(',lock)
        self.assertIn('onAuthenticationError(',lock)
        self.assertIn('onCredentialActivityResult(',lock)
        self.assertIn('cover.setVisibility(View.VISIBLE)',lock)
        self.assertIn('cover.setVisibility(View.GONE)',lock)
        self.assertIn('showContent.run()',lock)
        self.assertIn('hideContent.run()',lock)
        self.assertNotIn('SharedPreferences',lock)

    def test_local_litertlm_is_offline_and_optional(self):
        root_gradle=(ROOT/'build.gradle').read_text()
        app_gradle=(ROOT/'app/build.gradle').read_text()
        self.assertIn("org.jetbrains.kotlin.android' version '2.4.21'",root_gradle)
        self.assertIn("litertlm-android:0.18.0",app_gradle)
        self.assertNotIn("latest.release",app_gradle)
        model=(ROOT/'app/src/main/java/com/shadow/haushaltsbuch/OfflineLlmManager.kt').read_text()
        bridge=(ROOT/'app/src/main/java/com/shadow/haushaltsbuch/LlmBridge.java').read_text()
        activity=(ROOT/'app/src/main/java/com/shadow/haushaltsbuch/MainActivity.java').read_text()
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        self.assertIn("Engine(EngineConfig(",model)
        self.assertIn("preparedEngine.initialize()",model)
        self.assertIn("engine = preparedEngine",model)
        self.assertLess(model.index("preparedEngine.initialize()"),model.index("engine = preparedEngine"))
        self.assertIn("conversation.sendMessage(",model)
        self.assertIn(").toString()",model)
        self.assertIn("try { engine?.close() }",model)
        self.assertIn("preparedEngine.createConversation(",model)
        self.assertIn("conversation.sendMessage(",model)
        self.assertIn("Backend.CPU()",model)
        self.assertIn("Executors.newSingleThreadExecutor()",model)
        self.assertIn("isLocalUri(uri)",model)
        self.assertIn('MessageDigest.getInstance("SHA-256")',model)
        self.assertIn('"active.litertlm"',model)
        self.assertIn("@JavascriptInterface",bridge)
        self.assertIn("HaushaltsLLM",activity)
        self.assertIn("ACTION_OPEN_DOCUMENT",activity)
        self.assertIn('Intent.EXTRA_LOCAL_ONLY',activity)
        self.assertIn("runJavascriptWhenUnlocked(",activity)
        self.assertIn("private void notifyLocalModelAnswer(boolean success, String response)",activity)
        self.assertIn("notifyLocalModelAnswer(false,",activity)
        self.assertIn("runOnUiThread(() -> notifyLocalModelAnswer(success, response))",activity)
        self.assertIn("localModel.importModel(selected,",activity)
        self.assertIn('runOnUiThread(() -> runJavascriptWhenUnlocked("onLocalModelStatus(',activity)
        self.assertIn("onLocalModelAnswer(",activity)
        self.assertIn("onLocalModelStatus(",activity)
        self.assertIn("getLocalModelStatus()",html)
        self.assertIn("function containsSensitiveFinancialIdentifier(text)",html)
        self.assertIn("modelImportConfirm",html)
        self.assertIn("modelRemoveConfirm",html)
        self.assertNotIn("if(!confirm('Nur eine vertrauenswürdige",html)
        self.assertIn("onLocalModelAnswer(",html)
        self.assertIn("llmRequestPending",html)
        self.assertIn('Lokale KI-Erklärung (nicht geprüft)',html)
        self.assertIn('containsSensitiveFinancialIdentifier(text)',html)
        self.assertIn('OpenableColumns.SIZE',model)
        self.assertIn('KEEP_FREE_BYTES',model)
        self.assertIn('SPACE_CHECK_INTERVAL',model)
        self.assertIn('expectedSize > MAX_BYTES',model)
        self.assertIn('low_storage',model)
        self.assertFalse((ROOT/'app/src/main/assets/model.litertlm').exists())
        manifest=ET.parse(ROOT/'app/src/main/AndroidManifest.xml').getroot()
        self.assertFalse(any(p.attrib.get(A+'name')=='android.permission.INTERNET'
            for p in manifest.findall('uses-permission')))

    def test_crash_safe_local_model_recovery(self):
        base=ROOT/'app/src/main/java/com/shadow/haushaltsbuch'
        recovery=(base/'ModelFileRecovery.java').read_text()
        model=(base/'OfflineLlmManager.kt').read_text()
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        self.assertIn('ModelFileRecovery.recover(folder, MIN_BYTES)',model)
        self.assertIn('recoveredPreviousModel = recovered.restoredPrevious',model)
        self.assertIn('put("recoveredPrevious", recoveredPreviousModel)',model)
        self.assertIn('ModelFileRecovery.removeAll(folder)',model)
        self.assertIn('if (!prefs.edit().putString("sha256", sha).putLong("bytes", count).commit())',model)
        self.assertIn('if (!model.delete())',model)
        self.assertIn('previous.renameTo(model)',model)
        self.assertIn('Vorheriges KI-Modell nach unterbrochenem Import wiederhergestellt.',html)
        self.assertIn('previous.isFile() && !active.isFile()',recovery)
        self.assertIn('active.length() < minBytes',recovery)
        self.assertIn('switchedModelMayHaveStaleMetadata',recovery)
        self.assertIn('name.startsWith("import-")',recovery)
        self.assertIn('bash tests/run_model_recovery.sh',ci)

    def test_real_android_emulator_safety_checks_are_configured(self):
        gradle=(ROOT/'app/build.gradle').read_text()
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        base=ROOT/'app/src/androidTest/java/com/shadow/haushaltsbuch'
        crypto=(base/'SecureStorageInstrumentedTest.java').read_text()
        lock=(base/'AppLockInstrumentedTest.java').read_text()
        self.assertIn("testInstrumentationRunner 'androidx.test.runner.AndroidJUnitRunner'",gradle)
        self.assertIn("androidTestImplementation 'androidx.test.ext:junit:1.3.0'",gradle)
        self.assertIn("androidTestImplementation 'androidx.test:core:1.7.0'",gradle)
        self.assertIn("reactivecircus/android-emulator-runner@v2",ci)
        self.assertIn("api-level: 29",ci)
        self.assertIn("needs: android",ci)
        self.assertIn(":app:connectedDebugAndroidTest",ci)
        self.assertIn("test -e /dev/kvm",ci)
        self.assertIn("getNoBackupFilesDir()",crypto)
        self.assertIn("new SecureStore(wrapped)",crypto)
        self.assertIn("Corrupt storage must fail closed",crypto)
        self.assertIn("PortableBackup.encrypt(",crypto)
        self.assertIn("PortableBackup.decrypt(",crypto)
        self.assertIn("ActivityScenario.launch(MainActivity.class)",lock)
        self.assertIn("FLAG_SECURE",lock)
        self.assertIn("containsWebView(appRoot)",lock)
        self.assertIn("manager.isDeviceSecure()",lock)
        self.assertIn("assumeFalse(",lock)

    def test_optional_native_llm_without_model_is_fail_closed(self):
        source=(ROOT/'app/src/androidTest/java/com/shadow/haushaltsbuch/LocalLlmInstrumentedTest.java').read_text()
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        self.assertIn('LocalLlmInstrumentedTest',ci)
        self.assertIn('new OfflineLlmManager(isolated)',source)
        self.assertIn('llm.generate(',source)
        self.assertIn('llm.importModel(',source)
        self.assertIn('assertFalse(accepted.get())',source)
        self.assertIn('https://example.com/',source)
        self.assertIn('CountDownLatch',source)
        self.assertIn('llm.shutdown()',source)

    def test_disposable_emulator_with_device_pin_stays_locked(self):
        ci=(ROOT/'.github/workflows/android-ci.yml').read_text()
        script=(ROOT/'tests/run_android_pin_lock.sh').read_text()
        source=(ROOT/'app/src/androidTest/java/com/shadow/haushaltsbuch/AppLockWithPinInstrumentedTest.java').read_text()
        self.assertIn('emulator_pin:',ci)
        self.assertIn('bash tests/run_android_pin_lock.sh',ci)
        self.assertIn('AppLockInstrumentedTest',ci)
        self.assertIn('SecureStorageInstrumentedTest',ci)
        self.assertIn('AppLockWithPinInstrumentedTest',script)
        self.assertIn('CI:-',script)
        self.assertIn('emulator-',script)
        self.assertIn('locksettings set-pin',script)
        self.assertIn('locksettings clear --old',script)
        self.assertIn('manager.isDeviceSecure()',source)
        self.assertIn('assertTrue("CI setup must enroll',source)
        self.assertIn('containsWebView(root)',source)
        self.assertIn('FLAG_SECURE',source)

    def test_sensitive_file_ignore_patterns(self):
        ignored=(ROOT/'.gitignore').read_text()
        for ext in ('*.jks','*.keystore','*.db','*.apk','*.hbk','*.litertlm','*.gguf'):
            self.assertIn(ext, ignored)

if __name__=='__main__':
    unittest.main()
