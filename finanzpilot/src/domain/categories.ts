import type { IconName } from '@/components/icon';

type Category = { label: string; icon: IconName };

/** Die Schlüssel stehen in der Datenbank und dürfen sich nicht ändern. */
export const expenseCategories = {
  groceries: { label: 'Lebensmittel', icon: { ios: 'cart', android: 'shopping_cart' } },
  housing: { label: 'Wohnen und Miete', icon: { ios: 'house', android: 'home' } },
  energy: { label: 'Strom und Energie', icon: { ios: 'bolt', android: 'bolt' } },
  internet: { label: 'Internet und Telefon', icon: { ios: 'wifi', android: 'wifi' } },
  mobility: { label: 'Mobilität und Tanken', icon: { ios: 'car', android: 'directions_car' } },
  leisure: { label: 'Restaurants und Freizeit', icon: { ios: 'fork.knife', android: 'restaurant' } },
  health: { label: 'Gesundheit', icon: { ios: 'cross.case', android: 'medical_services' } },
  insurance: { label: 'Versicherungen', icon: { ios: 'shield', android: 'shield' } },
  subscriptions: {
    label: 'Abonnements',
    icon: { ios: 'arrow.triangle.2.circlepath', android: 'autorenew' },
  },
  shopping: { label: 'Shopping', icon: { ios: 'bag', android: 'shopping_bag' } },
  education: { label: 'Bildung', icon: { ios: 'book', android: 'school' } },
  other: { label: 'Sonstige Ausgaben', icon: { ios: 'tag', android: 'sell' } },
} as const satisfies Record<string, Category>;

export type CategoryKey = keyof typeof expenseCategories;

export const categoryKeys = Object.keys(expenseCategories) as CategoryKey[];

export function isCategoryKey(value: unknown): value is CategoryKey {
  return typeof value === 'string' && Object.hasOwn(expenseCategories, value);
}
