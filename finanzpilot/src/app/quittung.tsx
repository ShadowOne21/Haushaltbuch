import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { isCategoryKey, type CategoryKey } from '@/domain/categories';
import { formatDate, parseDate, today } from '@/domain/date';
import { formatEuro, parseEuro } from '@/domain/money';
import { CategoryPicker } from '@/receipts/category-picker';
import { useSession } from '@/session/session-provider';

type Params = {
  /** Gesetzt, wenn eine gespeicherte Quittung bearbeitet wird. */
  id?: string;
  scanned?: string;
  merchant?: string;
  cents?: string;
  date?: string;
  category?: string;
};

function toAmountText(cents: number) {
  return Number.isSafeInteger(cents) && cents > 0 ? formatEuro(cents).replace(/\u00A0€$/, '') : '';
}

export default function ReceiptScreen() {
  const params = useLocalSearchParams<Params>();
  const { session } = useSession();
  const router = useRouter();
  const id = params.id ? Number(params.id) : null;
  const scanned = params.scanned === '1';

  const [merchant, setMerchant] = useState(params.merchant ?? '');
  const [amount, setAmount] = useState(toAmountText(Number(params.cents)));
  const [date, setDate] = useState(
    params.date ? formatDate(params.date) : scanned ? '' : formatDate(today()),
  );
  const [category, setCategory] = useState<CategoryKey | null>(
    isCategoryKey(params.category) ? params.category : null,
  );
  const [submitted, setSubmitted] = useState(scanned);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let current = true;
    async function load() {
      if (id !== null) {
        const receipt = await session.receipts().get(id);
        if (!current || !receipt) return;
        setMerchant(receipt.merchant);
        setAmount(toAmountText(receipt.cents));
        setDate(formatDate(receipt.date));
        setCategory(receipt.category);
      } else if (params.merchant) {
        const learned = await session.receipts().lastCategoryFor(params.merchant);
        if (current && learned) setCategory(learned);
      }
    }
    load().catch(() => current && setError('Die Quittung konnte nicht geladen werden.'));
    return () => {
      current = false;
    };
  }, [id, params.merchant, session]);

  const cents = parseEuro(amount);
  const isoDate = parseDate(date);
  const validAmount = cents !== null && cents > 0;

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      router.back();
    } catch {
      setError(message);
      setBusy(false);
    }
  }

  function save() {
    setSubmitted(true);
    const name = merchant.trim();
    if (name === '' || !validAmount || !isoDate || !category || busy) return;
    const receipt = { merchant: name, cents, date: isoDate, category };
    void run(
      () => (id === null ? session.receipts().add(receipt) : session.receipts().update({ id, ...receipt })),
      'Die Quittung wurde nicht gespeichert. Versuche es erneut.',
    );
  }

  return (
    <FormScreen>
      {scanned && (
        <AppText color="textMuted">
          Prüfe kurz, ob alles stimmt. Was nicht sicher erkannt wurde, ist leer.
        </AppText>
      )}
      <TextField
        label="Händler"
        maxLength={80}
        value={merchant}
        onChangeText={setMerchant}
        error={submitted && merchant.trim() === '' ? 'Trage ein, wo du bezahlt hast.' : undefined}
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
      <AppText variant="bodyStrong">Kategorie</AppText>
      <CategoryPicker selected={category} onSelect={setCategory} />
      {submitted && !category && (
        <AppText variant="caption" color="expense">
          Wähle eine Kategorie. Beim nächsten Einkauf dort merkt FinanzPilot sie sich.
        </AppText>
      )}
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {id !== null && (
        <Button
          label={confirming ? 'Ja, Quittung löschen' : 'Quittung löschen'}
          variant={confirming ? 'danger' : 'ghost'}
          disabled={busy}
          onPress={() =>
            confirming
              ? void run(() => session.receipts().remove(id), 'Die Quittung wurde nicht gelöscht.')
              : setConfirming(true)
          }
        />
      )}
    </FormScreen>
  );
}
