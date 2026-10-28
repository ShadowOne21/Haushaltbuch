package com.shadow.haushaltsbuch;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

/**
 * Deletes only document URIs explicitly recorded by this app's active backup
 * configuration. Never scans a user folder, guesses filenames or deletes a
 * newly written file. The caller must verify the new backup first.
 */
final class BackupRetention {
    interface Deleter { boolean delete(String documentUri) throws Exception; }

    static final class Result {
        final List<String> tracked;
        final boolean cleanupFailed;
        final int removed;
        Result(List<String> tracked, boolean cleanupFailed, int removed) {
            this.tracked = tracked;
            this.cleanupFailed = cleanupFailed;
            this.removed = removed;
        }
    }

    private BackupRetention() {}

    static boolean validKeep(int count) {
        return count == 7 || count == 14 || count == 30;
    }

    static Result rotate(List<String> previous, String verifiedNewDocument,
                         int keep, Deleter deleter) {
        if (!validKeep(keep) || verifiedNewDocument == null
                || verifiedNewDocument.isEmpty() || deleter == null)
            throw new IllegalArgumentException("Invalid retention request");
        LinkedHashSet<String> recorded = new LinkedHashSet<>(previous);
        recorded.remove(verifiedNewDocument);
        recorded.add(verifiedNewDocument);
        ArrayList<String> tracked = new ArrayList<>(recorded);
        int removed = 0;
        boolean failed = false;
        while (tracked.size() > keep) {
            String oldest = tracked.get(0);
            if (oldest.equals(verifiedNewDocument)) break;
            try {
                if (!deleter.delete(oldest)) { failed = true; break; }
                tracked.remove(0);
                removed++;
            } catch (Exception e) {
                failed = true;
                break;
            }
        }
        return new Result(tracked, failed, removed);
    }
}
