package com.shadow.haushaltsbuch;

import android.content.Context;
import android.content.ContentResolver;
import android.database.Cursor;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import org.json.JSONObject;
import org.json.JSONArray;

/**
 * Private, fully offline recurring backup scheduler.
 *
 * A password-derived key is wrapped with a separate non-exportable Keystore key,
 * never saved as plaintext. The password is required to open HBK1 backups on any
 * other device. This unattended mode means an unlocked, compromised device could
 * request backups: do not describe it as a hardware-authenticated user action.
 */
public final class AutomaticBackup {
    static final String LEGACY_PERIODIC_NAME = "haushaltsbuch.offline.auto-backup";
    static final String WORK_NAME = "haushaltsbuch.offline.auto-backup.wallclock.v2";
    private static final String PREFS = "haushaltsbuch.auto_backup.v1";
    private static final String KEY_ALIAS = "haushaltsbuch.autobackup.wrap.v1";
    private static final SecureRandom RNG = new SecureRandom();
    private static final int GCM_TAG_BITS = 128;
    private static final int KEY_BYTES = 32;
    private static final int MAX_TRACKED = 500;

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

    public static synchronized String configure(Context context, Uri folder, String frequency, int weekday,
                                   int hour, int minute, int keep, String password) {
        if (!isLocalTree(folder)) return "ERR:local-folder-required";
        if (!"daily".equals(frequency) && !"weekly".equals(frequency)) return "ERR:frequency";
        if (weekday < Calendar.SUNDAY || weekday > Calendar.SATURDAY
                || hour < 0 || hour > 23 || minute < 0 || minute > 59)
            return "ERR:time";
        if (!BackupRetention.validKeep(keep)) return "ERR:retention";
        if (password == null || password.length() < 12 || password.length() > 200)
            return "ERR:password";
        byte[] derived = null;
        try {
            byte[] salt = new byte[16];
            RNG.nextBytes(salt);
            derived = PortableBackup.deriveForSchedule(password, salt);
            String wrapped = wrapKey(derived);
            byte[] newSession = new byte[16];
            RNG.nextBytes(newSession);
            // Do not persist password, unencrypted derived key, or any finance data.
            boolean saved = prefs(context).edit()
                    .putString("folder", folder.toString())
                    .putString("frequency", frequency)
                    .putInt("weekday", weekday)
                    .putInt("hour", hour)
                    .putInt("minute", minute)
                    .putString("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
                    .putString("wrappedKey", wrapped)
                    .putString("session", Base64.encodeToString(newSession, Base64.NO_WRAP))
                    .putString("trackedFiles", "[]")
                    .putInt("keep", keep)
                    .putBoolean("enabled", true)
                    .remove("lastSuccess")
                    .remove("lastError")
                    .commit();
            if (!saved) return "ERR:storage";
            if (!replanForClockChange(context)) {
                disable(context);
                return "ERR:schedule";
            }
            return "OK";
        } catch (Exception e) {
            // No partially enabled backup schedule should survive a setup failure.
            disable(context);
            return "ERR:setup";
        } finally {
            if (derived != null) Arrays.fill(derived, (byte) 0);
        }
    }

    public static synchronized void disable(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
        WorkManager.getInstance(context).cancelUniqueWork(LEGACY_PERIODIC_NAME);
        prefs(context).edit()
                .remove("folder").remove("frequency").remove("weekday")
                .remove("hour").remove("minute").remove("salt").remove("wrappedKey")
                .remove("session").remove("trackedFiles").remove("keep")
                .remove("generation").remove("nextScheduledAt")
                .remove("lastSuccess").remove("lastError")
                .putBoolean("enabled", false).commit();
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {}
    }

    /**
     * Replace any old initial-delay/periodic work when the local timezone or
     * system clock changes. Also migrates enabled installs from periodic v1.
     * No financial data or password is supplied to WorkManager.
     */
    public static synchronized boolean replanForClockChange(Context context) {
        SharedPreferences p = prefs(context);
        WorkManager wm = WorkManager.getInstance(context);
        wm.cancelUniqueWork(LEGACY_PERIODIC_NAME);
        if (!p.getBoolean("enabled", false)) return true;
        byte[] random = new byte[16];
        RNG.nextBytes(random);
        String generation = Base64.encodeToString(random, Base64.NO_WRAP);
        if (!p.edit().putString("generation", generation).commit()) {
            markError(context, "Zeitplanung konnte nicht gespeichert werden");
            return false;
        }
        try {
            enqueueAtNextLocalTime(context, p, generation, ExistingWorkPolicy.REPLACE);
            return true;
        } catch (RuntimeException e) {
            markError(context, "Zeitplanung konnte nicht aktualisiert werden");
            return false;
        }
    }

    /** Existing schedules are migrated once when the app first opens after updating. */
    public static synchronized void reconcileSchedule(Context context) {
        SharedPreferences p = prefs(context);
        if (p.getBoolean("enabled", false)
                && p.getString("generation", "").isEmpty())
            replanForClockChange(context);
        else
            WorkManager.getInstance(context).cancelUniqueWork(LEGACY_PERIODIC_NAME);
    }

    public static synchronized boolean isCurrentGeneration(Context context, String generation) {
        if (generation == null || generation.isEmpty()) return false;
        SharedPreferences p = prefs(context);
        return p.getBoolean("enabled", false)
                && generation.equals(p.getString("generation", ""));
    }

    /** Append, don't replace the running worker; a stale generation never appends. */
    static synchronized void scheduleFollowingRun(Context context, String generation) {
        if (!isCurrentGeneration(context, generation)) return;
        try {
            enqueueAtNextLocalTime(context, prefs(context), generation,
                    ExistingWorkPolicy.APPEND_OR_REPLACE);
        } catch (RuntimeException e) {
            markError(context, "Folgesicherung konnte nicht geplant werden");
        }
    }

    private static void enqueueAtNextLocalTime(Context context, SharedPreferences p,
                                               String generation, ExistingWorkPolicy policy) {
        long now = System.currentTimeMillis();
        long next = BackupSchedule.nextRun(now, p.getString("frequency", "off"),
                p.getInt("weekday", Calendar.SUNDAY), p.getInt("hour", 20),
                p.getInt("minute", 0), java.util.TimeZone.getDefault());
        Data input = new Data.Builder().putString("scheduleGeneration", generation).build();
        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(AutoBackupWorker.class)
                .setInputData(input)
                .setInitialDelay(Math.max(1000, next - now), TimeUnit.MILLISECONDS)
                .build();
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, policy, work);
        p.edit().putLong("nextScheduledAt", next).apply();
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
        String session = state.getString("session", "");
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
            String filename = "Haushaltsbuch-Auto-" +
                    new SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", Locale.GERMANY)
                            .format(new Date()) + ".hbk";
            Uri directory = DocumentsContract.buildDocumentUriUsingTree(
                    folder, DocumentsContract.getTreeDocumentId(folder));
            created = DocumentsContract.createDocument(context.getContentResolver(), directory,
                    "application/octet-stream", filename);
            if (created == null) throw new IllegalStateException("cannot create document");
            byte[] bytes = encrypted.getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = context.getContentResolver().openOutputStream(created, "wt")) {
                if (output == null) throw new IllegalStateException("cannot open document");
                output.write(bytes);
                output.flush();
            }
            // Never delete an older backup without first reading back every
            // byte of the newly written document through the SAF provider.
            if (!readbackMatches(context.getContentResolver(), created, bytes))
                throw new IllegalStateException("backup readback mismatch");
            SharedPreferences latest = prefs(context);
            // If a user reconfigured/disabled backups while this ran, don't
            // touch the new schedule's history or delete its documents.
            if (!latest.getBoolean("enabled", false)
                    || !session.equals(latest.getString("session", ""))) return true;
            int keep = latest.getInt("keep", 14);
            if (!BackupRetention.validKeep(keep)) throw new IllegalStateException("retention");
            List<String> tracked = readTracked(latest, folder);
            String current = created.toString();
            // First persist the new URI so a crash cannot make it silently
            // untracked before any old backup is removed.
            if (!latest.edit().putString("trackedFiles", encodeTrackedWithNew(tracked, current))
                    .commit()) throw new IllegalStateException("tracking write");
            BackupRetention.Result rotated = BackupRetention.rotate(tracked, current, keep,
                    uri -> deleteTrackedDocument(context, folder, uri));
            SharedPreferences.Editor finish = latest.edit()
                    .putString("trackedFiles", encodeTracked(rotated.tracked))
                    .putLong("lastSuccess", System.currentTimeMillis());
            if (rotated.cleanupFailed)
                finish.putString("lastError", "Backup gespeichert, alte Sicherungen konnten nicht vollständig entfernt werden");
            else finish.remove("lastError");
            if (!finish.commit())
                markError(context, "Backup gespeichert, Aufbewahrungsstatus konnte nicht gespeichert werden");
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

    /**
     * SAF URIs may keep pointing to a file after the user renames it. Never
     * delete a renamed/replaced document or anything outside this tree.
     */
    private static boolean deleteTrackedDocument(Context context, Uri folder, String stored)
            throws Exception {
        if (stored == null || !stored.startsWith(folder.toString() + "/document/"))
            return false;
        Uri document = Uri.parse(stored);
        if (!"com.android.externalstorage.documents".equals(document.getAuthority())
                || !DocumentsContract.isDocumentUri(context, document))
            return false;
        String[] projection = {DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE};
        try (Cursor cursor = context.getContentResolver().query(
                document, projection, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) return false;
            String name = cursor.getString(0);
            String mime = cursor.getString(1);
            if (name == null || !name.matches(
                    "Haushaltsbuch-Auto-[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}\\.hbk")
                    || !"application/octet-stream".equals(mime))
                return false;
        }
        return DocumentsContract.deleteDocument(context.getContentResolver(), document);
    }

    private static boolean readbackMatches(ContentResolver resolver, Uri uri, byte[] expected)
            throws Exception {
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) return false;
            byte[] buffer = new byte[16 * 1024];
            int offset = 0;
            while (offset < expected.length) {
                int n = in.read(buffer, 0, Math.min(buffer.length, expected.length - offset));
                if (n < 0) return false;
                if (n == 0) continue;
                for (int i = 0; i < n; i++)
                    if (buffer[i] != expected[offset + i]) return false;
                offset += n;
            }
            return in.read() == -1;
        }
    }

    private static List<String> readTracked(SharedPreferences p, Uri folder) throws Exception {
        JSONArray array = new JSONArray(p.getString("trackedFiles", "[]"));
        if (array.length() > MAX_TRACKED) throw new IllegalStateException("tracking limit");
        List<String> entries = new ArrayList<>();
        String prefix = folder.toString() + "/document/";
        for (int i = 0; i < array.length(); i++) {
            String entry = array.getString(i);
            // Only document URIs that Android created inside the chosen tree.
            // Never enumerate the user-selected folder or guess names.
            if (!entry.startsWith(prefix)) throw new SecurityException("foreign document");
            entries.add(entry);
        }
        return entries;
    }

    private static String encodeTrackedWithNew(List<String> prior, String current) {
        List<String> updated = new ArrayList<>(prior);
        updated.remove(current);
        updated.add(current);
        return encodeTracked(updated);
    }

    private static String encodeTracked(List<String> tracked) {
        return new JSONArray(tracked).toString();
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
            result.put("keep", p.getInt("keep", 14));
            result.put("trackedCount", new JSONArray(p.getString("trackedFiles", "[]")).length());
            result.put("nextScheduledAt", p.getLong("nextScheduledAt", 0));
            result.put("lastSuccess", p.getLong("lastSuccess", 0));
            result.put("lastError", p.getString("lastError", ""));
            return result.toString();
        } catch (Exception e) {
            return "{\"enabled\":false,\"frequency\":\"off\"}";
        }
    }
}
