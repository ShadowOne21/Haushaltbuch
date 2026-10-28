package com.shadow.haushaltsbuch;

import static org.junit.Assert.*;
import static org.junit.Assume.*;

import android.app.KeyguardManager;
import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Verify the real Android Activity starts in the native locked state.
 * In a clean CI emulator WITHOUT a screen PIN, no finance WebView may exist.
 */
@RunWith(AndroidJUnit4.class)
public final class AppLockInstrumentedTest {
    private static boolean containsWebView(View candidate) {
        if (candidate instanceof WebView) return true;
        if (!(candidate instanceof ViewGroup)) return false;
        ViewGroup parent = (ViewGroup) candidate;
        for (int i=0; i<parent.getChildCount(); i++)
            if (containsWebView(parent.getChildAt(i))) return true;
        return false;
    }

    @Test public void appWithoutDevicePinStaysLockedAndHidesFinanceUi() {
        Context ctx = InstrumentationRegistry.getInstrumentation().getTargetContext();
        KeyguardManager manager = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        assertNotNull(manager);
        // Do not access or reset a real phone's screen lock or user data.
        assumeFalse("Requires a fresh emulator without an enrolled device PIN",
                manager.isDeviceSecure());

        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                assertTrue("Screenshots and screen recording must be blocked",
                        (activity.getWindow().getAttributes().flags &
                         WindowManager.LayoutParams.FLAG_SECURE) != 0);
                ViewGroup content = activity.findViewById(android.R.id.content);
                assertNotNull(content);
                assertEquals(1, content.getChildCount());
                assertTrue(content.getChildAt(0) instanceof FrameLayout);
                FrameLayout appRoot = (FrameLayout) content.getChildAt(0);
                assertEquals("Only the native lock is visible", 1, appRoot.getChildCount());
                assertFalse("Financial WebView must not exist before authentication",
                        containsWebView(appRoot));
            });
        }
    }
}
