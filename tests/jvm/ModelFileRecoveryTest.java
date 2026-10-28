import com.shadow.haushaltsbuch.ModelFileRecovery;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;

/** Plain JDK tests of interrupted model replacement and cleanup. */
public final class ModelFileRecoveryTest {
    private static int checks;
    private static void check(boolean ok, String message) {
        checks++;
        if (!ok) throw new AssertionError(message);
    }
    private static File put(File dir, String name, String body) throws Exception {
        File f = new File(dir, name);
        Files.write(f.toPath(), body.getBytes(StandardCharsets.UTF_8));
        return f;
    }
    private static String read(File file) throws Exception {
        return Files.readString(file.toPath(), StandardCharsets.UTF_8);
    }
    private static void cleanup(Path root) throws Exception {
        try (java.util.stream.Stream<Path> items = Files.walk(root)) {
            items.sorted(java.util.Comparator.reverseOrder()).forEach(f -> {
                try { Files.deleteIfExists(f); }
                catch (Exception e) { throw new RuntimeException(e); }
            });
        }
    }
    public static void main(String[] args) throws Exception {
        Path root = Files.createTempDirectory("haushaltsbuch-model-recovery-");
        try {
            File dir = root.toFile(),active=new File(dir,"active.litertlm");
            File previous=new File(dir,"previous.litertlm");
            check(!ModelFileRecovery.recover(dir,4).restoredPrevious,"unexpected restore");
            check(ModelFileRecovery.removeAll(dir),"empty directory cleanup");

            put(dir,"previous.litertlm","older-model");
            put(dir,"import-101.part","incomplete");
            ModelFileRecovery.Result restored=ModelFileRecovery.recover(dir,4);
            check(restored.restoredPrevious,"previous model not restored after crash");
            check(!restored.switchedModelMayHaveStaleMetadata,"metadata should be old");
            check("older-model".equals(read(active)),"restored bytes differ");
            check(!previous.exists(),"rollback copy was not moved into place");
            check(!new File(dir,"import-101.part").exists(),"temporary import leaked");

            put(dir,"previous.litertlm","older-model");
            put(dir,"active.litertlm","new-model");
            ModelFileRecovery.Result switched=ModelFileRecovery.recover(dir,4);
            check(!switched.restoredPrevious,"new valid model was unnecessarily rolled back");
            check(switched.switchedModelMayHaveStaleMetadata,"stale model metadata not detected");
            check("new-model".equals(read(active)),"active new model was lost");
            check(!previous.exists(),"obsolete rollback copy retained");

            put(dir,"previous.litertlm","older-model");
            put(dir,"active.litertlm","x");
            ModelFileRecovery.Result incomplete=ModelFileRecovery.recover(dir,4);
            check(incomplete.restoredPrevious,"partial model was not rolled back");
            check("older-model".equals(read(active)),"recovery failed to preserve old model");

            put(dir,"import-202.part","temporary");
            put(dir,"preserve.txt","important");
            check(ModelFileRecovery.removeAll(dir),"model cleanup failed");
            check(!active.exists(),"active model not removed");
            check(!new File(dir,"import-202.part").exists(),"unfinished import not removed");
            check("important".equals(read(new File(dir,"preserve.txt"))),
                "cleanup touched an unrelated file");
            System.out.println("Model recovery: "+checks+" checks passed.");
        } finally {
            cleanup(root);
        }
    }
}
