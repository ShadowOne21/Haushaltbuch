import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

/** Zeit im Hintergrund in Sekunden, nach der sich die App sperrt. */
export const autoLockOptions = [0, 60, 300] as const;
export type AutoLockSeconds = (typeof autoLockOptions)[number];

const DEFAULT_AUTO_LOCK: AutoLockSeconds = 60;
const autoLockSchema = z.coerce.number().pipe(z.literal(autoLockOptions));

export function createSettingsRepository(db: Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>) {
  return {
    async getAutoLock(): Promise<AutoLockSeconds> {
      const row = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM app_settings WHERE key = ?',
        'auto_lock_seconds',
      );
      const parsed = autoLockSchema.safeParse(row?.value);
      return parsed.success ? parsed.data : DEFAULT_AUTO_LOCK;
    },

    async setAutoLock(seconds: AutoLockSeconds): Promise<void> {
      await db.runAsync(
        `INSERT INTO app_settings (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        'auto_lock_seconds',
        String(seconds),
      );
    },
  };
}
