package com.shadow.haushaltsbuch;

import android.os.Build;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/** Portable, authenticated, password-encrypted backup envelope (HBK1). */
public final class PortableBackup {
    private static final String PREFIX = "HBK1:";
    private static final byte[] AAD = "Haushaltsbuch.Backup.v1".getBytes(StandardCharsets.UTF_8);
    private static final int SALT_SIZE = 16, IV_SIZE = 12, TAG_BITS = 128;
    private static final int ITERATIONS = 310000, MAX_JSON = 8 * 1024 * 1024;
    private PortableBackup() {}

    public static String encrypt(String json, String password) {
        if (json == null || password == null || password.length() < 12) return "ERR:password-too-short";
        byte[] plain = json.getBytes(StandardCharsets.UTF_8);
        if (plain.length > MAX_JSON) return "ERR:too-large";
        try {
            SecureRandom rng = new SecureRandom();
            byte[] salt = new byte[SALT_SIZE], iv = new byte[IV_SIZE];
            rng.nextBytes(salt); rng.nextBytes(iv);
            byte[] derived = derive(password, salt);
            byte[] encrypted;
            try {
                Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
                aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(derived, "AES"), new GCMParameterSpec(TAG_BITS, iv));
                aes.updateAAD(AAD);
                encrypted = aes.doFinal(plain);
            } finally {
                Arrays.fill(derived, (byte)0);
            }
            byte[] output = new byte[SALT_SIZE + IV_SIZE + encrypted.length];
            System.arraycopy(salt, 0, output, 0, SALT_SIZE);
            System.arraycopy(iv, 0, output, SALT_SIZE, IV_SIZE);
            System.arraycopy(encrypted, 0, output, SALT_SIZE + IV_SIZE, encrypted.length);
            return PREFIX + Base64.encodeToString(output, Base64.NO_WRAP);
        } catch (Exception e) {
            return "ERR:encrypt-failed";
        }
    }

    public static String decrypt(String encoded, String password) {
        if (encoded == null || password == null || !encoded.trim().startsWith(PREFIX))
            return "ERR:invalid-format";
        try {
            String raw = encoded.trim().substring(PREFIX.length());
            if (raw.length() > (MAX_JSON + 1024) * 2) return "ERR:too-large";
            byte[] blob = Base64.decode(raw, Base64.DEFAULT);
            if (blob.length < SALT_SIZE + IV_SIZE + 16 || blob.length > MAX_JSON + 1024)
                return "ERR:invalid-format";
            byte[] salt = Arrays.copyOfRange(blob, 0, SALT_SIZE);
            byte[] iv = Arrays.copyOfRange(blob, SALT_SIZE, SALT_SIZE + IV_SIZE);
            byte[] derived = derive(password, salt);
            try {
                Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
                aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(derived, "AES"), new GCMParameterSpec(TAG_BITS, iv));
                aes.updateAAD(AAD);
                byte[] plain = aes.doFinal(blob, SALT_SIZE + IV_SIZE, blob.length - SALT_SIZE - IV_SIZE);
                return "OK:" + new String(plain, StandardCharsets.UTF_8);
            } finally {
                // Also wipe the temporary key when the password is wrong or
                // the authenticated ciphertext was modified (AEADBadTagException).
                Arrays.fill(derived, (byte)0);
            }
        } catch (Exception e) {
            // A corrupt backup and a wrong password intentionally get the same response.
            return "ERR:wrong-password-or-corrupt";
        }
    }

    /**
     * One-time key derivation when configuring unattended local backups.
     * The derived key (never the password) will be wrapped by Android Keystore.
     * Portable HBK1 files keep the same salt and randomize the IV for each backup.
     */
    public static byte[] deriveForSchedule(String password, byte[] salt) throws Exception {
        if (password == null || password.length() < 12 || salt == null || salt.length != SALT_SIZE)
            throw new IllegalArgumentException("Invalid backup password or salt");
        return derive(password, salt);
    }

    /** Encrypt one periodic backup using an already password-derived 256-bit key. */
    public static String encryptWithDerivedKey(String json, byte[] derived, byte[] salt) {
        if (json == null || derived == null || derived.length != 32 || salt == null || salt.length != SALT_SIZE)
            return "ERR:invalid-input";
        byte[] plain = json.getBytes(StandardCharsets.UTF_8);
        if (plain.length > MAX_JSON) return "ERR:too-large";
        try {
            byte[] iv = new byte[IV_SIZE];
            new SecureRandom().nextBytes(iv);
            Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
            aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(derived, "AES"), new GCMParameterSpec(TAG_BITS, iv));
            aes.updateAAD(AAD);
            byte[] encrypted = aes.doFinal(plain);
            byte[] envelope = new byte[SALT_SIZE + IV_SIZE + encrypted.length];
            System.arraycopy(salt, 0, envelope, 0, SALT_SIZE);
            System.arraycopy(iv, 0, envelope, SALT_SIZE, IV_SIZE);
            System.arraycopy(encrypted, 0, envelope, SALT_SIZE + IV_SIZE, encrypted.length);
            return PREFIX + Base64.encodeToString(envelope, Base64.NO_WRAP);
        } catch (Exception e) {
            return "ERR:encrypt-failed";
        }
    }

    private static byte[] derive(String password, byte[] salt) throws Exception {
        if (Build.VERSION.SDK_INT >= 26) {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, ITERATIONS, 256);
            try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).getEncoded(); }
            finally { spec.clearPassword(); }
        }
        // For Android 7, implement the same PBKDF2-HMAC-SHA256 KDF.
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(password.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] block = new byte[salt.length + 4];
        System.arraycopy(salt, 0, block, 0, salt.length);
        block[block.length - 1] = 1;
        byte[] u = mac.doFinal(block);
        byte[] out = u.clone();
        for (int i = 1; i < ITERATIONS; i++) {
            u = mac.doFinal(u);
            for (int j = 0; j < out.length; j++) out[j] ^= u[j];
        }
        return out;
    }
}
