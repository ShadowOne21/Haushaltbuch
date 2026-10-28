package com.shadow.haushaltsbuch;

import java.io.File;
import java.io.IOException;

/**
 * Crash-safe recovery of an interrupted local language model replacement.
 * Uses only java.io.File and can be tested with a plain JDK.
 *
 * The two model files always live in the same private directory, so rename
 * does not cross filesystem boundaries.
 */
public final class ModelFileRecovery {
    private ModelFileRecovery() {}

    public static final class Result {
        public final boolean restoredPrevious;
        public final boolean switchedModelMayHaveStaleMetadata;
        Result(boolean restored, boolean ambiguous) {
            restoredPrevious = restored;
            switchedModelMayHaveStaleMetadata = ambiguous;
        }
    }

    public static Result recover(File directory, long minBytes) throws IOException {
        if (!directory.isDirectory()) return new Result(false, false);
        File active = new File(directory, "active.litertlm");
        File previous = new File(directory, "previous.litertlm");
        boolean restored = false;
        boolean ambiguous = false;

        if (previous.isFile() && !active.isFile()) {
            // App/process stopped after moving the old model aside, before
            // finishing the replacement. Restore the previous working file.
            if (!previous.renameTo(active)) throw new IOException("Cannot restore previous model");
            restored = true;
        } else if (previous.isFile() && active.isFile()) {
            if (active.length() < minBytes && previous.length() >= minBytes) {
                // The new file is incomplete or invalid: preserve old working model.
                if (!active.delete() || !previous.renameTo(active))
                    throw new IOException("Cannot restore intact previous model");
                restored = true;
            } else {
                // New active model exists but the app could have died before
                // persisting its SHA-256. Keep new model; invalidate stale metadata.
                ambiguous = true;
                // Failure to remove the old copy is not destructive.
                previous.delete();
            }
        }

        // Temporary model imports must never accumulate after a process crash.
        File[] files = directory.listFiles();
        if (files != null) for (File file : files) {
            if (file.isFile() && file.getName().startsWith("import-")
                    && file.getName().endsWith(".part")) file.delete();
        }
        return new Result(restored, ambiguous);
    }

    public static boolean removeAll(File directory) {
        if (!directory.exists()) return true;
        boolean ok = true;
        File[] files = directory.listFiles();
        if (files == null) return false;
        for (File file : files) {
            String name = file.getName();
            if (file.isFile() && ("active.litertlm".equals(name)
                    || "previous.litertlm".equals(name)
                    || (name.startsWith("import-") && name.endsWith(".part")))) {
                if (!file.delete()) ok = false;
            }
        }
        return ok;
    }
}
