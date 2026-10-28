package com.shadow.haushaltsbuch;

import android.webkit.JavascriptInterface;

/** Narrow WebView bridge: only ciphertext is passed to Android file picker. */
public final class BackupBridge {
    private final MainActivity host;
    BackupBridge(MainActivity host) { this.host = host; }

    @JavascriptInterface public String encrypt(String json, String password) {
        return PortableBackup.encrypt(json, password);
    }
    @JavascriptInterface public String decrypt(String ciphertext, String password) {
        return PortableBackup.decrypt(ciphertext, password);
    }
    @JavascriptInterface public void saveEncrypted(String ciphertext) {
        if (ciphertext != null && ciphertext.startsWith("HBK1:") && ciphertext.length() <= 16000000)
            host.runOnUiThread(() -> host.chooseBackupTarget(ciphertext));
    }
    @JavascriptInterface public void openEncrypted() {
        host.runOnUiThread(() -> host.chooseBackupSource());
    }
    @JavascriptInterface public String automaticStatus() {
        return AutomaticBackup.status(host);
    }

    @JavascriptInterface public void chooseAutomaticFolder(String frequency, int weekday,
                                                           int hour, int minute, int keep, String password) {
        host.runOnUiThread(() -> host.beginAutomaticSetup(
                frequency, weekday, hour, minute, keep, password));
    }

    @JavascriptInterface public String disableAutomatic() {
        try { AutomaticBackup.disable(host); return "OK"; }
        catch (Exception e) { return "ERR:disable"; }
    }

}
