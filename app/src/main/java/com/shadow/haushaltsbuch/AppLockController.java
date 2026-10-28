package com.shadow.haushaltsbuch;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.fragment.app.FragmentActivity;

/**
 * Native app access gate. Sensitive WebView is not created before first unlock;
 * on every background transition the UI is covered and hidden again.
 *
 * This is an access gate (not a crypto key requiring each biometric authentication).
 * The unattended backup service needs its separate device-protected key.
 */
final class AppLockController {
    static final int DEVICE_CREDENTIAL_REQUEST = 3104;

    private final FragmentActivity activity;
    private final Runnable showContent;
    private final Runnable hideContent;
    private final View cover;
    private final TextView message;
    private final BiometricPrompt prompt;
    private boolean resumed;
    private boolean unlocked;
    private boolean prompting;
    private boolean confirmingCredential;
    private boolean pendingCredentialSuccess;
    private boolean autoRequest = true;

    AppLockController(FragmentActivity activity, FrameLayout root,
                      Runnable showContent, Runnable hideContent) {
        this.activity = activity;
        this.showContent = showContent;
        this.hideContent = hideContent;

        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(36, 36, 36, 36);
        layout.setBackgroundColor(Color.rgb(23, 61, 49));
        TextView title = new TextView(activity);
        title.setText("Haushaltsbuch");
        title.setTextSize(26);
        title.setTextColor(Color.WHITE);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        layout.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        message = new TextView(activity);
        message.setText("Geschützt. Zum Öffnen mit Fingerabdruck oder Gerätesperre anmelden.");
        message.setTextSize(15);
        message.setTextColor(Color.WHITE);
        message.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams msgParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        msgParams.topMargin = 18;
        msgParams.bottomMargin = 24;
        layout.addView(message, msgParams);

        Button unlockButton = new Button(activity);
        unlockButton.setText("Entsperren");
        unlockButton.setOnClickListener(v -> requestUnlock());
        layout.addView(unlockButton, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        cover = layout;
        root.addView(cover, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        prompt = new BiometricPrompt(activity, new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(
                    @NonNull BiometricPrompt.AuthenticationResult result) {
                prompting = false;
                if (resumed) grantAccess();
                else pendingCredentialSuccess = true;
            }
            @Override public void onAuthenticationError(int code, @NonNull CharSequence text) {
                prompting = false;
                if (code == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                        || code == BiometricPrompt.ERROR_LOCKOUT
                        || code == BiometricPrompt.ERROR_LOCKOUT_PERMANENT) {
                    requestDeviceCredential();
                    return;
                }
                message.setText("Nicht entsperrt. Zum erneuten Versuch tippen.");
            }
        });
    }

    boolean isUnlocked() { return unlocked; }

    void onResume() {
        resumed = true;
        if (pendingCredentialSuccess) {
            pendingCredentialSuccess = false;
            grantAccess();
        } else if (!unlocked && autoRequest && !prompting && !confirmingCredential) {
            autoRequest = false;
            // Start after the fragment lifecycle has reached RESUMED.
            activity.getWindow().getDecorView().post(this::requestUnlock);
        }
    }

    void onPause() {
        resumed = false;
        unlocked = false;
        cover.setVisibility(View.VISIBLE);
        hideContent.run();
        if (!prompting && !confirmingCredential) autoRequest = true;
    }

    boolean onCredentialActivityResult(int requestCode, int resultCode) {
        if (requestCode != DEVICE_CREDENTIAL_REQUEST) return false;
        confirmingCredential = false;
        if (resultCode == Activity.RESULT_OK) {
            if (resumed) grantAccess();
            else pendingCredentialSuccess = true;
        } else {
            message.setText("Anmeldung abgebrochen. Zum erneuten Versuch tippen.");
        }
        return true;
    }

    private boolean hasDeviceLock() {
        KeyguardManager keyguard = (KeyguardManager) activity.getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isDeviceSecure();
    }

    private void requestUnlock() {
        if (!resumed || unlocked || prompting || confirmingCredential) return;
        if (!hasDeviceLock()) {
            message.setText("Bitte zuerst eine sichere Geräte-PIN, ein Muster oder Passwort "
                    + "in den Android-Einstellungen einrichten.");
            return; // Fail closed: no access without a secure Android device lock.
        }
        if (Build.VERSION.SDK_INT >= 30) {
            final int allowed = BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            try {
                if (BiometricManager.from(activity).canAuthenticate(allowed)
                        == BiometricManager.BIOMETRIC_SUCCESS) {
                    BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                            .setTitle("Haushaltsbuch entsperren")
                            .setSubtitle("Fingerabdruck oder Geräte-PIN")
                            .setAllowedAuthenticators(allowed)
                            .build();
                    prompting = true;
                    prompt.authenticate(info);
                    return;
                }
            } catch (RuntimeException ignored) { prompting = false; }
            requestDeviceCredential();
        } else if (Build.VERSION.SDK_INT >= 28
                && BiometricManager.from(activity).canAuthenticate(
                    BiometricManager.Authenticators.BIOMETRIC_WEAK)
                    == BiometricManager.BIOMETRIC_SUCCESS) {
            // API 28–29 does not support STRONG | DEVICE_CREDENTIAL together.
            try {
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle("Haushaltsbuch entsperren")
                        .setSubtitle("Fingerabdruck oder Geräte-PIN")
                        .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
                        .setNegativeButtonText("Geräte-PIN verwenden")
                        .build();
                prompting = true;
                prompt.authenticate(info);
            } catch (RuntimeException ex) {
                prompting = false;
                requestDeviceCredential();
            }
        } else {
            // Android 7–8 uses the system device PIN/pattern/password screen.
            requestDeviceCredential();
        }
    }

    @SuppressWarnings("deprecation")
    private void requestDeviceCredential() {
        if (!resumed || confirmingCredential || !hasDeviceLock()) return;
        KeyguardManager keyguard = (KeyguardManager)
                activity.getSystemService(Context.KEYGUARD_SERVICE);
        if (keyguard == null) return;
        Intent intent = keyguard.createConfirmDeviceCredentialIntent(
                "Haushaltsbuch entsperren", "Geräte-PIN, Muster oder Passwort eingeben");
        if (intent == null) {
            message.setText("Geräteanmeldung nicht verfügbar.");
            return;
        }
        try {
            confirmingCredential = true;
            activity.startActivityForResult(intent, DEVICE_CREDENTIAL_REQUEST);
        } catch (RuntimeException ex) {
            confirmingCredential = false;
            message.setText("Geräteanmeldung konnte nicht gestartet werden.");
        }
    }

    private void grantAccess() {
        if (!resumed || unlocked) return;
        if (!hasDeviceLock()) return;
        unlocked = true;
        autoRequest = false;
        showContent.run();
        cover.setVisibility(View.GONE);
    }
}
