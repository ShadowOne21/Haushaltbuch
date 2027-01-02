import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { CategoryPicker } from '@/bookkeeping/category-picker';
import { useAction } from '@/bookkeeping/use-action';
import { useAutomation, type Automation } from '@/bookkeeping/use-automation';
import type { Ledger } from '@/bookkeeping/use-ledger';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { SwitchRow } from '@/components/setting-row';
import { TextField } from '@/components/text-field';
import type { OriginalFields } from '@/database/transactions-repository';
import { accountKinds } from '@/domain/accounts';
import { createCategorizer, findAssignable, suggestionSources } from '@/domain/categorize';
import { merchantKey } from '@/domain/text';
import { formatDate, parseDate, today } from '@/domain/date';
import { parseEuro, toAmountText } from '@/domain/money';
import {
  categoryKindOf,
  transactionKindKeys,
  transactionKinds,
  transactionSources,
  type NewTransaction,
  type Transaction,
  type TransactionKind,
} from '@/domain/transactions';
import { useSession } from '@/session/session-provider';

type Params = {
  /** Gesetzt, wenn eine gespeicherte Buchung bearbeitet wird. */
  id?: string;
  scanned?: string;
  kind?: string;
  merchant?: string;
  cents?: string;
  date?: string;
  category?: string;
  accountId?: string;
  toAccountId?: string;
};

export default function TransactionScreen() {
  const { id } = useLocalSearchParams<Params>();
  const { automation: ledger, failed } = useAutomation();
  const saved = id ? ledger?.transactions.find((item) => item.id === Number(id)) : undefined;

  if (failed || (ledger && id && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Die Buchung konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return ledger && <TransactionForm ledger={ledger} saved={saved} />;
}

/** Neue Buchungen landen auf dem Konto, das zuletzt benutzt wurde. */
function defaultAccount({ accounts, transactions }: Ledger): number | null {
  const active = accounts.filter(({ archived }) => !archived);
  const last = transactions.find(({ accountId }) => active.some(({ id }) => id === accountId));
  return last?.accountId ?? active[0]?.id ?? null;
}

function TransactionForm({ ledger, saved }: { ledger: Automation; saved?: Transaction }) {
  const params = useLocalSearchParams<Params>();
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const { accounts, categories, rules, transactions } = ledger;
  const categorize = useMemo(
    () => createCategorizer({ categories, rules, transactions }),
    [categories, rules, transactions],
  );
  const scanned = params.scanned === '1';
  const paramCents = Number(params.cents);

  const [kind, setKind] = useState<TransactionKind>(
    saved?.kind ?? transactionKindKeys.find((key) => key === params.kind) ?? 'expense',
  );
  const [description, setDescription] = useState(saved?.description ?? params.merchant ?? '');
  const [amount, setAmount] = useState(() => {
    const cents = saved?.cents ?? paramCents;
    return Number.isSafeInteger(cents) && cents > 0 ? toAmountText(cents) : '';
  });
  const [date, setDate] = useState(() => {
    const initial = saved?.date ?? params.date ?? (scanned ? null : today());
    return initial ? formatDate(initial) : '';
  });
  const [accountId, setAccountId] = useState(() =>
    saved ? saved.accountId : params.accountId ? Number(params.accountId) : defaultAccount(ledger),
  );
  const [toAccountId, setToAccountId] = useState(
    saved?.toAccountId ?? (params.toAccountId ? Number(params.toAccountId) : null),
  );
  /** undefined heißt: noch nicht gewählt, dann gilt der Vorschlag. */
  const [chosenCategory, setChosenCategory] = useState<string | null | undefined>(saved?.categoryId);
  const [note, setNote] = useState(saved?.note ?? '');
  const [remember, setRemember] = useState(false);
  const [submitted, setSubmitted] = useState(scanned);

  const name = description.trim();
  const cents = parseEuro(amount);
  const isoDate = parseDate(date);
  const validAmount = cents !== null && cents > 0;
  const categoryKind = categoryKindOf(kind);
  const fits = (id: string | null | undefined) =>
    categories.find((item) => item.id === id)?.kind === categoryKind ? (id ?? null) : null;
  const suggestion = categoryKind && name ? categorize(categoryKind, name) : null;
  const categoryId =
    chosenCategory === undefined ? (suggestion?.categoryId ?? fits(params.category)) : fits(chosenCategory);
  const pattern = merchantKey(name);
  // Nur wer selbst etwas anderes wählt, bekommt die Regel angeboten.
  const canRemember =
    pattern !== '' &&
    categoryId !== null &&
    categoryId !== saved?.categoryId &&
    !(suggestion?.source === 'rule' && suggestion.categoryId === categoryId) &&
    chosenCategory !== undefined;
  const isTransfer = kind === 'transfer';
  const accountsValid = !isTransfer || (accountId !== null && toAccountId !== null && accountId !== toAccountId);

  const accountOptions = accounts
    .filter(({ id, archived }) => !archived || id === saved?.accountId || id === saved?.toAccountId)
    .map(({ id, name: label, kind: type }) => ({ value: id as number | null, label, icon: accountKinds[type].icon }));

  function save() {
    setSubmitted(true);
    if (name === '' || !validAmount || !isoDate || !accountsValid) return;
    const transaction: NewTransaction = {
      kind,
      accountId,
      toAccountId: isTransfer ? toAccountId : null,
      cents,
      date: isoDate,
      valueDate: saved?.valueDate ?? null,
      description: name,
      categoryId,
      note: note.trim() || null,
      source: saved?.source ?? (scanned ? 'receipt' : 'manual'),
      pending: saved?.pending,
    };
    void run(async () => {
      if (saved) await session.transactions().update({ ...transaction, id: saved.id });
      else await session.transactions().add(transaction);
      if (remember && canRemember) {
        await session.categoryRules().save({ pattern, categoryId });
        const withRule = [...rules, { id: Number.MAX_SAFE_INTEGER, pattern, categoryId }];
        const decide = createCategorizer({ categories, rules: withRule, transactions: [] });
        await session.transactions().fillCategories(
          findAssignable(transactions, (...input) => {
            const found = decide(...input);
            return found?.source === 'rule' ? found : null;
          }),
        );
      }
      router.back();
    }, 'Die Buchung wurde nicht gespeichert. Versuche es erneut.');
  }

  return (
    <FormScreen>
      {scanned && (
        <AppText color="textMuted">
          Prüfe kurz, ob alles stimmt. Was nicht sicher erkannt wurde, ist leer.
        </AppText>
      )}
      <ChipPicker
        label="Art"
        options={transactionKindKeys.map((key) => ({ value: key, label: transactionKinds[key] }))}
        selected={kind}
        onSelect={setKind}
      />
      {kind === 'refund' && (
        <AppText variant="caption" color="textMuted">
          Eine Erstattung mindert die Ausgaben der Kategorie und zählt nicht als Einnahme.
        </AppText>
      )}
      <TextField
        label="Beschreibung"
        placeholder={isTransfer ? 'Zum Beispiel Sparen' : 'Zum Beispiel REWE'}
        maxLength={80}
        value={description}
        onChangeText={setDescription}
        error={submitted && name === '' ? 'Trage ein, worum es geht.' : undefined}
      />
      <TextField
        label="Betrag in Euro"
        keyboardType="decimal-pad"
        placeholder="42,80"
        value={amount}
        onChangeText={setAmount}
        error={submitted && !validAmount ? 'Trage den Betrag ein, zum Beispiel 42,80.' : undefined}
      />
      <TextField
        label="Datum"
        keyboardType="numbers-and-punctuation"
        placeholder="TT.MM.JJJJ"
        value={date}
        onChangeText={setDate}
        error={submitted && !isoDate ? 'Trage das Datum ein, zum Beispiel 31.12.2026.' : undefined}
      />
      {isTransfer ? (
        <>
          <ChipPicker label="Von" options={accountOptions} selected={accountId} onSelect={setAccountId} />
          <ChipPicker label="Nach" options={accountOptions} selected={toAccountId} onSelect={setToAccountId} />
          {accountOptions.length < 2 ? (
            <AppText variant="caption" color="expense">
              Für eine Umbuchung brauchst du zwei Konten. Lege sie unter Konten an.
            </AppText>
          ) : (
            submitted &&
            !accountsValid && (
              <AppText variant="caption" color="expense">
                Wähle zwei verschiedene Konten.
              </AppText>
            )
          )}
        </>
      ) : (
        <>
          <ChipPicker
            label="Konto"
            options={[...accountOptions, { value: null, label: 'Ohne Konto' }]}
            selected={accountId}
            onSelect={setAccountId}
          />
          {categoryKind && (
            <CategoryPicker
              categories={categories}
              kind={categoryKind}
              selected={categoryId}
              onSelect={setChosenCategory}
            />
          )}
          {chosenCategory === undefined && suggestion && (
            <AppText variant="caption" color="textMuted">
              {suggestionSources[suggestion.source]}
            </AppText>
          )}
          {canRemember && (
            <SwitchRow
              label={`Regel merken: „${pattern}“ immer so einordnen`}
              value={remember}
              onChange={setRemember}
            />
          )}
        </>
      )}
      <TextField label="Notiz" placeholder="Optional" maxLength={500} value={note} onChangeText={setNote} />
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <>
          <Origin transaction={saved} />
          <ConfirmButton
            label="Buchung löschen"
            confirmLabel="Ja, Buchung löschen"
            disabled={busy}
            onConfirm={() =>
              void run(async () => {
                await session.transactions().remove(saved.id);
                router.back();
              }, 'Die Buchung wurde nicht gelöscht.')
            }
          />
        </>
      )}
    </FormScreen>
  );
}

/** Woher die Buchung stammt. Die Angaben der Bank bleiben auch nach Änderungen sichtbar. */
function Origin({ transaction: { id, source, valueDate, date } }: { transaction: Transaction }) {
  const { session } = useSession();
  const [originals, setOriginals] = useState<OriginalFields[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const loaded = await session.transactions().originalsOf(id);
        if (current) setOriginals(loaded);
      } catch {
        if (current) setFailed(true);
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [id, session]);

  return (
    <Card>
      <AppText variant="heading">Herkunft</AppText>
      <AppText color="textMuted">
        {[
          transactionSources[source],
          date > today() ? 'geplant' : 'gebucht',
          valueDate && `Wertstellung ${formatDate(valueDate)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {failed && <AppText color="expense">Die Angaben der Bank konnten nicht geladen werden.</AppText>}
      {originals.map((fields, index) => (
        <Card key={index}>
          <AppText variant="bodyStrong">Angaben der Bank</AppText>
          {fields.map(([column, value], field) => (
            <AppText key={field} variant="caption" color="textMuted" selectable>
              {column}: {value}
            </AppText>
          ))}
        </Card>
      ))}
    </Card>
  );
}
