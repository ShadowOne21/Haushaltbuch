import type { IgnoredPattern } from '@/database/recurring-repository';
import type { CategoryRule } from '@/domain/categorize';
import type { RecurringRule } from '@/domain/recurring';
import type { Session } from '@/session/session';

import { loadLedger, type Ledger } from './use-ledger';
import { useLoaded } from './use-loaded';

/** Das Haushaltsbuch samt allem, was Kategorien und Termine automatisch zuordnet. */
export type Automation = Ledger & {
  rules: CategoryRule[];
  recurring: RecurringRule[];
  ignored: IgnoredPattern[];
};

export async function loadAutomation(session: Session): Promise<Automation> {
  const ledger = await loadLedger(session);
  const rules = await session.categoryRules().list();
  const recurring = await session.recurring().list();
  const ignored = await session.recurring().listIgnored();
  return { ...ledger, rules, recurring, ignored };
}

export function useAutomation() {
  const { data, ...rest } = useLoaded(loadAutomation);
  return { automation: data, ...rest };
}
