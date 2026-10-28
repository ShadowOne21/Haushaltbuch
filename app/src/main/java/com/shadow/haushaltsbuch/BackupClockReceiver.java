package com.shadow.haushaltsbuch;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Clock / timezone changes invalidate WorkManager's old relative delay.
 * WorkManager itself already persists scheduled work across a reboot.
 */
public final class BackupClockReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            AutomaticBackup.replanForClockChange(context.getApplicationContext());
        }
    }
}
