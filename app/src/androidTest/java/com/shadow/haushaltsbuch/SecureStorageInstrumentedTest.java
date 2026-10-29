package com.shadow.haushaltsbuch;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;

/**
 * Runs INSIDE Android and tests the real platform Keystore implementation.
 * Uses an isolated file directory so it never overwrites user finance data.
 *
 * A clean emulator is required: the Keystore alias is the app-wide test alias,
 * and the Android CI job runs this only in a new virtual device.
 */
@RunWith(AndroidJUnit4.class)
public final class SecureStorageInstrumentedTest {
    private File sandbox;
    private Context wrapped;

    @Before public void setUp() {
        Context base = InstrumentationRegistry.getInstrumentation().getTargetContext();
        sandbox = new File(base.getCacheDir(), "secure-storage-instrumentation");
        assertTrue(sandbox.isDirectory() || sandbox.mkdirs());
        wrapped = new ContextWrapper(base) {
            @Override public File getNoBackupFilesDir() {
                return sandbox;
            }
        };
        for (String suffix : new String[]{"", ".bak", ".new"}) {
            File file = new File(sandbox, "haushaltsbuch.secure" + suffix);
            assertTrue(!file.exists() || file.delete());
        }
    }

    @After public void tearDown() {
        if (sandbox == null) return;
        for (String suffix : new String[]{"", ".bak", ".new"}) {
            File file = new File(sandbox, "haushaltsbuch.secure" + suffix);
            if (file.exists()) assertTrue(file.delete());
        }
        assertTrue(sandbox.delete() || !sandbox.exists());
    }

    @Test public void encryptedStorageUsesAndroidKeystoreAndDetectsTampering() throws Exception {
        SecureStore store = new SecureStore(wrapped);
        assertEquals("EMPTY", store.read());
        String privateFinance = "{\"schema\":2,\"secret\":\"ONLY_FOR_EMULATOR_7c2d\","
                + "\"description\":\"Miete شقة\",\"amount\":149.85}";
        assertTrue("Native write must succeed on Android Keystore", store.write(privateFinance));
        assertEquals("OK:" + privateFinance, store.read());

        // Reopening storage must keep the original key and encrypted data.
        assertEquals("OK:" + privateFinance, new SecureStore(wrapped).read());

        // Invalid/oversized writes must not replace the previous good file.
        assertFalse("Null records must never replace stored finance data", store.write(null));
        char[] oversized = new char[8 * 1024 * 1024 + 1];
        java.util.Arrays.fill(oversized, 'X');
        assertFalse("Oversized records must be rejected safely",
                store.write(new String(oversized)));
        assertEquals("OK:" + privateFinance, new SecureStore(wrapped).read());

        File disk = new File(sandbox, "haushaltsbuch.secure");
        byte[] first = Files.readAllBytes(disk.toPath());
        assertEquals('H', first[0]);
        assertEquals('B', first[1]);
        assertEquals('S', first[2]);
        assertEquals('1', first[3]);
        assertFalse("Finance data leaked to disk in plaintext",
                new String(first, StandardCharsets.ISO_8859_1).contains("ONLY_FOR_EMULATOR_7c2d"));

        // Android Keystore generates an independent IV each time.
        assertTrue(store.write(privateFinance));
        byte[] second = Files.readAllBytes(disk.toPath());
        assertFalse("AES-GCM nonce/ciphertext must be randomized", Arrays.equals(first, second));

        // Corrupt the authenticated tag. Never return an empty account or plaintext.
        second[second.length - 1] ^= 1;
        Files.write(disk.toPath(), second);
        assertTrue("Corrupt storage must fail closed", store.read().startsWith("ERR:"));
    }

    @Test public void portableBackupsRestoreWithPasswordAndRejectTampering() {
        String json = "{\"app\":\"Haushaltsbuch\",\"schema\":2,\"entry\":\"مصاريف\"}";
        String password = "EinLanges-Passwort-الأمان-2026";
        String protectedBackup = PortableBackup.encrypt(json, password);
        assertTrue("Expected portable password-protected backup",
                protectedBackup.startsWith("HBK1:"));
        assertEquals("OK:" + json, PortableBackup.decrypt(protectedBackup, password));
        assertEquals("ERR:wrong-password-or-corrupt",
                PortableBackup.decrypt(protectedBackup, password + "-wrong"));
        byte[] tampered = android.util.Base64.decode(protectedBackup.substring(5),
                android.util.Base64.DEFAULT);
        tampered[tampered.length - 1] ^= 1;
        assertEquals("ERR:wrong-password-or-corrupt",
                PortableBackup.decrypt("HBK1:" + android.util.Base64.encodeToString(tampered,
                    android.util.Base64.NO_WRAP), password));
    }
}
