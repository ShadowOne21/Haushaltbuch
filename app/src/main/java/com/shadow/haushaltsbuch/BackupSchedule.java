package com.shadow.haushaltsbuch;

import java.util.Calendar;
import java.util.TimeZone;

/** Calendar-based local-wall-time calculation, independent of Android and WorkManager. */
final class BackupSchedule {
    private BackupSchedule() {}

    /**
     * Returns the next calendar date at the chosen local time, strictly after now.
     * Uses Calendar.add(DAY_OF_MONTH), not fixed 24h/7d durations: daylight-saving
     * days have 23 or 25 hours. A nonexistent local time at the spring clock
     * change is shifted forward by Java's non-lenient-offset normalization.
     */
    static long nextRun(long nowMillis, String frequency, int weekday, int hour,
                        int minute, TimeZone zone) {
        if ((!"daily".equals(frequency) && !"weekly".equals(frequency))
                || weekday < Calendar.SUNDAY || weekday > Calendar.SATURDAY
                || hour < 0 || hour > 23 || minute < 0 || minute > 59
                || zone == null)
            throw new IllegalArgumentException("Invalid backup schedule");
        Calendar now = Calendar.getInstance(zone);
        now.setTimeInMillis(nowMillis);
        Calendar next = Calendar.getInstance(zone);
        next.clear();
        next.set(now.get(Calendar.YEAR), now.get(Calendar.MONTH),
                now.get(Calendar.DAY_OF_MONTH), hour, minute, 0);
        if ("weekly".equals(frequency)) {
            int delta = (weekday - now.get(Calendar.DAY_OF_WEEK) + 7) % 7;
            next.add(Calendar.DAY_OF_MONTH, delta);
        }
        if (next.getTimeInMillis() <= nowMillis)
            next.add(Calendar.DAY_OF_MONTH, "weekly".equals(frequency) ? 7 : 1);
        return next.getTimeInMillis();
    }
}
