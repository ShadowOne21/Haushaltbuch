import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { useAction } from '@/bookkeeping/use-action';
import { useLedger, type Ledger } from '@/bookkeeping/use-ledger';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import {
  accountKindKeys,
  accountKinds,
  formatIban,
  isValidIban,
  normalizeIban,
  type Account,
  type AccountKind,
} from '@/domain/accounts';
import { today } from '@/domain/date';
import { parseEuro, toAmountText } from '@/domain/money';
import { balanceOf } from '@/domain/transactions';
import { useSession } from '@/session/session-provider';

export default function EditAccountScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ledger, failed } = useLedger();
  const saved = id ? ledger?.accounts.find((item) => item.id === Number(id)) : undefined;

  if (failed || (ledger && id && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Das Konto konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return ledger && <AccountForm ledger={ledger} saved={saved} />;
}

function AccountForm({ ledger, saved }: { ledger: Ledger; saved?: Account }) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const currentBalance = saved ? balanceOf(saved, ledger.transactions, today()) : 0;
  const [name, setName] = useState(saved?.name ?? '');
  const [kind, setKind] = useState<AccountKind>(saved?.kind ?? 'checking');
  const [balance, setBalance] = useState(saved ? toAmountText(currentBalance) : '');
  const [iban, setIban] = useState(saved?.iban ? formatIban(saved.iban) : '');
  const [bankName, setBankName] = useState(saved?.bankName ?? '');
  const [submitted, setSubmitted] = useState(false);

  const cents = balance.trim() === '' && !saved ? 0 : parseEuro(balance);
  const hasBank = kind !== 'cash';
  const cleanIban = hasBank ? normalizeIban(iban) || null : null;
  const ibanTaken = ledger.accounts.some((item) => cleanIban && item.iban === cleanIban && item.id !== saved?.id);
  const ibanError =
    cleanIban && !isValidIban(cleanIban)
      ? 'Diese IBAN stimmt nicht. Prüfe sie auf Tippfehler.'
      : ibanTaken
        ? 'Diese IBAN gehört schon zu einem anderen Konto.'
        : undefined;
  const inUse =
    saved &&
    ledger.transactions.some(({ accountId, toAccountId }) => accountId === saved.id || toAccountId === saved.id);

  function save() {
    setSubmitted(true);
    if (name.trim() === '' || cents === null || ibanError) return;
    const account = {
      name: name.trim(),
      kind,
      openingCents: (saved?.openingCents ?? 0) + cents - currentBalance,
      balanceDate: saved && cents === currentBalance ? saved.balanceDate : today(),
      iban: cleanIban,
      bankName: hasBank ? bankName.trim() || null : null,
    };
    void run(async () => {
      if (saved) await session.accounts().update({ ...account, id: saved.id, archived: saved.archived });
      else await session.accounts().add(account);
      router.back();
    }, 'Das Konto wurde nicht gespeichert. Versuche es erneut.');
  }

  return (
    <FormScreen>
      <Stack.Screen options={{ title: saved ? 'Konto bearbeiten' : 'Konto anlegen' }} />
      <ChipPicker
        label="Art"
        options={accountKindKeys.map((key) => ({ value: key, ...accountKinds[key] }))}
        selected={kind}
        onSelect={setKind}
      />
      <TextField
        label="Name"
        placeholder="Zum Beispiel Girokonto"
        maxLength={40}
        value={name}
        onChangeText={setName}
        error={submitted && name.trim() === '' ? 'Gib dem Konto einen Namen.' : undefined}
      />
      <TextField
        label="Aktueller Kontostand in Euro"
        keyboardType="numbers-and-punctuation"
        placeholder={kind === 'credit_card' ? '-150,00' : '1.234,56'}
        value={balance}
        onChangeText={setBalance}
        error={submitted && cents === null ? 'Trage den Stand ein, zum Beispiel 1234,56.' : undefined}
      />
      <AppText variant="caption" color="textMuted">
        {kind === 'credit_card'
          ? 'Was du der Bank noch schuldest, trägst du mit Minus ein.'
          : 'Ist das Konto im Minus, setze ein Minus davor.'}
      </AppText>
      {hasBank && (
        <>
          <TextField label="Bank" placeholder="Optional" maxLength={60} value={bankName} onChangeText={setBankName} />
          <TextField
            label="IBAN"
            placeholder="Optional"
            maxLength={42}
            value={iban}
            onChangeText={setIban}
            error={submitted ? ibanError : undefined}
          />
          <AppText variant="caption" color="textMuted">
            An der IBAN erkennt FinanzPilot beim Import, wenn du Geld zwischen eigenen Konten bewegst.
          </AppText>
        </>
      )}
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <Button
          label={saved.archived ? 'Konto wieder verwenden' : 'Konto archivieren'}
          variant="ghost"
          disabled={busy}
          onPress={() =>
            void run(async () => {
              await session.accounts().update({ ...saved, archived: !saved.archived });
              router.back();
            }, 'Das hat nicht geklappt. Versuche es erneut.')
          }
        />
      )}
      {saved && !inUse && (
        <ConfirmButton
          label="Konto löschen"
          confirmLabel="Ja, Konto löschen"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.accounts().remove(saved.id);
              router.dismissTo('/konten');
            }, 'Das Konto wurde nicht gelöscht.')
          }
        />
      )}
      {inUse && (
        <AppText variant="caption" color="textMuted">
          Ein Konto mit Buchungen lässt sich nur archivieren. Seine Buchungen und sein Stand zählen weiter mit.
        </AppText>
      )}
    </FormScreen>
  );
}
