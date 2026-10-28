package com.shadow.haushaltsbuch;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** Host-JVM behavior tests: no Android SDK or user data required. */
public class BackupRetentionTest {
    private static int checks = 0;
    private static void check(boolean condition, String reason) {
        checks++;
        if (!condition) throw new AssertionError(reason);
    }

    private static List<String> ids(int size) {
        List<String> result = new ArrayList<>();
        for (int i = 0; i < size; i++) result.add("uri:" + i);
        return result;
    }

    public static void main(String[] args) {
        check(BackupRetention.validKeep(7), "7 allowed");
        check(BackupRetention.validKeep(14), "14 allowed");
        check(BackupRetention.validKeep(30), "30 allowed");
        check(!BackupRetention.validKeep(0) && !BackupRetention.validKeep(31),
                "invalid limits rejected");

        List<String> deleted = new ArrayList<>();
        List<String> old = ids(7);
        BackupRetention.Result r = BackupRetention.rotate(old, "uri:new", 7,
                uri -> { deleted.add(uri); return true; });
        check(deleted.equals(Collections.singletonList("uri:0")), "oldest removed only");
        check(r.tracked.size() == 7 && r.tracked.contains("uri:new"), "new backup retained");
        check(!r.cleanupFailed && r.removed == 1, "success tracked");
        check(old.size() == 7, "caller history not mutated");

        deleted.clear();
        r = BackupRetention.rotate(ids(10), "uri:new", 14,
                uri -> { deleted.add(uri); return true; });
        check(deleted.isEmpty() && r.tracked.size() == 11, "no early pruning");

        deleted.clear();
        r = BackupRetention.rotate(ids(30), "uri:new", 30,
                uri -> { deleted.add(uri); return true; });
        check(deleted.equals(Collections.singletonList("uri:0")), "30 limit respected");

        deleted.clear();
        r = BackupRetention.rotate(ids(8), "uri:new", 7,
                uri -> { deleted.add(uri); return false; });
        check(r.cleanupFailed && r.removed == 0, "failed delete reported");
        check(r.tracked.size() == 9, "failed deletion does not lose document from index");
        check(deleted.equals(Collections.singletonList("uri:0")), "stop at first failure");
        check(r.tracked.contains("uri:new"), "latest protected on failure");

        r = BackupRetention.rotate(ids(7), "uri:new", 7, uri -> {
            throw new SecurityException("revoked permission");
        });
        check(r.cleanupFailed && r.tracked.size() == 8,
                "permission error must never discard tracked URIs");

        deleted.clear();
        r = BackupRetention.rotate(Arrays.asList("uri:0", "uri:new", "uri:1"),
                "uri:new", 7, uri -> { deleted.add(uri); return true; });
        check(r.tracked.equals(Arrays.asList("uri:0", "uri:1", "uri:new")),
                "repeated URI is deduplicated and newest");
        check(deleted.isEmpty(), "newest never deleted during deduplication");

        r = BackupRetention.rotate(Collections.emptyList(), "uri:new", 7,
                uri -> { throw new AssertionError("unexpected delete"); });
        check(r.tracked.equals(Collections.singletonList("uri:new")), "first backup tracked");

        boolean rejected = false;
        try { BackupRetention.rotate(ids(1), "uri:new", 6, uri -> true); }
        catch (IllegalArgumentException expected) { rejected = true; }
        check(rejected, "invalid keep cannot trigger cleanup");

        System.out.println("BackupRetention: " + checks + " checks passed");
    }
}
