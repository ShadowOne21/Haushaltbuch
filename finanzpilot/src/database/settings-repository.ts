import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

/** Zeit im Hintergrund in Sekunden, nach der sich die App sperrt. */
export const autoLockOptions = [0, 60, 300] as const;
export type AutoLockSeconds = (typeof autoLockOptions)[number];

const DEFAULT_AUTO_LOCK: AutoLockSeconds = 60;
const autoLockSchema = z.coerce.number().pipe(z.literal(autoLockOptions));

/** Mitteilungen des Betriebssystems. Die Liste der Neuigkeiten in der App gibt es immer. */
const notificationSchema = z.object({ enabled: z.boolean(), reminders: z.boolean() });
export type NotificationPreferences = z.infer<typeof notificationSchema>;
const DEFAULT_NOTIFICATIONS: NotificationPreferences = { enabled: false, reminders: true };

export function createSettingsRepository(db: Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>) {
  async function read(key: string): Promise<string | undefined> {
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
    return row?.value;
  }

  async function write(key: string, value: string): Promise<void> {
    await db.runAsync(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      key,
      value,
    );
  }

  return {
    async getAutoLock(): Promise<AutoLockSeconds> {
      const parsed = autoLockSchema.safeParse(await read('auto_lock_seconds'));
      return parsed.success ? parsed.data : DEFAULT_AUTO_LOCK;
    },

    setAutoLock: (seconds: AutoLockSeconds) => write('auto_lock_seconds', String(seconds)),

    async getNotifications(): Promise<NotificationPreferences> {
      const stored = await read('notifications');
      return stored === undefined ? DEFAULT_NOTIFICATIONS : notificationSchema.parse(JSON.parse(stored));
    },

    setNotifications: (preferences: NotificationPreferences) =>
      write('notifications', JSON.stringify(preferences)),
  };
}
