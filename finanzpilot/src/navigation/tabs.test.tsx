import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { tabs } from './tabs';

describe('Navigation', () => {
  it('hat höchstens fünf Tabs', () => {
    expect(tabs.length).toBeLessThanOrEqual(5);
  });

  it.each(tabs)('öffnet $href mit der Überschrift $label', async ({ href, label }) => {
    await renderRouter('./src/app', { initialUrl: href });
    expect(screen.getByRole('header', { name: label })).toBeTruthy();
  });

  it('öffnet die Einstellungen aus der Übersicht', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    const [settingsButton] = screen.getAllByRole('button', { name: 'Einstellungen' });
    await fireEvent.press(settingsButton);
    expect(screen.getByText('Über die App')).toBeTruthy();
  });

  it('zeigt bei unbekannten Adressen eine Hinweisseite', async () => {
    await renderRouter('./src/app', { initialUrl: '/gibt-es-nicht' });
    expect(screen.getByText('Seite nicht gefunden')).toBeTruthy();
  });
});
