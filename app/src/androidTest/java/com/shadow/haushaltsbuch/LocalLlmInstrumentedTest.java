package com.shadow.haushaltsbuch;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;
import android.net.Uri;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Native Kotlin/Java integration test for the OPTIONAL offline LLM.
 * No weights, internet, PIN or financial data are needed.
 */
@RunWith(AndroidJUnit4.class)
public final class LocalLlmInstrumentedTest {
    private OfflineLlmManager llm;
    private File testRoot;

    @Before public void setUp() {
        Context base = InstrumentationRegistry.getInstrumentation().getTargetContext();
        testRoot = new File(base.getCacheDir(), "isolated-llm-tests");
        assertTrue(testRoot.isDirectory() || testRoot.mkdirs());
        Context isolated = new ContextWrapper(base) {
            @Override public File getFilesDir() {
                return testRoot;
            }
            @Override public android.content.SharedPreferences getSharedPreferences(
                    String name, int mode) {
                return base.getSharedPreferences("llm-test-only." + name, mode);
            }
        };
        llm = new OfflineLlmManager(isolated);
    }

    @After public void tearDown() {
        if (llm != null) llm.shutdown();
    }

    @Test public void missingModelIsReportedWithoutGuessing() throws Exception {
        JSONObject status = new JSONObject(llm.status());
        assertFalse("Fresh Android emulator must not pretend model weights exist",
                status.getBoolean("installed"));
        assertEquals("LiteRT-LM 0.18.0", status.getString("runtime"));
        assertEquals("CPU", status.getString("backend"));

        CountDownLatch latch = new CountDownLatch(1);
        AtomicBoolean accepted = new AtomicBoolean(true);
        AtomicReference<String> answer = new AtomicReference<>("");
        llm.generate("Wie viel habe ich gespart?", "Keine verifizierten Finanzzahlen",
                (success, message) -> {
                    accepted.set(success);
                    answer.set(message);
                    latch.countDown();
                });
        assertTrue("The offline callback should return promptly without weights",
                latch.await(15, TimeUnit.SECONDS));
        assertFalse("Missing model must not create an apparent AI answer", accepted.get());
        assertTrue("The user needs a clear local-model status",
                answer.get().contains("kein lokales KI-Modell"));
    }

    @Test public void externalUrlsAreRejectedBeforeAnyModelIO() throws Exception {
        assertFalse(OfflineLlmManager.Companion.isLocalUri(
                Uri.parse("https://example.com/download.litertlm")));
        assertFalse(OfflineLlmManager.Companion.isLocalUri(
                Uri.parse("content://com.example.remote.provider/model.litertlm")));
        assertTrue(OfflineLlmManager.Companion.isLocalUri(
                Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload%2Fmodel.litertlm")));

        CountDownLatch latch = new CountDownLatch(1);
        AtomicBoolean accepted = new AtomicBoolean(true);
        llm.importModel(Uri.parse("https://example.com/fake.litertlm"),
                (success, message) -> {
                    accepted.set(success);
                    latch.countDown();
                });
        assertTrue("Invalid local model must fail deterministically",
                latch.await(15, TimeUnit.SECONDS));
        assertFalse(accepted.get());
        assertFalse(new JSONObject(llm.status()).getBoolean("installed"));
    }
}
