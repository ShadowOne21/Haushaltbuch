import { loadAutomation } from '@/bookkeeping/use-automation';
import { addDays, today } from '@/domain/date';
import { totalsOf } from '@/domain/transactions';
import { toHex } from '@/security/bytes';
import { randomBytes } from '@/security/crypto';
import type { Session } from '@/session/session';

import { BankError, bankProblems, createBankApi, readRedirect, type ApiBank } from './api';
import { planSync } from './plan-sync';

/** Viele Banken erlauben nur vier Abrufe am Tag. */
const AUTO_SYNC_HOURS = 6;
const HOUR = 3_600_000;
/** Beim ersten Mal. Ältere Umsätze geben viele Banken ohne neue Freigabe nicht heraus. */
const FIRST_SYNC_DAYS = 90;
/** Nachgebuchtes und Vorgemerktes liegt manchmal einige Tage zurück. */
const OVERLAP_DAYS = 10;
const MAX_CONSENT_DAYS = 180;
const DAY_SECONDS = 86_400;

async function requireApi(session: Session) {
  const access = await session.bank().getAccess();
  if (!access) throw new BankError('access');
  return createBankApi(access);
}

export async function listBanks(session: Session): Promise<ApiBank[]> {
  const banks = await (await requireApi(session)).listBanks('DE');
  return banks.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Gibt die Adresse der Freigabeseite zurück. */
export async function startConnection(session: Session, bank: ApiBank): Promise<string> {
  const state = toHex(randomBytes(16));
  const days = Math.min(MAX_CONSENT_DAYS, Math.floor((bank.maximum_consent_validity ?? Infinity) / DAY_SECONDS));
  const validUntil = new Date(Date.now() + days * DAY_SECONDS * 1000 - 60_000);
  const url = await (await requireApi(session)).startAuthorization(bank, state, validUntil);
  await session.bank().startConnection(bank.name, bank.country, state, today(validUntil));
  return url;
}

/** Gibt false zurück, wenn die Adresse nicht zu einer laufenden Freigabe gehört. */
export async function finishConnection(session: Session, address: string): Promise<boolean> {
  const redirect = readRedirect(address);
  const connections = await session.bank().listConnections();
  const connection = redirect && connections.find(({ authState }) => authState === redirect.state);
  if (!connection) return false;
  const created = await (await requireApi(session)).createSession(redirect.code);
  await session.bank().finishConnection(
    connection.id,
    created.session_id,
    today(new Date(created.access.valid_until)),
    created.accounts.flatMap(({ uid, account_id, name, product, currency, identification_hash }) =>
      uid
        ? [{ hash: identification_hash, uid, name: product || name || 'Konto', iban: account_id?.iban ?? null, currency }]
        : [],
    ),
  );
  return true;
}

/** Widerruft die Freigabe, soweit erreichbar, und löscht die Verbindung in der App. */
export async function removeConnection(session: Session, id: number): Promise<void> {
  const connection = (await session.bank().listConnections()).find((item) => item.id === id);
  if (connection?.sessionId) {
    try {
      await (await requireApi(session)).closeSession(connection.sessionId);
    } catch {
      // Auch offline soll sich die Verbindung entfernen lassen. Die Freigabe läuft dann von selbst ab.
    }
  }
  await session.bank().removeConnection(id);
}

export type SyncResult = { added: number; problem: string | null };
let running: Promise<SyncResult> | null = null;

/** Läuft nie doppelt, sonst kämen dieselben Umsätze zweimal an. */
export function syncBanks(session: Session): Promise<SyncResult> {
  running ??= runSync(session).finally(() => (running = null));
  return running;
}

/** Gibt null zurück, wenn kein Abruf fällig ist. */
export async function syncIfDue(session: Session): Promise<SyncResult | null> {
  const linked = (await session.bank().listAccounts()).some(({ accountId }) => accountId !== null);
  if (!linked) return null;
  const last = await session.bank().lastRun();
  const elapsed = last ? Date.now() - last.startedAt : Infinity;
  if (last && elapsed >= 0 && elapsed < AUTO_SYNC_HOURS * HOUR) return { added: 0, problem: last.problem };
  return syncBanks(session);
}

async function runSync(session: Session): Promise<SyncResult> {
  const startedAt = Date.now();
  const day = today();
  const bank = session.bank();
  const active = new Set((await bank.listConnections()).filter(({ sessionId }) => sessionId).map(({ id }) => id));
  const linked = (await bank.listAccounts()).filter(
    ({ accountId, connectionId }) => accountId !== null && active.has(connectionId),
  );
  let added = 0;
  let income = 0;
  let problem: string | null = null;
  try {
    const api = await requireApi(session);
    for (const { hash, uid, accountId, syncedUntil } of linked) {
      const from = syncedUntil ? addDays(syncedUntil, -OVERLAP_DAYS) : addDays(day, -FIRST_SYNC_DAYS);
      const fetched = {
        transactions: await api.listTransactions(uid, from),
        balances: await api.listBalances(uid),
      };
      // Erst nach dem Abruf laden, damit Änderungen von währenddessen zählen.
      const ledger = await loadAutomation(session);
      const account = ledger.accounts.find(({ id }) => id === accountId);
      if (!account) continue;
      const imports = await session.transactions().listImports();
      const plan = planSync({ ...ledger, account, imports }, fetched, day);
      await session.transactions().applyImport(account.id, plan.entries, plan.openingChanges, day, plan.pending);
      await bank.setSyncedUntil(hash, day);
      added += plan.added.length;
      income += plan.added.filter((item) => totalsOf([item]).income > 0).length;
    }
  } catch (error) {
    problem = error instanceof BankError ? error.message : bankProblems.other;
  }
  const run = await bank.addRun({ startedAt, added, problem });
  if (added > 0) {
    const details = income > 0 ? `, davon ${income === 1 ? 'eine Einnahme' : `${income} Einnahmen`}` : '';
    await session.activity().add(
      [
        {
          key: `bank|${startedAt}|${run}`,
          kind: 'bank',
          text: `${added === 1 ? 'Eine neue Buchung' : `${added} neue Buchungen`} von der Bank${details}`,
        },
      ],
      day,
    );
  }
  return { added, problem };
}
