import { colors, type ThemeColors } from './tokens';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const pairs: [keyof ThemeColors, keyof ThemeColors][] = [
  ['text', 'background'],
  ['text', 'surface'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['primary', 'primarySoft'],
  ['onPrimary', 'primary'],
  ['income', 'surface'],
  ['expense', 'surface'],
  ['text', 'primarySoft'],
  ['onHero', 'hero'],
  ['onHeroMuted', 'hero'],
  ['onHero', 'heroAccent'],
  ['onHeroMuted', 'heroAccent'],
];

describe.each(['light', 'dark'] as const)('Farbschema %s', (scheme) => {
  it.each(pairs)('%s auf %s ist lesbar (WCAG AA)', (foreground, background) => {
    const palette = colors[scheme];
    expect(contrast(palette[foreground], palette[background])).toBeGreaterThanOrEqual(4.5);
  });
});
