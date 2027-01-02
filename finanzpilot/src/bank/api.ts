import { z } from 'zod';

import { signRs256 } from '@/security/crypto';

/**
 * Zugang zu Bankkonten über Enable Banking, einen zugelassenen Kontoinformationsdienst.
 * Die App liest nur. Die Anmeldung läuft auf der Seite der Bank, Zugangsdaten sieht die App nie.
 */
const BASE_URL = 'https://api.enablebanking.com';
const TOKEN_SECONDS = 600;
const TIMEOUT_MS = 30_000;
const MAX_PAGES = 50;

/**
 * Dorthin leitet die Bank nach der Freigabe. Unter dieser Adresse antwortet nichts, der
 * Code bleibt also auf dem Gerät. Der Mensch kopiert die Adresse zurück in die App.
 */
export const REDIRECT_URL = 'https://localhost/finanzpilot';

export type BankAccess = { appId: string; privateKey: string };

export type BankProblem = 'expired' | 'limit' | 'access' | 'offline' | 'other';
export class BankError extends Error {
  constructor(readonly problem: BankProblem) {
    super(bankProblems[problem]);
  }
}

export const bankProblems: Record<BankProblem, string> = {
  expired: 'Die Freigabe der Bank ist abgelaufen. Erneuere sie unter Bankverbindung.',
  limit: 'Die Bank erlaubt heute keine weiteren Abrufe. Versuche es morgen wieder.',
  access: 'Enable Banking hat den Zugang abgelehnt. Prüfe die Anwendungs-ID und den Schlüssel.',
  offline: 'Es gibt gerade keine Verbindung zu Enable Banking.',
  other: 'Die Bank hat nicht wie erwartet geantwortet. Versuche es später noch einmal.',
};

const text = z.string().nullish();
const amountSchema = z.object({ currency: z.string(), amount: z.string() });
const partySchema = z.object({ name: text }).nullish();
const partyAccountSchema = z.object({ iban: text }).nullish();

const banksSchema = z.object({
  aspsps: z.array(
    z.object({
      name: z.string(),
      country: z.string(),
      maximum_consent_validity: z.number().nullish(),
      psu_types: z.array(z.string()).nullish(),
    }),
  ),
});
const sessionSchema = z.object({
  session_id: z.string(),
  accounts: z.array(
    z.object({
      uid: text,
      account_id: z.object({ iban: text }).nullish(),
      name: text,
      product: text,
      currency: z.string(),
      identification_hash: z.string(),
    }),
  ),
  access: z.object({ valid_until: z.string() }),
});
const balancesSchema = z.object({
  balances: z.array(z.object({ balance_type: z.string(), balance_amount: amountSchema })),
});
const transactionSchema = z.object({
  entry_reference: text,
  transaction_amount: amountSchema,
  credit_debit_indicator: z.enum(['CRDT', 'DBIT']),
  status: text,
  booking_date: text,
  value_date: text,
  transaction_date: text,
  remittance_information: z.array(z.string()).nullish(),
  creditor: partySchema,
  creditor_account: partyAccountSchema,
  debtor: partySchema,
  debtor_account: partyAccountSchema,
});
const transactionsSchema = z.object({ transactions: z.array(transactionSchema), continuation_key: text });
const errorSchema = z.object({ error: text, code: z.union([z.string(), z.number()]).nullish() });

export type ApiBank = z.infer<typeof banksSchema>['aspsps'][number];
export type ApiSession = z.infer<typeof sessionSchema>;
export type ApiBalance = z.infer<typeof balancesSchema>['balances'][number];
export type ApiTransaction = z.infer<typeof transactionSchema>;

function base64Url(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function createToken({ appId, privateKey }: BankAccess, now: number): Promise<string> {
  const issued = Math.floor(now / 1000);
  const encode = (value: object) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const unsigned = [
    encode({ typ: 'JWT', alg: 'RS256', kid: appId }),
    encode({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: issued, exp: issued + TOKEN_SECONDS }),
  ].join('.');
  return `${unsigned}.${base64Url(await signRs256(privateKey, unsigned))}`;
}

function problemOf(status: number, body: unknown): BankProblem {
  const parsed = errorSchema.safeParse(body);
  const name = parsed.success ? String(parsed.data.error ?? parsed.data.code ?? '') : '';
  if (status === 429 || /RATE_LIMIT/i.test(name)) return 'limit';
  if (/(EXPIRED|REVOKED|CLOSED|INVALID).*SESSION|SESSION.*(EXPIRED|REVOKED|CLOSED|INVALID|NOT_FOUND)/i.test(name)) {
    return 'expired';
  }
  return status === 401 || status === 403 ? 'access' : 'other';
}

export function createBankApi(access: BankAccess, now = Date.now) {
  async function request<T>(schema: z.ZodType<T>, method: 'GET' | 'POST' | 'DELETE', path: string, body?: object): Promise<T> {
    let token: string;
    try {
      token = await createToken(access, now());
    } catch {
      throw new BankError('access');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    let content: unknown;
    try {
      response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: controller.signal,
      });
      content = await response.json().catch(() => null);
    } catch {
      throw new BankError('offline');
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) throw new BankError(problemOf(response.status, content));
    const parsed = schema.safeParse(content);
    // Ohne Einzelheiten, damit keine Finanzdaten in Fehlermeldungen landen.
    if (!parsed.success) throw new BankError('other');
    return parsed.data;
  }

  return {
    async listBanks(country: string): Promise<ApiBank[]> {
      const { aspsps } = await request(banksSchema, 'GET', `/aspsps?country=${encodeURIComponent(country)}`);
      return aspsps.filter(({ psu_types }) => !psu_types || psu_types.includes('personal'));
    },

    /** Gibt die Adresse zurück, unter der man die Freigabe bei der Bank erteilt. */
    async startAuthorization(bank: Pick<ApiBank, 'name' | 'country'>, state: string, validUntil: Date): Promise<string> {
      const { url } = await request(z.object({ url: z.url({ protocol: /^https$/ }) }), 'POST', '/auth', {
        access: { valid_until: validUntil.toISOString() },
        aspsp: { name: bank.name, country: bank.country },
        state,
        redirect_url: REDIRECT_URL,
        psu_type: 'personal',
      });
      return url;
    },

    createSession: (code: string): Promise<ApiSession> => request(sessionSchema, 'POST', '/sessions', { code }),

    async closeSession(sessionId: string): Promise<void> {
      await request(z.unknown(), 'DELETE', `/sessions/${encodeURIComponent(sessionId)}`);
    },

    async listBalances(accountUid: string): Promise<ApiBalance[]> {
      return (await request(balancesSchema, 'GET', `/accounts/${encodeURIComponent(accountUid)}/balances`)).balances;
    },

    async listTransactions(accountUid: string, dateFrom: string): Promise<ApiTransaction[]> {
      const all: ApiTransaction[] = [];
      let continuation: string | null | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const query =
          `date_from=${dateFrom}` + (continuation ? `&continuation_key=${encodeURIComponent(continuation)}` : '');
        const result = await request(
          transactionsSchema,
          'GET',
          `/accounts/${encodeURIComponent(accountUid)}/transactions?${query}`,
        );
        all.push(...result.transactions);
        continuation = result.continuation_key;
        if (!continuation) return all;
      }
      // Lieber gar nichts übernehmen als einen unvollständigen Zeitraum.
      throw new BankError('other');
    },
  };
}

export type BankApi = ReturnType<typeof createBankApi>;

/** Liest Code und Kennung aus der Adresse, auf der man nach der Freigabe landet. */
export function readRedirect(address: string): { code: string; state: string } | null {
  const query = address.trim().split('?')[1]?.split('#')[0];
  if (!query) return null;
  const values = new Map(
    query.split('&').map((pair) => {
      const [key, value = ''] = pair.split('=');
      return [key, safeDecode(value)];
    }),
  );
  const code = values.get('code');
  const state = values.get('state');
  return code && state ? { code, state } : null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}
