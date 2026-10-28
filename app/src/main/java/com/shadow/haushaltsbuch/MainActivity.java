package com.shadow.haushaltsbuch;

import android.app.Activity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import androidx.fragment.app.FragmentActivity;
import java.util.ArrayDeque;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Base64;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Offline WebView shell. Only bundled assets are loaded; ciphertext is shared via SAF. */
public class MainActivity extends FragmentActivity {
    private static final int SAVE_BACKUP = 2101, OPEN_BACKUP = 2102, AUTO_FOLDER = 2103, LOCAL_MODEL = 2104;
    private static final int MAX_BACKUP_BYTES = 12 * 1024 * 1024;
    private WebView view;
    private FrameLayout appRoot;
    private AppLockController appLock;
    private OfflineLlmManager localModel;
    private final ArrayDeque<String> deferredScripts = new ArrayDeque<>();
    private String pendingEncryptedBackup;
    // Only in RAM while the Android folder picker is open. Never write passwords to disk.
    private String pendingAutoPassword, pendingAutoFrequency;
    private int pendingAutoWeekday, pendingAutoHour, pendingAutoMinute, pendingAutoKeep;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Hide financial data in screenshots, screen recording and the task switcher.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE);
        // Migrate older periodic backup work without needing a new password.
        AutomaticBackup.reconcileSchedule(getApplicationContext());
        appRoot = new FrameLayout(this);
        setContentView(appRoot);

        // Show the native lock first. The WebView is not constructed or loaded
        // until the OS has successfully authenticated this device's user.
        appLock = new AppLockController(this, appRoot,
                this::showProtectedContent, this::hideProtectedContent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (appLock != null) appLock.onResume();
    }

    @Override
    protected void onPause() {
        if (appLock != null) appLock.onPause();
        super.onPause();
    }

    private void hideProtectedContent() {
        if (view != null) {
            view.setVisibility(View.INVISIBLE);
            view.onPause();
        }
    }

    private void showProtectedContent() {
        if (view == null) initializeWebView();
        view.onResume();
        view.setVisibility(View.VISIBLE);
        while (!deferredScripts.isEmpty()) {
            view.evaluateJavascript(deferredScripts.removeFirst(), null);
        }
    }

    private void initializeWebView() {
        view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // Needed only to migrate older localStorage data.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !isAsset(r.getUrl().toString());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !isAsset(url);
            }
        });
        view.addJavascriptInterface(new SecureStore(this), "HaushaltsSecureStore");
        view.addJavascriptInterface(new BackupBridge(this), "HaushaltsBackup");
        if (localModel == null) localModel = new OfflineLlmManager(getApplicationContext());
        view.addJavascriptInterface(new LlmBridge(this), "HaushaltsLLM");
        appRoot.addView(view, 0, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        view.loadUrl("file:///android_asset/index.html");
    }

    private void runJavascriptWhenUnlocked(String javascript) {
        if (view == null) return;
        if (appLock != null && appLock.isUnlocked()) {
            view.evaluateJavascript(javascript, null);
        } else if (deferredScripts.size() < 16) {
            deferredScripts.addLast(javascript);
        }
    }

    @Override
    protected void onDestroy() {
        deferredScripts.clear();
        if (localModel != null) {
            localModel.shutdown();
            localModel = null;
        }
        if (view != null) {
            appRoot.removeView(view);
            view.destroy();
            view = null;
        }
        super.onDestroy();
    }

    private boolean isAsset(String url) {
        return url != null && url.startsWith("file:///android_asset/")
            && !url.contains("..") && !url.contains("?") && !url.contains("#");
    }

    /** Never bundle/download weights. Only accept a local Android document. */
    public void chooseLocalModel() {
        if (appLock == null || !appLock.isUnlocked()) return;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        intent.setType("*/*");
        startActivityForResult(intent, LOCAL_MODEL);
    }

    public String llmStatus() {
        return localModel == null ? "{\"installed\":false}" : localModel.status();
    }

    private void notifyLocalModelAnswer(boolean success, String response) {
        runJavascriptWhenUnlocked("onLocalModelAnswer("
                + (success ? "true" : "false") + ","
                + JSONObject.quote(response) + ")");
    }

    public void askLocalModel(String question, String verifiedFacts) {
        // The @JavascriptInterface method posts to the UI thread. The user may
        // have already left the app before it executes: always acknowledge
        // rejected requests so the chat never remains permanently "busy".
        if (appLock == null || !appLock.isUnlocked() || localModel == null) {
            notifyLocalModelAnswer(false, "Die App muss zur KI-Anfrage entsperrt sein.");
            return;
        }
        if (question == null || verifiedFacts == null
                || question.length() > 350 || verifiedFacts.length() > 2400) {
            notifyLocalModelAnswer(false, "Die lokale KI-Anfrage ist ungültig.");
            return;
        }
        try {
            // Only the question and the validated financial summary are supplied.
            localModel.generate(question, verifiedFacts, (success, response) ->
                runOnUiThread(() -> notifyLocalModelAnswer(success, response))
            );
        } catch (RuntimeException e) {
            // e.g. executor already shut down after Activity destruction.
            notifyLocalModelAnswer(false, "Die lokale KI ist gerade nicht verfügbar.");
        }
    }

    public void deleteLocalModel() {
        if (appLock == null || !appLock.isUnlocked() || localModel == null) return;
        localModel.removeModel((success, message) ->
            runOnUiThread(() -> {
                runJavascriptWhenUnlocked("onLocalModelStatus("
                        + (success ? "true" : "false") + ","
                        + JSONObject.quote(message) + ")");
            })
        );
    }

    public void chooseBackupTarget(String ciphertext) {
        pendingEncryptedBackup = ciphertext;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true); // Prefer local device storage only.
        intent.setType("application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, "Haushaltsbuch-Backup-" + new java.text.SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", java.util.Locale.GERMANY).format(new java.util.Date()) + ".hbk");
        startActivityForResult(intent, SAVE_BACKUP);
    }

    public void chooseBackupSource() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true); // Prefer local device storage only.
        intent.setType("*/*");
        startActivityForResult(intent, OPEN_BACKUP);
    }

    public void beginAutomaticSetup(String frequency, int weekday, int hour, int minute,
                                    int keep, String password) {
        if (password == null || password.length() < 12 || password.length() > 200
                || (!"daily".equals(frequency) && !"weekly".equals(frequency))
                || weekday < 1 || weekday > 7 || hour < 0 || hour > 23
                || minute < 0 || minute > 59 || !BackupRetention.validKeep(keep)) {
            tellWeb("Bitte Backup-Passwort und Zeit prüfen");
            return;
        }
        pendingAutoPassword = password;
        pendingAutoFrequency = frequency;
        pendingAutoWeekday = weekday;
        pendingAutoHour = hour;
        pendingAutoMinute = minute;
        pendingAutoKeep = keep;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        startActivityForResult(intent, AUTO_FOLDER);
    }

    private void notifyAutomaticStatus() {
        runJavascriptWhenUnlocked(
                "if(typeof renderAutomaticBackupStatus==='function')renderAutomaticBackupStatus()");
    }

    private void tellWeb(String message) {
        runJavascriptWhenUnlocked("toast(" + JSONObject.quote(message) + ")");
    }

    private void deliverEncrypted(String ciphertext) {
        runJavascriptWhenUnlocked("onEncryptedBackupLoaded(" + JSONObject.quote(ciphertext) + ")");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent intent) {
        super.onActivityResult(requestCode, resultCode, intent);
        if (appLock != null && appLock.onCredentialActivityResult(requestCode, resultCode)) return;
        if (requestCode == SAVE_BACKUP) {
            String ciphertext = pendingEncryptedBackup;
            pendingEncryptedBackup = null;
            if (resultCode != RESULT_OK || intent == null || ciphertext == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(intent.getData(), "wt")) {
                if (out == null) throw new IllegalStateException("no output");
                out.write(ciphertext.getBytes(StandardCharsets.UTF_8));
                out.flush();
                tellWeb("Verschlüsselte Sicherung gespeichert");
            } catch (Exception e) { tellWeb("Sicherung konnte nicht gespeichert werden"); }
        } else if (requestCode == AUTO_FOLDER) {
            final String pwd = pendingAutoPassword;
            final String freq = pendingAutoFrequency;
            final int day = pendingAutoWeekday, hour = pendingAutoHour, minute = pendingAutoMinute,
                    keep = pendingAutoKeep;
            pendingAutoPassword = null;
            pendingAutoFrequency = null;
            if (resultCode != RESULT_OK || intent == null || pwd == null) return;
            final Uri folder = intent.getData();
            if (!AutomaticBackup.isLocalTree(folder)) {
                tellWeb("Bitte einen lokalen Ordner im Android-Gerätespeicher wählen");
                return;
            }
            try {
                int flags = intent.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                if ((flags & (Intent.FLAG_GRANT_READ_URI_PERMISSION |
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) !=
                        (Intent.FLAG_GRANT_READ_URI_PERMISSION |
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
                    throw new SecurityException("No write grant");
                getContentResolver().takePersistableUriPermission(folder, flags);
            } catch (Exception e) {
                tellWeb("Dauerhafter Ordnerzugriff konnte nicht eingerichtet werden");
                return;
            }
            new Thread(() -> {
                final String result = AutomaticBackup.configure(
                        getApplicationContext(), folder, freq, day, hour, minute, keep, pwd);
                runOnUiThread(() -> {
                    tellWeb("OK".equals(result)
                            ? "Automatische Sicherung eingerichtet (Uhrzeit ungefähr)"
                            : "Automatische Sicherung konnte nicht aktiviert werden");
                    notifyAutomaticStatus();
                });
            }, "Haushaltsbuch-Backup-Setup").start();
        } else if (requestCode == LOCAL_MODEL && resultCode == RESULT_OK
                && intent != null && intent.getData() != null && localModel != null) {
            final Uri selected = intent.getData();
            if (!OfflineLlmManager.Companion.isLocalUri(selected)) {
                tellWeb("Bitte ein lokales Modell aus Downloads oder Gerätespeicher auswählen");
                return;
            }
            // The model is copied and SHA-256 hashed off the UI thread.
            localModel.importModel(selected, (success, message) ->
                runOnUiThread(() -> runJavascriptWhenUnlocked("onLocalModelStatus("
                        + (success ? "true" : "false") + ","
                        + JSONObject.quote(message) + ")"))
            );
        } else if (requestCode == OPEN_BACKUP && resultCode == RESULT_OK && intent != null) {
            try (InputStream in = getContentResolver().openInputStream(intent.getData())) {
                if (in == null) throw new IllegalStateException("no input");
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int n;
                while ((n = in.read(chunk)) != -1) {
                    if (buf.size() + n > MAX_BACKUP_BYTES) throw new IllegalArgumentException("oversized");
                    buf.write(chunk, 0, n);
                }
                String content = buf.toString("UTF-8").trim();
                if (!content.startsWith("HBK1:")) throw new IllegalArgumentException("format");
                deliverEncrypted(content);
            } catch (Exception e) { tellWeb("Keine gültige verschlüsselte Sicherungsdatei"); }
        }
    }

    @Override
    public void onBackPressed() {
        if (appLock == null || !appLock.isUnlocked()) {
            finish();
            return;
        }
        if (view != null && view.canGoBack()) view.goBack();
        else super.onBackPressed();
    }
}
