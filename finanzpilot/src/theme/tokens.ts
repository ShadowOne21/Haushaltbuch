/** Farben, Abstände und Schriftgrößen. Bildschirme verwenden nur diese Werte. */

const light = {
  background: '#F3F6F4',
  surface: '#FFFFFF',
  text: '#172A22',
  textMuted: '#56655E',
  border: '#DFE8E0',
  primary: '#205842',
  onPrimary: '#FFFFFF',
  primarySoft: '#E8F2E9',
  income: '#20704A',
  expense: '#B23C36',
  hero: '#123D2F',
  onHero: '#FFFFFF',
  onHeroMuted: '#B9D6C8',
  heroAccent: '#1C5141',
  /** Balken in Diagrammen, auch bei Farbfehlsichtigkeit unterscheidbar. */
  chartIncome: '#1F7A55',
  chartExpense: '#D9822B',
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  background: '#0E1714',
  surface: '#18241F',
  text: '#EAF2ED',
  textMuted: '#A3B3AA',
  border: '#2A3A33',
  primary: '#8FD3B0',
  onPrimary: '#0E2A1F',
  primarySoft: '#21382E',
  income: '#7FD1A3',
  expense: '#F2938C',
  hero: '#17402F',
  onHero: '#F2FAF5',
  onHeroMuted: '#B3D2C2',
  heroAccent: '#20523E',
  chartIncome: '#3FA37A',
  chartExpense: '#D9822B',
};

export const colors = { light, dark };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { md: 14, lg: 20, xl: 28, full: 999 };

export const typography = {
  display: { fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -1 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} as const;

/** Kleinste Kantenlänge für alles, was sich antippen lässt. */
export const minTouchSize = 48;

export const maxContentWidth = 720;
