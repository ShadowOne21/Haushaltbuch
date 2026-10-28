package com.shadow.haushaltsbuch;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** Native scheduled worker; no WebView, server, password, or network is required. */
public final class AutoBackupWorker extends Worker {
    public AutoBackupWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull @Override
    public Result doWork() {
        // For periodic work, Result.success() schedules the next normal cycle.
        // The backup service records failures in lastError for the settings UI.
        // Repeated Result.retry() on a permanently revoked folder permission
        // would otherwise cause frequent exponential-backoff attempts.
        AutomaticBackup.perform(getApplicationContext());
        return Result.success();
    }
}
