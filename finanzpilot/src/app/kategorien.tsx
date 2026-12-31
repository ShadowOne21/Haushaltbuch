import { useState } from 'react';

import { useAction } from '@/bookkeeping/use-action';
import { useLedger } from '@/bookkeeping/use-ledger';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { categoryIcon, categoryLabel, type Category, type CategoryKind } from '@/domain/categories';
import { useSession } from '@/session/session-provider';

export default function CategoriesScreen() {
  const { session } = useSession();
  const { ledger, failed, reload } = useLedger();
  const { busy, error, setError, run } = useAction();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');

  const categories = ledger?.categories ?? [];
  const main = categories.filter((item) => item.kind === kind && !item.parentId);
  const selected = main.find(({ id }) => id === selectedId) ?? null;
  const children = categories.filter(({ parentId }) => selected && parentId === selected.id);

  function add() {
    const trimmed = name.trim();
    const siblings = selected ? children : main;
    if (trimmed === '') return setError('Gib der Kategorie einen Namen.');
    if (siblings.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError('Diese Kategorie gibt es schon.');
    }
    void run(async () => {
      await session.categories().add({ name: trimmed, kind, parentId: selected?.id ?? null });
      setName('');
      await reload();
    }, 'Die Kategorie wurde nicht gespeichert.');
  }

  return (
    <FormScreen>
      {failed && <AppText color="expense">Die Kategorien konnten nicht geladen werden.</AppText>}
      <ChipPicker<CategoryKind>
        label="Für"
        options={[
          { value: 'expense', label: 'Ausgaben' },
          { value: 'income', label: 'Einnahmen' },
        ]}
        selected={kind}
        onSelect={(next) => {
          setKind(next);
          setSelectedId(null);
        }}
      />
      <ChipPicker<string | null>
        label="Hauptkategorie"
        options={[
          { value: null, label: 'Keine' },
          ...main.map((item) => ({ value: item.id, label: item.name, icon: categoryIcon(item) })),
        ]}
        selected={selected?.id ?? null}
        onSelect={setSelectedId}
      />
      <TextField
        label={selected ? `Neue Unterkategorie von ${selected.name}` : 'Neue Hauptkategorie'}
        placeholder={selected ? 'Zum Beispiel Benzin' : 'Zum Beispiel Haustier'}
        maxLength={40}
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(undefined);
        }}
        error={error}
      />
      <Button label="Hinzufügen" disabled={busy || !ledger} onPress={add} />
      {[...(selected && !selected.builtIn ? [selected] : []), ...children].map((category) => (
        <EditCategory
          key={category.id}
          category={category}
          label={categoryLabel(categories, category.id)}
          onChanged={reload}
        />
      ))}
      {!selected && (
        <AppText color="textMuted">
          Wähle eine Hauptkategorie, um Unterkategorien anzulegen oder eigene Kategorien zu ändern.
        </AppText>
      )}
    </FormScreen>
  );
}

function EditCategory({
  category,
  label,
  onChanged,
}: {
  category: Category;
  label: string;
  onChanged: () => Promise<void>;
}) {
  const { session } = useSession();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(category.name);
  const trimmed = name.trim();
  return (
    <Card>
      <TextField label={label} maxLength={40} value={name} onChangeText={setName} error={error} />
      {trimmed !== category.name && (
        <Button
          label="Umbenennen"
          variant="secondary"
          disabled={busy || trimmed === ''}
          onPress={() =>
            void run(async () => {
              await session.categories().rename(category.id, trimmed);
              await onChanged();
            }, 'Die Kategorie wurde nicht umbenannt.')
          }
        />
      )}
      <ConfirmButton
        label="Löschen"
        confirmLabel={
          category.parentId ? 'Ja, löschen. Buchungen behalten die Hauptkategorie' : 'Ja, löschen. Buchungen sind dann neu zu prüfen'
        }
        disabled={busy}
        onConfirm={() =>
          void run(async () => {
            await session.categories().remove(category);
            await onChanged();
          }, 'Die Kategorie wurde nicht gelöscht.')
        }
      />
    </Card>
  );
}
