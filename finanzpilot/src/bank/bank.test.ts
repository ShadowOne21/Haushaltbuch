/// <reference types="node" />
import { generateKeyPairSync, verify } from 'node:crypto';

import type { Account } from '@/domain/accounts';
import { balanceOf, type Transaction } from '@/domain/transactions';
import { createMemoryStorage } from '@/security/memory-storage';
import { createVault } from '@/security/vault';
import { createSession } from '@/session/session';

import { createTestDriver } from '../../jest/test-driver';
import { createBankApi, readRedirect, REDIRECT_URL, type ApiBalance, type ApiTransaction } from './api';
import { parseDecimal, planSync } from './plan-sync';
import { finishConnection, startConnection, syncBanks, syncIfDue } from './sync';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const access = { appId: 'app-1', privateKey };
const DAY = '2027-01-15';

const item = (values: Partial<ApiTransaction> & { amount?: string }): ApiTransaction => {
  const { amount = '42.80', ...rest } = values;
  return {
    entry_reference: 'ref-1',
    transaction_amount: { currency: 'EUR', amount },
    credit_debit_indicator: 'DBIT',
    status: 'BOOK',
    booking_date: '2027-01-12',
    remittance_information: ['Einkauf'],
    creditor: { name: 'REWE Markt' },
    ...rest,
  };
};
const balance = (amount: string, balance_type = 'CLBD'): ApiBalance => ({
  balance_type,
  balance_amount: { currency: 'EUR', amount },
});
const giro: Account = {
  id: 1,
  name: 'Giro',
  kind: 'checking',
  openingCents: 100_000,
  balanceDate: '2027-01-01',
  iban: null,
  bankName: null,
  archived: false,
};
const saved = (values: Partial<Transaction>): Transaction => ({
  id: 1,
  kind: 'expense',
  accountId: 1,
  toAccountId: null,
  cents: 4280,
  date: '2027-01-12',
  valueDate: null,
  description: 'REWE',
  categoryId: 'groceries',
  note: 'Meine Notiz',
  source: 'manual',
  ...values,
});
const plan = (
  transactions: Transaction[],
  fetched: ApiTransaction[],
  balances: ApiBalance[] = [],
  imports: { key: string; transactionId: number; accountId: number }[] = [],
) =>
  planSync(
    { account: giro, accounts: [giro], categories: [], rules: [], transactions, imports },
    { transactions: fetched, balances },
    DAY,
  );

function respond(answers: Record<string, { status?: number; body: unknown }>) {
  const calls: { method: string; path: string; token: string; body: unknown }[] = [];
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    const path = url.replace('https://api.enablebanking.com', '');
    const headers = init.headers as Record<string, string>;
    calls.push({
      method: init.method!,
      path,
      token: headers.Authorization.replace('Bearer ', ''),
      body: init.body ? JSON.parse(init.body as string) : undefined,
    });
    const key = Object.keys(answers).find((prefix) => `${init.method} ${path}`.startsWith(prefix));
    if (!key) throw new TypeError('Network request failed');
    const { status = 200, body } = answers[key];
    return { ok: status < 400, status, json: async () => body };
  }) as unknown as typeof fetch;
  return calls;
}

describe('Schnittstelle', () => {
  it('unterschreibt jede Anfrage mit dem eigenen Schlüssel', async () => {
    const calls = respond({ 'GET /aspsps': { body: { aspsps: [{ name: 'Commerzbank', country: 'DE' }] } } });
    await createBankApi(access, () => 1_800_000_000_000).listBanks('DE');
    const [header, payload, signature] = calls[0].token.split('.');
    const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());
    expect(decode(header)).toEqual({ typ: 'JWT', alg: 'RS256', kid: 'app-1' });
    expect(decode(payload)).toEqual({
      iss: 'enablebanking.com',
      aud: 'api.enablebanking.com',
      iat: 1_800_000_000,
      exp: 1_800_000_600,
    });
    expect(
      verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')),
    ).toBe(true);
  });

  it('liest alle Seiten', async () => {
    let page = 0;
    global.fetch = jest.fn(async (url: string) => {
      page++;
      expect(url.includes('continuation_key=a%2Fb')).toBe(page === 2);
      return {
        ok: true,
        status: 200,
        json: async () => ({ transactions: [item({})], continuation_key: page === 1 ? 'a/b' : null }),
      };
    }) as unknown as typeof fetch;
    expect(await createBankApi(access).listTransactions('uid', '2027-01-01')).toHaveLength(2);
  });

  it.each([
    [429, { error: 'ASPSP_RATE_LIMIT_EXCEEDED' }, 'limit'],
    [401, { error: 'EXPIRED_SESSION' }, 'expired'],
    [403, { message: 'x' }, 'access'],
    [500, null, 'other'],
  ])('übersetzt Fehler %s', async (status, body, problem) => {
    respond({ 'GET /': { status, body } });
    await expect(createBankApi(access).listBalances('uid')).rejects.toMatchObject({ problem });
  });

  it('meldet fehlendes Netz und unerwartete Antworten ohne Einzelheiten', async () => {
    respond({});
    await expect(createBankApi(access).listBalances('uid')).rejects.toMatchObject({ problem: 'offline' });
    respond({ 'GET /': { body: { balances: [{ iban: 'DE89' }] } } });
    const error = await createBankApi(access).listBalances('uid').catch((reason: Error) => reason);
    expect(String(error)).not.toContain('DE89');
  });

  it('liest nur vollständige Rückadressen', () => {
    expect(readRedirect(` ${REDIRECT_URL}?state=s1&code=a%2Bb `)).toEqual({ code: 'a+b', state: 's1' });
    expect(readRedirect(`${REDIRECT_URL}?error=access_denied&state=s1`)).toBeNull();
    expect(readRedirect('Hallo')).toBeNull();
    expect(readRedirect(`${REDIRECT_URL}?code=%E0%A4%A&state=s`)).toBeNull();
  });
});

describe('Umsätze übernehmen', () => {
  it('liest Beträge genau', () => {
    expect(['12.5', '-0.01', '1000', '12.500', '12,50', '1.234', ''].map(parseDecimal)).toEqual([
      1250, -1, 100_000, 1250, null, null, null,
    ]);
  });

  it('setzt den Stand der Bank und rechnet Vorgemerktes oben drauf', () => {
    const { entries, pending, openingChanges, added } = plan(
      [],
      [item({}), item({ entry_reference: null, status: 'PDNG', amount: '5.00', booking_date: null, transaction_date: DAY })],
      [balance('900.00'), balance('1400.00', 'ITAV')],
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].transaction).toMatchObject({ kind: 'expense', cents: 4280, source: 'bank' });
    expect(added).toHaveLength(2);
    const all = [entries[0].transaction, ...pending.add].map((entry, id) => ({ ...entry, id }));
    const account = { ...giro, openingCents: giro.openingCents + openingChanges[0].cents };
    expect(balanceOf(account, all, DAY)).toBe(90_000 - 500);
  });

  it('ergänzt eine von Hand erfasste Buchung statt sie zu verdoppeln', () => {
    const { entries, added } = plan([saved({})], [item({})]);
    expect(entries.map(({ transaction }) => transaction)).toEqual([
      expect.objectContaining({ id: 1, categoryId: 'groceries', note: 'Meine Notiz' }),
    ]);
    expect(added).toEqual([]);
  });

  it('macht aus vorgemerkt gebucht und löscht, was die Bank nicht mehr meldet', () => {
    const waiting = saved({ pending: true, source: 'bank', date: '2027-01-08' });
    const settled = plan([waiting], [item({})]);
    expect(settled.entries[0].transaction).toMatchObject({ id: 1, pending: false, date: '2027-01-12' });
    expect(settled.pending).toEqual({ add: [], remove: [] });
    expect(plan([waiting], []).pending).toEqual({ add: [], remove: [1] });
    const still = item({ status: 'PDNG', entry_reference: null, booking_date: '2027-01-08' });
    expect(plan([waiting], [still]).pending).toEqual({ add: [], remove: [] });
  });

  it('überspringt Bekanntes und lässt von Hand erfasste neue Buchungen im Stand', () => {
    const imports = [{ key: '1|id|ref-1', transactionId: 1, accountId: 1 }];
    const byHand = saved({ id: 2, date: DAY, cents: 700, description: 'Bäcker' });
    const result = plan([saved({}), byHand], [item({})], [balance('957.20')], imports);
    expect(result.entries).toEqual([]);
    // 1000 minus 42,80 stimmt mit der Bank überein, die 7 € kennt sie noch nicht.
    expect(result.openingChanges).toEqual([]);
  });

  it('lässt fremde Währungen aus', () => {
    const dollars = item({ transaction_amount: { currency: 'USD', amount: '5.00' } });
    expect(plan([], [dollars]).entries).toEqual([]);
  });
});

describe('Ablauf', () => {
  async function connected() {
    const session = createSession(createVault(createMemoryStorage()), createTestDriver());
    await session.start();
    await session.setup('korrekt pferd batterie');
    const accountId = await session.accounts().add({ ...giro, iban: 'DE89370400440532013000' });
    await session.bank().saveAccess(access);
    return { session, accountId };
  }
  const sessionBody = (uid: string) => ({
    session_id: 's-1',
    accounts: [
      { uid, account_id: { iban: 'DE89370400440532013000' }, currency: 'EUR', identification_hash: 'hash-1' },
    ],
    access: { valid_until: '2027-06-30T12:00:00Z' },
  });
  const answers = {
    'POST /auth': { body: { url: 'https://bank.example/start' } },
    'POST /sessions': { body: sessionBody('uid-1') },
    'GET /accounts/uid-1/transactions': { body: { transactions: [item({ booking_date: new Date().toISOString().slice(0, 10) })] } },
    'GET /accounts/uid-1/balances': { body: { balances: [balance('500.00')] } },
  };

  it('verbindet, ruft ab, übernimmt nichts doppelt und hält sich an die Pause', async () => {
    const { session, accountId } = await connected();
    const calls = respond(answers);
    await startConnection(session, { name: 'Commerzbank', country: 'DE', maximum_consent_validity: 86_400 * 90 });
    const { state } = calls[0].body as { state: string };
    expect(calls[0].body).toMatchObject({ redirect_url: REDIRECT_URL, psu_type: 'personal' });

    expect(await finishConnection(session, `${REDIRECT_URL}?code=c&state=falsch`)).toBe(false);
    expect(await finishConnection(session, `${REDIRECT_URL}?code=c&state=${state}`)).toBe(true);
    expect(await session.bank().listAccounts()).toMatchObject([{ hash: 'hash-1', accountId }]);
    // Derselbe Code gilt kein zweites Mal.
    expect(await finishConnection(session, `${REDIRECT_URL}?code=c&state=${state}`)).toBe(false);

    const [first, second] = await Promise.all([syncBanks(session), syncBanks(session)]);
    expect(first).toEqual({ added: 1, problem: null });
    expect(second).toBe(first);
    expect(await syncBanks(session)).toEqual({ added: 0, problem: null });
    const transactions = await session.transactions().list();
    expect(transactions).toHaveLength(1);
    const [account] = await session.accounts().list();
    expect(balanceOf(account, transactions, new Date().toISOString().slice(0, 10))).toBe(50_000);

    const before = calls.length;
    expect(await syncIfDue(session)).toEqual({ added: 0, problem: null });
    expect(calls).toHaveLength(before);
  });

  it('behält nach dem Erneuern die Zuordnung und ändert bei Fehlern nichts', async () => {
    const { session, accountId } = await connected();
    let calls = respond({ ...answers, 'POST /sessions': { body: sessionBody('uid-2') } });
    for (let round = 0; round < 2; round++) {
      await startConnection(session, { name: 'Commerzbank', country: 'DE' });
      const { state } = calls.at(-1)!.body as { state: string };
      await finishConnection(session, `${REDIRECT_URL}?code=c&state=${state}`);
    }
    expect(await session.bank().listConnections()).toHaveLength(1);
    expect(await session.bank().listAccounts()).toMatchObject([{ uid: 'uid-2', accountId }]);
    calls = respond({ 'GET /': { status: 401, body: { error: 'EXPIRED_SESSION' } } });
    expect((await syncBanks(session)).problem).toMatch(/abgelaufen/);
    expect(await session.transactions().list()).toEqual([]);
  });
});
