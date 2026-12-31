import type { IconName } from '@/components/icon';

type TabDefinition = {
  /** Dateiname unter src/app/(tabs) */
  name: string;
  href: '/' | '/buchungen' | '/konten' | '/planung' | '/assistent';
  label: string;
  icon: IconName;
};

/** Höchstens fünf Einträge, mehr zeigt iOS nicht direkt in der Tableiste an. */
export const tabs: TabDefinition[] = [
  { name: 'index', href: '/', label: 'Übersicht', icon: { ios: 'house', android: 'home' } },
  {
    name: 'buchungen',
    href: '/buchungen',
    label: 'Buchungen',
    icon: { ios: 'list.bullet', android: 'receipt_long' },
  },
  {
    name: 'konten',
    href: '/konten',
    label: 'Konten',
    icon: { ios: 'creditcard', android: 'account_balance_wallet' },
  },
  { name: 'planung', href: '/planung', label: 'Planung', icon: { ios: 'target', android: 'savings' } },
  {
    name: 'assistent',
    href: '/assistent',
    label: 'Assistent',
    icon: { ios: 'bubble.left.and.bubble.right', android: 'forum' },
  },
];
