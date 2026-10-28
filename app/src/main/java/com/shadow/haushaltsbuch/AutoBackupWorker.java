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
        return AutomaticBackup.perform(getApplicationContext())
                ? Result.success() : Result.retry();
    }
}
