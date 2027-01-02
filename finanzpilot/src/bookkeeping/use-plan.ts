import type { Budget } from '@/domain/budgets';
import type { Goal } from '@/domain/goals';
import type { Session } from '@/session/session';

import { loadAutomation, type Automation } from './use-automation';
import { useLoaded } from './use-loaded';

/** Alles, was Übersicht, Planung und Auswertung für ihre Rechnungen brauchen. */
export type Plan = Automation & { budgets: Budget[]; goals: Goal[] };

export async function loadPlan(session: Session): Promise<Plan> {
  const automation = await loadAutomation(session);
  const budgets = await session.budgets().list();
  const goals = await session.goals().list();
  return { ...automation, budgets, goals };
}

export function usePlan() {
  const { data, ...rest } = useLoaded(loadPlan);
  return { plan: data, ...rest };
}
