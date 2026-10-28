package com.shadow.haushaltsbuch;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * One native encrypted backup. The successor is calculated afresh in the
 * device's current timezone, even after a failed backup attempt.
 */
public final class AutoBackupWorker extends Worker {
    public AutoBackupWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull @Override public Result doWork() {
        Context context = getApplicationContext();
        String generation = getInputData().getString("scheduleGeneration");
        if (!AutomaticBackup.isCurrentGeneration(context, generation))
            return Result.success();
        try {
            // Failure status is stored separately; do not spam retry jobs
            // when a user revokes folder access.
            AutomaticBackup.perform(context);
        } finally {
            // APPEND_OR_REPLACE chains the next run after this work finishes.
            // A newer schedule or disabled backup invalidates this generation.
            AutomaticBackup.scheduleFollowingRun(context, generation);
        }
        return Result.success();
    }
}
