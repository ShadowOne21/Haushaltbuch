import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAction } from '@/bookkeeping/use-action';
import { useAutomation, type Automation } from '@/bookkeeping/use-automation';
import type { Ledger } from '@/bookkeeping/use-ledger';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { FormScreen } from '@/components/form-screen';
import { SwitchRow } from '@/components/setting-row';
import { TextField } from '@/components/text-field';
import { pickCsvFile } from '@/csv/files';
import {
  balanceAfter,
  counterpartChanges,
  isChosen,
  planImport,
  resolveEntries,
  suggestBalance,
  type PlannedEntry,
} from '@/csv/plan-import';
import { readStatement, StatementError, type Statement } from '@/csv/read-statement';
import type { ImportRecord } from '@/database/transactions-repository';
import type { Account } from '@/domain/accounts';
import { categoryLabel } from '@/domain/categories';
import { formatDate, today } from '@/domain/date';
import { parseEuro, toAmountText } from '@/domain/money';
import { effectOn, transactionKinds, transactionSources } from '@/domain/transactions';
import { useSession } from '@/session/session-provider';
import { maxContentWidth, spacing } from '@/theme/tokens';

type Picked = { statement: Statement; imports: ImportRecord[] };

export default function CsvImportScreen() {
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const { session } = useSession();
  const { automation: ledger, failed } = useAutomation();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const account = ledger?.accounts.find(({ id }) => id === Number(accountId));

  async function pick() {
    setBusy(true);
    setError(undefined);
    try {
      const bytes = await session.duringSystemDialog(pickCsvFile);
      if (bytes) {
        const statement = readStatement(bytes);
        setPicked({ statement, imports: await session.transactions().listImports() });
      }
    } catch (reason) {
      setError(reason instanceof StatementError ? reason.message : 'Die Datei konnte nicht gelesen werden.');
    }
    setBusy(false);
  }

  if (ledger && account && picked) {
    return <Preview ledger={ledger} account={account} picked={picked} onOtherFile={() => setPicked(null)} />;
  }
  return (
    <FormScreen>
      {(failed || (ledger && !account)) && (
        <AppText color="expense">Das Konto konnte nicht geladen werden.</AppText>
      )}
      {account && (
        <>
          <AppText variant="heading">Umsätze für {account.name}</AppText>
          <AppText color="textMuted">
            Lade in deinem Online-Banking die Umsätze dieses Kontos als CSV-Datei herunter und wähle sie hier aus.
            Du siehst zuerst eine Vorschau. Die Datei bleibt auf deinem Gerät.
          </AppText>
          {error && <AppText color="expense">{error}</AppText>}
          <Button label="Datei auswählen" disabled={busy} onPress={() => void pick()} />
          <AppText variant="caption" color="textMuted">
            Die CSV-Datei selbst ist unverschlüsselt. Lösche sie nach dem Import aus deinen Downloads.
          </AppText>
        </>
      )}
    </FormScreen>
  );
}

type PreviewProps = { ledger: Automation; account: Account; picked: Picked; onOtherFile: () => void };

function Preview({ ledger, account, picked: { statement, imports }, onOtherFile }: PreviewProps) {
  const { session } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { busy, error, run } = useAction();
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  /** null heißt: Es gilt der Vorschlag. */
  const [balanceText, setBalanceText] = useState<string | null>(null);

  const plan = useMemo(
    () => planImport({ account, statement, imports, ...ledger }),
    [account, imports, ledger, statement],
  );
  const { entries, suggested, computed } = useMemo(() => {
    const resolved = resolveEntries(plan.entries, choices);
    const after = balanceAfter(account, ledger.transactions, resolved, today());
    return {
      entries: resolved,
      computed: after,
      suggested: suggestBalance({
        account,
        statement,
        transactions: ledger.transactions,
        imports,
        computed: after,
        today: today(),
      }),
    };
  }, [account, choices, imports, ledger.transactions, plan.entries, statement]);

  const balance = balanceText === null ? suggested : parseEuro(balanceText);
  const count = (status: PlannedEntry['status']) => plan.entries.filter((entry) => entry.status === status).length;
  const facts = [
    [count('new'), 'neu'],
    [count('maybe-known'), 'vielleicht schon erfasst'],
    [count('transfer'), 'gehören zu vorhandenen Umbuchungen'],
    [plan.alreadyImported, 'schon importiert, werden übersprungen'],
    [statement.pending, 'vorgemerkt, werden übersprungen'],
    [statement.unreadable, 'nicht lesbar oder nicht in Euro, werden übersprungen'],
  ] as const;

  function save() {
    if (balance === null) return;
    void run(async () => {
      await session.transactions().applyImport(
        account.id,
        entries,
        [{ accountId: account.id, cents: balance - computed }, ...counterpartChanges(account, ledger, entries)],
        today(),
      );
      router.back();
    }, 'Der Import wurde nicht gespeichert. Es wurde nichts verändert.');
  }

  return (
    <FlatList
      data={plan.entries}
      keyExtractor={({ key }) => key}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}
      renderItem={({ item }) => (
        <EntryCard
          entry={item}
          account={account}
          ledger={ledger}
          chosen={isChosen(item, choices)}
          onChoose={(value) => setChoices(new Map(choices).set(item.key, value))}
        />
      )}
      ListHeaderComponent={
        <View style={styles.block}>
          <Card>
            <AppText variant="heading">Vorschau</AppText>
            {facts
              .filter(([number]) => number > 0)
              .map(([number, text]) => (
                <AppText key={text}>
                  {number} {text}
                </AppText>
              ))}
          </Card>
          {plan.wrongAccount && (
            <AppText color="expense">
              Diese Datei gehört laut IBAN zu einem anderen Konto als {account.name}. Prüfe, ob du die richtige
              Datei gewählt hast.
            </AppText>
          )}
          {plan.entries.length === 0 ? (
            <AppText>In dieser Datei steht nichts Neues.</AppText>
          ) : (
            <>
              <TextField
                label="Kontostand laut Bank nach diesem Import"
                keyboardType="numbers-and-punctuation"
                value={balanceText ?? toAmountText(suggested)}
                onChangeText={setBalanceText}
                error={balance === null ? 'Trage den Stand ein, zum Beispiel 1234,56.' : undefined}
              />
              <AppText variant="caption" color="textMuted">
                {statement.balance !== null && suggested === statement.balance
                  ? 'Dieser Stand steht in der Datei.'
                  : 'Vergleiche ihn mit deinem Online-Banking und ändere ihn, falls er abweicht.'}
              </AppText>
              {error && <AppText color="expense">{error}</AppText>}
              <Button
                label={plan.wrongAccount ? 'Trotzdem importieren' : 'Importieren'}
                variant={plan.wrongAccount ? 'danger' : 'primary'}
                disabled={busy || balance === null || entries.length === 0}
                onPress={save}
              />
            </>
          )}
          <Button label="Andere Datei wählen" variant="ghost" disabled={busy} onPress={onOtherFile} />
        </View>
      }
    />
  );
}

type EntryCardProps = {
  entry: PlannedEntry;
  account: Account;
  ledger: Ledger;
  chosen: boolean;
  onChoose: (value: boolean) => void;
};

function EntryCard({ entry: { status, transaction, asNew }, account, ledger, chosen, onChoose }: EntryCardProps) {
  const shown = status === 'maybe-known' && chosen && asNew ? asNew : transaction;
  const accountName = (id: number | null) => ledger.accounts.find((item) => item.id === id)?.name;
  const known = 'id' in transaction ? ledger.transactions.find(({ id }) => id === transaction.id) : undefined;
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.text}>
          <AppText variant="bodyStrong">{shown.description}</AppText>
          <AppText variant="caption" color="textMuted">
            {[
              formatDate(shown.date),
              transactionKinds[shown.kind],
              shown.kind === 'transfer'
                ? `${accountName(shown.accountId)} nach ${accountName(shown.toAccountId)}`
                : categoryLabel(ledger.categories, shown.categoryId),
            ].join(' · ')}
          </AppText>
        </View>
        <Amount cents={effectOn(shown, account.id)} signed />
      </View>
      {status !== 'new' && known && (
        <AppText variant="caption">
          {status === 'transfer' ? 'Wird verbunden mit' : 'Vielleicht schon erfasst'}: {known.description},{' '}
          {formatDate(known.date)} ({transactionSources[known.source]})
        </AppText>
      )}
      {status === 'new' && <SwitchRow label="Importieren" value={chosen} onChange={onChoose} />}
      {status === 'maybe-known' && (
        <SwitchRow label="Trotzdem als neue Buchung" value={chosen} onChange={onChoose} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  block: { gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  text: { flex: 1 },
});
