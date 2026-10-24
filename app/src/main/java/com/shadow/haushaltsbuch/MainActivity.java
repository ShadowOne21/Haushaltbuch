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
    private static final int SAVE_BACKUP = 2101, OPEN_BACKUP = 2102;
    private static final int MAX_BACKUP_BYTES = 12 * 1024 * 1024;
    private WebView view;
    private String pendingEncryptedBackup;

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
