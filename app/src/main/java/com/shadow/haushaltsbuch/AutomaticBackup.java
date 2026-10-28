package com.shadow.haushaltsbuch;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import org.json.JSONObject;

/**
 * Private, fully offline recurring backup scheduler.
 *
 * A password-derived key is wrapped with a separate non-exportable Keystore key,
 * never saved as plaintext. The password is required to open HBK1 backups on any
 * other device. This unattended mode means an unlocked, compromised device could
 * request backups: do not describe it as a hardware-authenticated user action.
 */
public final class AutomaticBackup {
    static final String WORK_NAME = "haushaltsbuch.offline.auto-backup";
    private static final String PREFS = "haushaltsbuch.auto_backup.v1";
    private static final String KEY_ALIAS = "haushaltsbuch.autobackup.wrap.v1";
    private static final SecureRandom RNG = new SecureRandom();
    private static final int GCM_TAG_BITS = 128;
    private static final int KEY_BYTES = 32;

    private AutomaticBackup() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Only the standard Android external storage provider is accepted, never cloud providers. */
    public static boolean isLocalTree(Uri folder) {
        return folder != null
                && "content".equals(folder.getScheme())
                && "com.android.externalstorage.documents".equals(folder.getAuthority())
                && DocumentsContract.isTreeUri(folder);
    }

    public static String configure(Context context, Uri folder, String frequency, int weekday,
                                   int hour, int minute, String password) {
        if (!isLocalTree(folder)) return "ERR:local-folder-required";
        if (!"daily".equals(frequency) && !"weekly".equals(frequency)) return "ERR:frequency";
        if (weekday < Calendar.SUNDAY || weekday > Calendar.SATURDAY
                || hour < 0 || hour > 23 || minute < 0 || minute > 59)
            return "ERR:time";
        if (password == null || password.length() < 12 || password.length() > 200)
            return "ERR:password";
        byte[] derived = null;
        try {
            byte[] salt = new byte[16];
            RNG.nextBytes(salt);
            derived = PortableBackup.deriveForSchedule(password, salt);
            String wrapped = wrapKey(derived);
            // Do not persist password, unencrypted derived key, or any finance data.
            boolean saved = prefs(context).edit()
                    .putString("folder", folder.toString())
                    .putString("frequency", frequency)
                    .putInt("weekday", weekday)
                    .putInt("hour", hour)
                    .putInt("minute", minute)
                    .putString("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
                    .putString("wrappedKey", wrapped)
                    .putBoolean("enabled", true)
                    .remove("lastError")
                    .commit();
            if (!saved) return "ERR:storage";
            schedule(context, frequency, weekday, hour, minute);
            return "OK";
        } catch (Exception e) {
            // No partially enabled backup schedule should survive a setup failure.
            disable(context);
            return "ERR:setup";
        } finally {
            if (derived != null) Arrays.fill(derived, (byte) 0);
        }
    }

    public static void disable(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
        prefs(context).edit()
                .remove("folder").remove("frequency").remove("weekday")
                .remove("hour").remove("minute").remove("salt").remove("wrappedKey")
                .putBoolean("enabled", false).commit();
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {}
    }

    private static void schedule(Context context, String frequency, int weekday, int hour, int minute) {
        boolean weekly = "weekly".equals(frequency);
        long interval = weekly ? 7 : 1;
        long delay = delayToNextScheduledTime(weekly, weekday, hour, minute);
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                AutoBackupWorker.class, interval, TimeUnit.DAYS)
                .setInitialDelay(delay, TimeUnit.MILLISECONDS)
                .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, request);
    }

    /** Future first run at the requested local wall-clock time. Actual run can be delayed by Android. */
    static long delayToNextScheduledTime(boolean weekly, int weekday, int hour, int minute) {
        Calendar now = Calendar.getInstance();
        Calendar next = (Calendar) now.clone();
        next.set(Calendar.HOUR_OF_DAY, hour);
        next.set(Calendar.MINUTE, minute);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (weekly) next.set(Calendar.DAY_OF_WEEK, weekday);
        if (next.getTimeInMillis() <= now.getTimeInMillis())
            next.add(Calendar.DAY_OF_MONTH, weekly ? 7 : 1);
        return Math.max(1000, next.getTimeInMillis() - now.getTimeInMillis());
    }

    private static SecretKey wrapKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry)
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
        return gen.generateKey();
    }

    private static String wrapKey(byte[] plain) throws Exception {
        // Android Keystore GCM encryption generates the IV; caller-supplied IVs are refused.
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.ENCRYPT_MODE, wrapKey());
        byte[] nonce = aes.getIV();
        if (nonce == null || nonce.length != 12)
            throw new IllegalStateException("Unexpected Android Keystore GCM IV");
        byte[] encrypted = aes.doFinal(plain);
        byte[] envelope = new byte[nonce.length + encrypted.length];
        System.arraycopy(nonce, 0, envelope, 0, nonce.length);
        System.arraycopy(encrypted, 0, envelope, nonce.length, encrypted.length);
        return Base64.encodeToString(envelope, Base64.NO_WRAP);
    }

    private static byte[] unwrapKey(String encoded) throws Exception {
        byte[] envelope = Base64.decode(encoded, Base64.DEFAULT);
        if (envelope.length != 12 + KEY_BYTES + 16) throw new IllegalArgumentException("key format");
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, wrapKey(), new GCMParameterSpec(
                GCM_TAG_BITS, Arrays.copyOfRange(envelope, 0, 12)));
        return aes.doFinal(envelope, 12, envelope.length - 12);
    }

    /** Do not put credentials or finance data into WorkManager input/state or log output. */
    static boolean perform(Context context) {
        SharedPreferences state = prefs(context);
        if (!state.getBoolean("enabled", false)) return true;
        Uri folder = Uri.parse(state.getString("folder", ""));
        if (!isLocalTree(folder)) {
            markError(context, "Ordner nicht lokal");
            return false;
        }
        byte[] derived = null;
        Uri created = null;
        try {
            String raw = new SecureStore(context).read();
            if (!raw.startsWith("OK:")) throw new IllegalStateException("source unreadable");
            derived = unwrapKey(state.getString("wrappedKey", ""));
            byte[] salt = Base64.decode(state.getString("salt", ""), Base64.DEFAULT);
            String encrypted = PortableBackup.encryptWithDerivedKey(raw.substring(3), derived, salt);
            if (!encrypted.startsWith("HBK1:")) throw new IllegalStateException("encryption failed");
            String filename = "Haushaltsbuch-" +
                    new SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", Locale.GERMANY)
                            .format(new Date()) + ".hbk";
            Uri directory = DocumentsContract.buildDocumentUriUsingTree(
                    folder, DocumentsContract.getTreeDocumentId(folder));
            created = DocumentsContract.createDocument(context.getContentResolver(), directory,
                    "application/octet-stream", filename);
            if (created == null) throw new IllegalStateException("cannot create document");
            try (OutputStream output = context.getContentResolver().openOutputStream(created, "wt")) {
                if (output == null) throw new IllegalStateException("cannot open document");
                output.write(encrypted.getBytes(StandardCharsets.UTF_8));
                output.flush();
            }
            state.edit().putLong("lastSuccess", System.currentTimeMillis())
                    .remove("lastError").apply();
            return true;
        } catch (Exception e) {
            if (created != null) try {
                DocumentsContract.deleteDocument(context.getContentResolver(), created);
            } catch (Exception ignored) {}
            markError(context, "Sicherung fehlgeschlagen – Ordner, Passwortschutz und Speicher prüfen");
            return false;
        } finally {
            if (derived != null) Arrays.fill(derived, (byte) 0);
        }
    }

    private static void markError(Context c, String reason) {
        prefs(c).edit().putString("lastError", reason).apply();
    }

    public static String status(Context context) {
        SharedPreferences p = prefs(context);
        try {
            JSONObject result = new JSONObject();
            result.put("enabled", p.getBoolean("enabled", false));
            result.put("frequency", p.getString("frequency", "off"));
            result.put("weekday", p.getInt("weekday", 1));
            result.put("hour", p.getInt("hour", 20));
            result.put("minute", p.getInt("minute", 0));
            result.put("lastSuccess", p.getLong("lastSuccess", 0));
            result.put("lastError", p.getString("lastError", ""));
            return result.toString();
        } catch (Exception e) {
            return "{\"enabled\":false,\"frequency\":\"off\"}";
        }
    }
}
