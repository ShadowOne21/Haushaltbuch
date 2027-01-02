import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { activityKindKeys, type NewActivity } from '@/domain/activity';
import type { IsoDate } from '@/domain/date';

const activitySchema = z.object({
  id: z.number(),
  kind: z.enum(activityKindKeys),
  text: z.string(),
  createdOn: z.string(),
  seen: z.number().transform(Boolean),
});
export type Activity = z.infer<typeof activitySchema>;

const SHOWN = 100;

export function createActivityRepository(db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>) {
  return {
    async list(): Promise<Activity[]> {
      const rows = await db.getAllAsync(
        `SELECT id, kind, text, created_on AS createdOn, seen FROM notification_events ORDER BY id DESC LIMIT ${SHOWN}`,
      );
      return rows.map((row) => activitySchema.parse(row));
    },

    /** Gibt zurück, wie viele davon wirklich neu sind. */
    async add(items: NewActivity[], createdOn: IsoDate): Promise<number> {
      let added = 0;
      for (const { key, kind, text } of items) {
        const { changes } = await db.runAsync(
          'INSERT OR IGNORE INTO notification_events (event_key, kind, text, created_on) VALUES (?, ?, ?, ?)',
          key,
          kind,
          text,
          createdOn,
        );
        added += changes;
      }
      return added;
    },

    async countUnseen(): Promise<number> {
      const row = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM notification_events WHERE seen = 0',
      );
      return row?.count ?? 0;
    },

    async markSeen(): Promise<void> {
      await db.runAsync('UPDATE notification_events SET seen = 1 WHERE seen = 0');
    },
  };
}
