import type { SavingsRule, TransferIntent } from '@/domain/savings';
import type { RecurringRule } from '@/domain/recurring';
import type { Session } from '@/session/session';

import { loadLedger, type Ledger } from './use-ledger';
import { useLoaded } from './use-loaded';

export type Savings = Ledger & { recurring: RecurringRule[]; rules: SavingsRule[]; intents: TransferIntent[] };

export async function loadSavings(session: Session): Promise<Savings> {
  const ledger = await loadLedger(session);
  const recurring = await session.recurring().list();
  const rules = await session.savings().listRules();
  const intents = await session.savings().listIntents();
  return { ...ledger, recurring, rules, intents };
}

export function useSavings() {
  const { data, ...rest } = useLoaded(loadSavings);
  return { savings: data, ...rest };
}
