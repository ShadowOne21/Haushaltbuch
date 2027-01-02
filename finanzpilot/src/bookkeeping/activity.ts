import { findActivity, reminderDays, type NewActivity } from '@/domain/activity';
import { addDays, formatDate, today, type IsoDate } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { proposeTransfers } from '@/domain/savings';
import { notifyNow, scheduleReminders } from '@/notifications/system';
import type { Session } from '@/session/session';

import type { Plan } from './use-plan';

/** iOS behält höchstens 64 geplante Mitteilungen. */
const MAX_REMINDERS = 30;
const REMINDER_DAYS = 60;
const REMINDER_HOUR = 9;
/** So lange vor dem Ablauf erinnert die App an die Bankfreigabe. */
export const RENEW_DAYS = 7;

/**
 * Legt fällige Sparentwürfe an und hält Neuigkeiten fest. Läuft bei jedem Öffnen der
 * Übersicht, denn im Hintergrund ist die Datenbank gesperrt. Gibt die Zahl der ungelesenen zurück.
 */
export async function refreshActivity(session: Session, plan: Plan): Promise<number> {
  const day = today();
  const savings = session.savings();
  const rules = await savings.listRules();
  await savings.addIntents(proposeTransfers({ ...plan, rules, intents: await savings.listIntents() }, day));
  const drafts = (await savings.listIntents()).filter(({ status }) => status === 'draft');
  const expiring = (await session.bank().listConnections()).filter(
    ({ sessionId, validUntil }) => sessionId && validUntil <= addDays(day, RENEW_DAYS),
  );

  const items: NewActivity[] = [
    ...findActivity(plan, day),
    ...drafts.map(({ id, cents }) => ({
      key: `savings|${id}`,
      kind: 'savings' as const,
      text: `Sparvorschlag: ${formatEuro(cents)} zur Seite legen`,
    })),
    ...expiring.map(({ id, bankName, validUntil }) => ({
      key: `renew|${id}|${validUntil}`,
      kind: 'bank_access' as const,
      text: `Die Freigabe für ${bankName} gilt bis ${formatDate(validUntil)}. Erneuere sie, damit neue Umsätze kommen`,
    })),
  ];
  const added = await session.activity().add(items, day);
  const preferences = await session.settings().getNotifications();
  if (preferences.enabled && added > 0) await quietly(notifyNow());
  await updateReminders(session, plan);
  return session.activity().countUnseen();
}

export async function updateReminders(
  session: Session,
  { recurring, transactions }: Pick<Plan, 'recurring' | 'transactions'>,
): Promise<void> {
  const { enabled, reminders } = await session.settings().getNotifications();
  const day = today();
  const connections = await session.bank().listConnections();
  const days = [
    ...reminderDays(recurring, transactions, day, REMINDER_DAYS),
    ...connections.filter(({ sessionId }) => sessionId).map(({ validUntil }) => addDays(validUntil, -RENEW_DAYS)),
  ];
  const wanted = enabled && reminders ? [...new Set(days)].filter((item) => item > day).sort() : [];
  await quietly(scheduleReminders(wanted.slice(0, MAX_REMINDERS).map(morningOf)));
}

function morningOf(day: IsoDate): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, REMINDER_HOUR);
}

/** Eine fehlgeschlagene Mitteilung darf die Übersicht nicht aufhalten. */
async function quietly(task: Promise<void>): Promise<void> {
  try {
    await task;
  } catch {
    // Das Betriebssystem hat die Mitteilung abgelehnt. In der App steht die Neuigkeit trotzdem.
  }
}
