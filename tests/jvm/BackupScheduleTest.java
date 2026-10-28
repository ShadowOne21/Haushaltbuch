package com.shadow.haushaltsbuch;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Calendar;
import java.util.TimeZone;

/** Tests actual app calendar calculation (JVM only; no Android SDK required). */
public final class BackupScheduleTest {
    private static int checks;
    private static long instant(String iso) { return Instant.parse(iso).toEpochMilli(); }

    private static void expect(String label, long now, String frequency, int weekday,
                               int hour, int minute, String zone, String expected) {
        long actual = BackupSchedule.nextRun(now, frequency, weekday, hour, minute,
                TimeZone.getTimeZone(zone));
        long want = instant(expected);
        checks++;
        if (actual != want)
            throw new AssertionError(label + ": expected " + expected + ", got " +
                    ZonedDateTime.ofInstant(Instant.ofEpochMilli(actual), ZoneId.of(zone)));
    }

    private static void check(boolean success, String reason) {
        checks++;
        if (!success) throw new AssertionError(reason);
    }

    public static void main(String[] args) {
        String berlin = "Europe/Berlin";
        expect("same day", instant("2027-03-25T18:30:00Z"),
                "daily", Calendar.SUNDAY, 21, 30, berlin, "2027-03-25T20:30:00Z");
        expect("past daily", instant("2027-03-25T21:00:00Z"),
                "daily", Calendar.SUNDAY, 21, 30, berlin, "2027-03-26T20:30:00Z");
        expect("spring forward keeps 21:30", instant("2027-03-27T22:00:00Z"),
                "daily", Calendar.SUNDAY, 21, 30, berlin, "2027-03-28T19:30:00Z");
        expect("spring after next cycle", instant("2027-03-28T20:00:00Z"),
                "daily", Calendar.SUNDAY, 21, 30, berlin, "2027-03-29T19:30:00Z");
        expect("spring missing 02:30 becomes 03:30", instant("2027-03-27T23:00:00Z"),
                "daily", Calendar.SUNDAY, 2, 30, berlin, "2027-03-28T01:30:00Z");
        expect("missing hour restores next day", instant("2027-03-28T02:40:00Z"),
                "daily", Calendar.SUNDAY, 2, 30, berlin, "2027-03-29T00:30:00Z");
        expect("autumn keeps 21:30", instant("2027-10-30T21:00:00Z"),
                "daily", Calendar.SUNDAY, 21, 30, berlin, "2027-10-31T20:30:00Z");
        expect("weekly spring leap", instant("2027-03-21T21:00:00Z"),
                "weekly", Calendar.SUNDAY, 21, 30, berlin, "2027-03-28T19:30:00Z");
        expect("weekly autumn leap", instant("2027-10-24T20:00:00Z"),
                "weekly", Calendar.SUNDAY, 21, 30, berlin, "2027-10-31T20:30:00Z");
        expect("weekly Monday", instant("2027-06-13T19:00:00Z"),
                "weekly", Calendar.MONDAY, 21, 30, berlin, "2027-06-14T19:30:00Z");
        expect("weekly day just passed", instant("2027-06-14T20:00:00Z"),
                "weekly", Calendar.MONDAY, 21, 30, berlin, "2027-06-21T19:30:00Z");
        expect("exact time goes to tomorrow", instant("2027-06-14T19:30:00Z"),
                "daily", Calendar.MONDAY, 21, 30, berlin, "2027-06-15T19:30:00Z");
        expect("New York timezone", instant("2027-08-10T17:00:00Z"),
                "daily", Calendar.MONDAY, 21, 30, "America/New_York",
                "2027-08-11T01:30:00Z");
        expect("Tokyo timezone", instant("2027-08-10T00:00:00Z"),
                "daily", Calendar.MONDAY, 21, 30, "Asia/Tokyo",
                "2027-08-10T12:30:00Z");

        boolean rejected = false;
        try {
            BackupSchedule.nextRun(0, "daily", 1, 24, 30, TimeZone.getDefault());
        } catch (IllegalArgumentException e) { rejected = true; }
        check(rejected, "invalid hours rejected");
        rejected = false;
        try {
            BackupSchedule.nextRun(0, "monthly", 1, 21, 30, TimeZone.getDefault());
        } catch (IllegalArgumentException e) { rejected = true; }
        check(rejected, "unsupported frequency rejected");
        System.out.println("BackupSchedule: " + checks + " checks passed");
    }
}
