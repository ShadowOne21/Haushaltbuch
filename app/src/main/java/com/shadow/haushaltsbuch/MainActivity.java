package com.shadow.haushaltsbuch;

import android.app.Activity;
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
public class MainActivity extends Activity {
    private static final int SAVE_BACKUP = 2101, OPEN_BACKUP = 2102, AUTO_FOLDER = 2103;
    private static final int MAX_BACKUP_BYTES = 12 * 1024 * 1024;
    private WebView view;
    private String pendingEncryptedBackup;
    // Only in RAM while the Android folder picker is open. Never write passwords to disk.
    private String pendingAutoPassword, pendingAutoFrequency;
    private int pendingAutoWeekday, pendingAutoHour, pendingAutoMinute;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
        view.loadUrl("file:///android_asset/index.html");
        setContentView(view);
    }

    private boolean isAsset(String url) {
        return url != null && url.startsWith("file:///android_asset/")
            && !url.contains("..") && !url.contains("?") && !url.contains("#");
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
                                    String password) {
        if (password == null || password.length() < 12 || password.length() > 200
                || (!"daily".equals(frequency) && !"weekly".equals(frequency))
                || weekday < 1 || weekday > 7 || hour < 0 || hour > 23
                || minute < 0 || minute > 59) {
            tellWeb("Bitte Backup-Passwort und Zeit prüfen");
            return;
        }
        pendingAutoPassword = password;
        pendingAutoFrequency = frequency;
        pendingAutoWeekday = weekday;
        pendingAutoHour = hour;
        pendingAutoMinute = minute;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        startActivityForResult(intent, AUTO_FOLDER);
    }

    private void notifyAutomaticStatus() {
        if (view != null) view.evaluateJavascript(
                "if(typeof renderAutomaticBackupStatus==='function')renderAutomaticBackupStatus()", null);
    }

    private void tellWeb(String message) {
        if (view != null) view.evaluateJavascript("toast(" + JSONObject.quote(message) + ")", null);
    }

    private void deliverEncrypted(String ciphertext) {
        if (view != null)
            view.evaluateJavascript("onEncryptedBackupLoaded(" + JSONObject.quote(ciphertext) + ")", null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent intent) {
        super.onActivityResult(requestCode, resultCode, intent);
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
            final int day = pendingAutoWeekday, hour = pendingAutoHour, minute = pendingAutoMinute;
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
                if ((flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0)
                    throw new SecurityException("No write grant");
                getContentResolver().takePersistableUriPermission(folder, flags);
            } catch (Exception e) {
                tellWeb("Dauerhafter Ordnerzugriff konnte nicht eingerichtet werden");
                return;
            }
            new Thread(() -> {
                final String result = AutomaticBackup.configure(
                        getApplicationContext(), folder, freq, day, hour, minute, pwd);
                runOnUiThread(() -> {
                    tellWeb("OK".equals(result)
                            ? "Automatische Sicherung eingerichtet (Uhrzeit ungefähr)"
                            : "Automatische Sicherung konnte nicht aktiviert werden");
                    notifyAutomaticStatus();
                });
            }, "Haushaltsbuch-Backup-Setup").start();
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
}
