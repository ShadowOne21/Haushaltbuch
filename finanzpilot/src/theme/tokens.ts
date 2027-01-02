/** Farben, Abstände und Schriftgrößen. Bildschirme verwenden nur diese Werte. */

const light = {
  background: '#F4F7F5',
  surface: '#FFFFFF',
  text: '#172A22',
  textMuted: '#56655E',
  border: '#DFE8E0',
  primary: '#205842',
  onPrimary: '#FFFFFF',
  primarySoft: '#E8F2E9',
  income: '#20704A',
  expense: '#B23C36',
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
};

export const colors = { light, dark };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { md: 12, lg: 16 };

export const typography = {
  display: { fontSize: 36, lineHeight: 44, fontWeight: '700' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} as const;

/** Kleinste Kantenlänge für alles, was sich antippen lässt. */
export const minTouchSize = 48;

export const maxContentWidth = 720;
