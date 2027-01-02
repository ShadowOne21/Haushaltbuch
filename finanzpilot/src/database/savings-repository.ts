import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { IsoDate } from '@/domain/date';
import { intervalKeys } from '@/domain/recurring';
import {
  savingsKindKeys,
  type NewSavingsRule,
  type NewTransferIntent,
  type SavingsRule,
  type TransferIntent,
} from '@/domain/savings';

const ruleSchema = z.object({
  id: z.number(),
  kind: z.enum(savingsKindKeys),
  sourceAccountId: z.number(),
  targetAccountId: z.number(),
  cents: z.number().int().nullable(),
  percent: z.number().int().nullable(),
  interval: z.enum(intervalKeys),
  startDate: z.string(),
  reserveCents: z.number().int(),
  active: z.number().transform(Boolean),
});
const intentSchema = z.object({
  id: z.number(),
  ruleId: z.number().nullable(),
  occasion: z.string(),
  sourceAccountId: z.number(),
  targetAccountId: z.number(),
  cents: z.number().int(),
  reserveCents: z.number().int(),
  createdOn: z.string(),
  status: z.enum(['draft', 'confirmed', 'done', 'cancelled']),
  transactionId: z.number().nullable(),
});

export class TransferClosedError extends Error {}

export function createSavingsRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync' | 'withTransactionAsync'>,
) {
  const valuesOf = (rule: NewSavingsRule) => [
    rule.kind,
    rule.sourceAccountId,
    rule.targetAccountId,
    rule.cents,
    rule.percent,
    rule.interval,
    rule.startDate,
    rule.reserveCents,
    rule.active ? 1 : 0,
  ];

  return {
    async listRules(): Promise<SavingsRule[]> {
      const rows = await db.getAllAsync(
        `SELECT id, kind, source_account_id AS sourceAccountId, target_account_id AS targetAccountId,
           amount_cents AS cents, percent, interval, start_date AS startDate, reserve_cents AS reserveCents, active
         FROM savings_rules ORDER BY id`,
      );
      return rows.map((row) => ruleSchema.parse(row));
    },

    async addRule(rule: NewSavingsRule): Promise<void> {
      await db.runAsync(
        `INSERT INTO savings_rules (kind, source_account_id, target_account_id, amount_cents, percent, interval,
           start_date, reserve_cents, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...valuesOf(rule),
      );
    },

    async updateRule(rule: SavingsRule): Promise<void> {
      await db.runAsync(
        `UPDATE savings_rules SET kind = ?, source_account_id = ?, target_account_id = ?, amount_cents = ?,
           percent = ?, interval = ?, start_date = ?, reserve_cents = ?, active = ? WHERE id = ?`,
        ...valuesOf(rule),
        rule.id,
      );
    },

    /** Offene Entwürfe der Regel verfallen mit ihr. */
    async removeRule(id: number): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync(`DELETE FROM transfer_intents WHERE rule_id = ? AND status = 'draft'`, id);
        await db.runAsync('DELETE FROM savings_rules WHERE id = ?', id);
      });
    },

    async listIntents(): Promise<TransferIntent[]> {
      const rows = await db.getAllAsync(
        `SELECT id, rule_id AS ruleId, occasion, source_account_id AS sourceAccountId,
           target_account_id AS targetAccountId, amount_cents AS cents, reserve_cents AS reserveCents,
           created_on AS createdOn, status, transaction_id AS transactionId
         FROM transfer_intents ORDER BY id DESC`,
      );
      return rows.map((row) => intentSchema.parse(row));
    },

    /** Denselben Anlass gibt es je Regel nur einmal, auch wenn diese Funktion doppelt läuft. */
    async addIntents(intents: NewTransferIntent[]): Promise<void> {
      for (const intent of intents) {
        await db.runAsync(
          `INSERT OR IGNORE INTO transfer_intents (rule_id, occasion, source_account_id, target_account_id,
             amount_cents, reserve_cents, created_on) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          intent.ruleId,
          intent.occasion,
          intent.sourceAccountId,
          intent.targetAccountId,
          intent.cents,
          intent.reserveCents,
          intent.createdOn,
        );
      }
    },

    async setAmount(id: number, cents: number): Promise<void> {
      await change(id, 'draft', 'amount_cents = ?', cents);
    },

    async confirm(id: number): Promise<void> {
      await change(id, 'draft', `status = 'confirmed'`);
    },

    async cancel(id: number): Promise<void> {
      const { changes } = await db.runAsync(
        `UPDATE transfer_intents SET status = 'cancelled' WHERE id = ? AND status IN ('draft', 'confirmed')`,
        id,
      );
      if (changes === 0) throw new TransferClosedError('Der Entwurf ist schon abgeschlossen.');
    },

    /** Trägt die Umbuchung genau einmal ein, auch bei doppeltem Tippen. */
    async complete(id: number, day: IsoDate, description: string): Promise<void> {
      await db.withTransactionAsync(async () => {
        await change(id, 'confirmed', `status = 'done'`);
        const { lastInsertRowId } = await db.runAsync(
          `INSERT INTO transactions (kind, account_id, to_account_id, amount_cents, date, description, source)
           SELECT 'transfer', source_account_id, target_account_id, amount_cents, ?, ?, 'manual'
           FROM transfer_intents WHERE id = ?`,
          day,
          description,
          id,
        );
        await db.runAsync('UPDATE transfer_intents SET transaction_id = ? WHERE id = ?', lastInsertRowId, id);
      });
    },
  };

  /** Scheitert, wenn der Entwurf nicht mehr im erwarteten Zustand ist. */
  async function change(id: number, from: 'draft' | 'confirmed', assignment: string, ...values: number[]) {
    const { changes } = await db.runAsync(
      `UPDATE transfer_intents SET ${assignment} WHERE id = ? AND status = ?`,
      ...values,
      id,
      from,
    );
    if (changes === 0) throw new TransferClosedError('Der Entwurf wurde schon bearbeitet.');
  }
}
