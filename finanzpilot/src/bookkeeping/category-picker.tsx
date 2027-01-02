import { ChipPicker } from '@/components/chip-picker';
import { categoryIcon, UNKNOWN_CATEGORY, type Category, type CategoryKind } from '@/domain/categories';

type CategoryPickerProps = {
  categories: Category[];
  kind: CategoryKind;
  selected: string | null;
  onSelect: (id: string | null) => void;
};

export function CategoryPicker({ categories, kind, selected, onSelect }: CategoryPickerProps) {
  const current = categories.find(({ id }) => id === selected);
  const mainId = current?.parentId ?? current?.id ?? null;
  const children = mainId === null ? [] : categories.filter(({ parentId }) => parentId === mainId);
  const toOption = (category: Category) => ({
    value: category.id as string | null,
    label: category.name,
    icon: categoryIcon(category),
  });
  return (
    <>
      <ChipPicker
        label="Kategorie"
        options={[
          { value: null, label: UNKNOWN_CATEGORY, icon: categoryIcon(undefined) },
          ...categories.filter((item) => item.kind === kind && !item.parentId).map(toOption),
        ]}
        selected={mainId}
        onSelect={onSelect}
      />
      {children.length > 0 && (
        <ChipPicker
          label="Unterkategorie"
          options={[{ value: mainId, label: 'Keine' }, ...children.map((item) => ({ value: item.id, label: item.name }))]}
          selected={selected}
          onSelect={onSelect}
        />
      )}
    </>
  );
}
