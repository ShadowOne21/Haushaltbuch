import type { IconName } from '@/components/icon';

export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: string;
  parentId: string | null;
  kind: CategoryKind;
  name: string;
  /** Mitgelieferte Kategorien bleiben, damit die automatische Zuordnung sie immer findet. */
  builtIn: boolean;
};

/** Die Schlüssel stehen als feste Kategorien in der Datenbank und dürfen sich nicht ändern. */
const icons = {
  groceries: { ios: 'cart', android: 'shopping_cart' },
  housing: { ios: 'house', android: 'home' },
  energy: { ios: 'bolt', android: 'bolt' },
  internet: { ios: 'wifi', android: 'wifi' },
  mobility: { ios: 'car', android: 'directions_car' },
  leisure: { ios: 'fork.knife', android: 'restaurant' },
  health: { ios: 'cross.case', android: 'medical_services' },
  insurance: { ios: 'shield', android: 'shield' },
  subscriptions: { ios: 'arrow.triangle.2.circlepath', android: 'autorenew' },
  shopping: { ios: 'bag', android: 'shopping_bag' },
  education: { ios: 'book', android: 'school' },
  other: { ios: 'tag', android: 'sell' },
  salary: { ios: 'banknote', android: 'payments' },
  other_income: { ios: 'plus.circle', android: 'add_circle' },
} as const satisfies Record<string, IconName>;

export type BuiltInCategoryId = keyof typeof icons;

export const UNKNOWN_CATEGORY = 'Kategorie prüfen';

export function categoryIcon(category: Category | undefined): IconName {
  if (!category) return { ios: 'questionmark.circle', android: 'help' };
  const id = category.parentId ?? category.id;
  return Object.hasOwn(icons, id) ? icons[id as BuiltInCategoryId] : icons.other;
}

/** "Mobilität und Tanken › Benzin" */
export function categoryLabel(categories: Category[], id: string | null): string {
  const category = categories.find((item) => item.id === id);
  if (!category) return UNKNOWN_CATEGORY;
  const parent = categories.find((item) => item.id === category.parentId);
  return parent ? `${parent.name} › ${category.name}` : category.name;
}
