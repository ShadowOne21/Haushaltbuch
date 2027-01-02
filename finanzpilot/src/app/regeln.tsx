import { useState } from 'react';

import { CategoryPicker } from '@/bookkeeping/category-picker';
import { useAction } from '@/bookkeeping/use-action';
import { useAutomation } from '@/bookkeeping/use-automation';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { categoryLabel, type CategoryKind } from '@/domain/categories';
import { createCategorizer, findAssignable } from '@/domain/categorize';
import { normalizeText } from '@/domain/text';
import { useSession } from '@/session/session-provider';

export default function RulesScreen() {
  const { session } = useSession();
  const { automation, failed, reload } = useAutomation();
  const { busy, error, run } = useAction();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!automation) {
    return (
      <FormScreen>
        {failed && <AppText color="expense">Die Regeln konnten nicht geladen werden.</AppText>}
      </FormScreen>
    );
  }

  const { categories, rules, transactions } = automation;
  const assignable = findAssignable(transactions, createCategorizer(automation));
  const pattern = normalizeText(text);

  function save() {
    setSubmitted(true);
    if (pattern === '' || !categoryId) return;
    void run(async () => {
      await session.categoryRules().save({ pattern, categoryId });
      setText('');
      setCategoryId(null);
      setSubmitted(false);
      await reload();
    }, 'Die Regel wurde nicht gespeichert.');
  }

  return (
    <FormScreen>
      <AppText color="textMuted">
        Eigene Regeln gehen vor allem vor, was FinanzPilot von selbst vorschlägt. Bei mehreren passenden Regeln gilt
        die mit dem längeren Text.
      </AppText>
      {assignable.length > 0 && (
        <Card>
          <AppText variant="heading">Ohne Kategorie</AppText>
          <AppText>
            {assignable.length === 1
              ? 'Für eine Buchung ohne Kategorie gibt es inzwischen einen Vorschlag.'
              : `Für ${assignable.length} Buchungen ohne Kategorie gibt es inzwischen einen Vorschlag.`}
          </AppText>
          <Button
            label="Vorschläge übernehmen"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await session.transactions().fillCategories(assignable);
                await reload();
              }, 'Die Kategorien wurden nicht gespeichert.')
            }
          />
        </Card>
      )}
      {error && <AppText color="expense">{error}</AppText>}
      {rules.map((rule) => (
        <Card key={rule.id}>
          <AppText variant="bodyStrong">{rule.pattern}</AppText>
          <AppText color="textMuted">{categoryLabel(categories, rule.categoryId)}</AppText>
          <ConfirmButton
            label="Regel löschen"
            confirmLabel="Ja, Regel löschen"
            disabled={busy}
            onConfirm={() =>
              void run(async () => {
                await session.categoryRules().remove(rule.id);
                await reload();
              }, 'Die Regel wurde nicht gelöscht.')
            }
          />
        </Card>
      ))}
      <AppText variant="heading">Neue Regel</AppText>
      <TextField
        label="Text in der Buchung"
        placeholder="Zum Beispiel Netflix"
        maxLength={80}
        value={text}
        onChangeText={setText}
        error={submitted && pattern === '' ? 'Trage ein Wort ein, das in der Buchung steht.' : undefined}
      />
      <ChipPicker<CategoryKind>
        label="Gilt für"
        options={[
          { value: 'expense', label: 'Ausgaben' },
          { value: 'income', label: 'Einnahmen' },
        ]}
        selected={kind}
        onSelect={(next) => {
          setKind(next);
          setCategoryId(null);
        }}
      />
      <CategoryPicker categories={categories} kind={kind} selected={categoryId} onSelect={setCategoryId} />
      {submitted && !categoryId && (
        <AppText variant="caption" color="expense">
          Wähle eine Kategorie.
        </AppText>
      )}
      <Button label="Regel speichern" disabled={busy} onPress={save} />
    </FormScreen>
  );
}
