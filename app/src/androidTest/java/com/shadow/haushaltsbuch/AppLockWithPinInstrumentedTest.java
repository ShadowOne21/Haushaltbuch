package com.shadow.haushaltsbuch;

import static org.junit.Assert.*;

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
 * This test MUST run only on a disposable CI emulator after the workflow
 * installs a synthetic PIN with "adb shell locksettings set-pin".
 *
 * No PIN is included in the application package or any public log statement.
 * Tests the secure-start gate without trying to bypass Android authentication.
 */
@RunWith(AndroidJUnit4.class)
public final class AppLockWithPinInstrumentedTest {
    private static boolean containsWebView(View item) {
        if (item instanceof WebView) return true;
        if (!(item instanceof ViewGroup)) return false;
        ViewGroup group = (ViewGroup) item;
        for (int i = 0; i < group.getChildCount(); i++) {
            if (containsWebView(group.getChildAt(i))) return true;
        }
        return false;
    }

    @Test public void secureDeviceDoesNotExposeFinanceUiBeforeAuthentication() {
        Context ctx = InstrumentationRegistry.getInstrumentation().getTargetContext();
        KeyguardManager manager =
                (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        assertNotNull(manager);
        assertTrue("CI setup must enroll the disposable emulator PIN before this test",
                manager.isDeviceSecure());

        try (ActivityScenario<MainActivity> scenario =
                     ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                assertTrue("Prevent finance screenshots while locked",
                    (activity.getWindow().getAttributes().flags
                     & WindowManager.LayoutParams.FLAG_SECURE) != 0);

                ViewGroup windowRoot = activity.findViewById(android.R.id.content);
                assertNotNull(windowRoot);
                assertEquals(1, windowRoot.getChildCount());
                assertTrue(windowRoot.getChildAt(0) instanceof FrameLayout);
                FrameLayout root = (FrameLayout) windowRoot.getChildAt(0);
                assertFalse("Never construct an unlocked finance WebView until real authentication",
                    containsWebView(root));
                assertEquals("Only the native lock screen may be present",
                    1, root.getChildCount());
            });
        }
    }
}
