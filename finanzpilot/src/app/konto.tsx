import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { TransactionList } from '@/bookkeeping/transaction-list';
import { useLedger } from '@/bookkeeping/use-ledger';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { FormScreen } from '@/components/form-screen';
import { accountKinds, formatIban } from '@/domain/accounts';
import { today } from '@/domain/date';
import { balanceOf, effectOn } from '@/domain/transactions';

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { ledger, failed } = useLedger();
  const account = ledger?.accounts.find((item) => item.id === Number(id));

  if (!ledger || !account) {
    return (
      <FormScreen>
        {(failed || ledger) && <AppText color="expense">Das Konto konnte nicht geladen werden.</AppText>}
      </FormScreen>
    );
  }

  const transactions = ledger.transactions.filter((item) => effectOn(item, account.id) !== 0);
  const balance = balanceOf(account, transactions, today());
  const giro = ledger.accounts.find(({ kind, archived }) => kind === 'checking' && !archived);
  const accountId = String(account.id);

  return (
    <FormScreen>
      <Stack.Screen options={{ title: account.name }} />
      <Card>
        <AppText color="textMuted">
          {[accountKinds[account.kind].label, account.bankName].filter(Boolean).join(' · ')}
        </AppText>
        <Amount cents={balance} variant="title" color={balance < 0 ? 'expense' : 'text'} />
        {account.iban && (
          <AppText variant="caption" color="textMuted" selectable>
            {formatIban(account.iban)}
          </AppText>
        )}
      </Card>
      {!account.archived && (
        <>
          <Button
            label="Neue Buchung"
            onPress={() => router.push({ pathname: '/buchung', params: { accountId } })}
          />
          {account.kind === 'credit_card' && balance < 0 && giro && (
            <Button
              label="Zahlung der Abrechnung eintragen"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/buchung',
                  params: {
                    kind: 'transfer',
                    merchant: 'Kreditkartenabrechnung',
                    cents: String(-balance),
                    accountId: String(giro.id),
                    toAccountId: accountId,
                  },
                })
              }
            />
          )}
          <Button
            label="Umsätze importieren (CSV)"
            variant="secondary"
            onPress={() => router.push({ pathname: '/csv-import', params: { accountId } })}
          />
        </>
      )}
      <Button
        label="Konto bearbeiten"
        variant="ghost"
        onPress={() => router.push({ pathname: '/konto-bearbeiten', params: { id: accountId } })}
      />
      {transactions.length > 0 ? (
        <TransactionList transactions={transactions} ledger={ledger} accountId={account.id} />
      ) : (
        <AppText color="textMuted">Auf diesem Konto gibt es noch keine Buchung.</AppText>
      )}
    </FormScreen>
  );
}
