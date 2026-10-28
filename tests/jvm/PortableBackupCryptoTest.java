import android.os.Build;
import com.shadow.haushaltsbuch.PortableBackup;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

/**
 * JDK-only integration regression for the ACTUAL app PortableBackup.java.
 * Stub classes reproduce only Android's Build.VERSION and Base64 APIs.
 */
public final class PortableBackupCryptoTest {
    private static int tests;
    private static void check(boolean condition, String message) {
        tests++;
        if (!condition) throw new AssertionError(message);
    }
    private static void roundTrip(String password, String original, int writeApi, int readApi) {
        Build.VERSION.SDK_INT = writeApi;
        String backup = PortableBackup.encrypt(original, password);
        check(backup.startsWith("HBK1:"), "encrypted envelope missing: "+backup);
        check(!backup.contains(original), "plaintext leaked into backup");
        Build.VERSION.SDK_INT = readApi;
        check(("OK:"+original).equals(PortableBackup.decrypt(backup, password)),
            "Android "+writeApi+" to "+readApi+" restore differs");
        check("ERR:wrong-password-or-corrupt".equals(PortableBackup.decrypt(
            backup, password+"-wrong")), "Wrong password accepted");

        byte[] bytes = Base64.getDecoder().decode(backup.substring(5));
        bytes[bytes.length-1] ^= 1; // GCM auth tag corruption must be detected.
        String changed = "HBK1:" + Base64.getEncoder().encodeToString(bytes);
        check("ERR:wrong-password-or-corrupt".equals(PortableBackup.decrypt(
            changed, password)), "Tampered ciphertext accepted");
    }
    public static void main(String[] ignored) throws Exception {
        String password = "Märchen-سوريا-€-非常安全"; // Unicode cross-API compatibility
        String json = "{\"schema\":2,\"description\":\"Miete, شقة, € und Möbel\","
            + "\"transactions\":[{\"amount\":12.34,\"date\":\"2026-10-28\"}]}";
        roundTrip(password,json,35,24);
        roundTrip(password,json,24,35);
        roundTrip("VeryLongEnglishPassphrase123",json,35,35);
        check("ERR:password-too-short".equals(PortableBackup.encrypt(json,"short")),
            "Weak manual backup password was accepted");
        check("ERR:invalid-format".equals(PortableBackup.decrypt("not a backup",password)),
            "Unknown format was accepted");

        byte[] salt = new byte[16];
        for(int i=0;i<salt.length;i++) salt[i]=(byte)(i*11+5);
        Build.VERSION.SDK_INT = 35;
        byte[] modern = PortableBackup.deriveForSchedule(password,salt);
        Build.VERSION.SDK_INT = 24;
        byte[] legacy = PortableBackup.deriveForSchedule(password,salt);
        check(modern.length==32 && Arrays.equals(modern,legacy),
            "PBKDF2 key differs between Android 7 and newer Android");
        String scheduled = PortableBackup.encryptWithDerivedKey(json,legacy,salt);
        check(scheduled.startsWith("HBK1:"), "Scheduled encryption failed");
        Build.VERSION.SDK_INT = 35;
        check(("OK:"+json).equals(PortableBackup.decrypt(scheduled,password)),
            "Scheduled backup incompatible with manual restore on Android 8+");
        String second = PortableBackup.encryptWithDerivedKey(json,legacy,salt);
        check(!second.equals(scheduled), "Scheduled encryption reused the GCM IV");
        Build.VERSION.SDK_INT = 24;
        check(("OK:"+json).equals(PortableBackup.decrypt(second,password)),
            "Scheduled backup incompatible with manual restore on Android 7");
        Arrays.fill(modern,(byte)0);
        Arrays.fill(legacy,(byte)0);
        System.out.println("Passed "+tests+" native backup cryptography assertions (Android 7 / modern API simulation).");
    }
}
