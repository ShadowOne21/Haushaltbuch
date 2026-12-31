import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { deleteDatabase } from '@/database/driver';
import { formatDate, today } from '@/domain/date';
import { secureStorage } from '@/security/secure-storage';
import { createVault } from '@/security/vault';

import { tabs } from './tabs';

const PASSWORD = 'korrekt pferd batterie';

async function open(url: string) {
  await renderRouter('./src/app', { initialUrl: url });
}

async function setUp() {
  await fireEvent.changeText(await screen.findByLabelText('Neues Passwort'), PASSWORD);
  await fireEvent.changeText(screen.getByLabelText('Passwort wiederholen'), PASSWORD);
  await fireEvent.press(screen.getByRole('button', { name: 'Passwort festlegen' }));
  await screen.findByText('Verfügbares Vermögen');
}

async function openSettings() {
  const [settingsButton] = screen.getAllByRole('button', { name: 'Einstellungen' });
  await fireEvent.press(settingsButton);
}

async function unlockWith(password: string) {
  await fireEvent.changeText(await screen.findByLabelText('Master-Passwort'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Entsperren' }));
}

beforeEach(async () => {
  await deleteDatabase();
  await createVault(secureStorage).destroy();
});

describe('Zugang', () => {
  it.each(['/', '/konten', '/einstellungen', '/passwort-aendern'])(
    'zeigt ohne Passwort auch unter %s nur das Einrichten',
    async (url) => {
      await open(url);
      expect(await screen.findByText('Willkommen bei FinanzPilot')).toBeTruthy();
      expect(screen.queryByText('Verfügbares Vermögen')).toBeNull();
    },
  );

  it('nimmt nur ein ausreichend langes, gleich wiederholtes Passwort an', async () => {
    await open('/');
    const field = await screen.findByLabelText('Neues Passwort');
    await fireEvent.changeText(field, 'kurz');
    await fireEvent.press(screen.getByRole('button', { name: 'Passwort festlegen' }));
    expect(screen.getByText('Das Passwort braucht mindestens 10 Zeichen.')).toBeTruthy();
    await fireEvent.changeText(field, PASSWORD);
    expect(screen.getByText('Die Passwörter stimmen nicht überein.')).toBeTruthy();
  });

  it('sperrt und öffnet nur mit dem richtigen Passwort', async () => {
    await open('/');
    await setUp();
    await openSettings();
    await fireEvent.press(await screen.findByRole('button', { name: 'Jetzt sperren' }));

    await unlockWith('falsches passwort');
    expect(await screen.findByText('Das Passwort ist falsch.')).toBeTruthy();
    expect(screen.queryByText('Verfügbares Vermögen')).toBeNull();

    await unlockWith(PASSWORD);
    expect(await screen.findByText('Verfügbares Vermögen')).toBeTruthy();
  });

  it('löscht vergessene Daten erst nach einer zweiten Bestätigung', async () => {
    await open('/');
    await setUp();
    await openSettings();
    await fireEvent.press(await screen.findByRole('button', { name: 'Jetzt sperren' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Passwort vergessen?' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Alle Daten löschen' }));
    expect(screen.queryByText('Willkommen bei FinanzPilot')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Ja, alles unwiderruflich löschen' }),
    );
    expect(await screen.findByText('Willkommen bei FinanzPilot')).toBeTruthy();
  });
});

describe('Navigation', () => {
  it('hat höchstens fünf Tabs', () => {
    expect(tabs.length).toBeLessThanOrEqual(5);
  });

  it('enthält alle Bereiche und die Einstellungen', async () => {
    await open('/');
    await setUp();
    await openSettings();
    await waitFor(() => expect(screen.getByText('Über die App')).toBeTruthy());
    for (const { label } of tabs) {
      expect(
        screen.getAllByRole('header', { name: label, includeHiddenElements: true }).length,
      ).toBeGreaterThan(0);
    }
  });
});

describe('Assistent', () => {
  it('beantwortet eine Frage und vergisst den Chat beim Sperren', async () => {
    await open('/');
    await setUp();
    await fireEvent.press(screen.getByRole('button', { name: /Frag den Assistenten/ }));
    await fireEvent.changeText(await screen.findByLabelText('Deine Frage'), '10 % von 2.500 €');
    await fireEvent.press(screen.getByRole('button', { name: 'Senden' }));
    expect(await screen.findByText(/250,00/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Zurück' }));
    await openSettings();
    await fireEvent.press(await screen.findByRole('button', { name: 'Jetzt sperren' }));
    await unlockWith(PASSWORD);
    await fireEvent.press(await screen.findByRole('button', { name: /Frag den Assistenten/ }));
    expect(await screen.findByLabelText('Deine Frage')).toBeTruthy();
    expect(screen.queryByText(/250,00/)).toBeNull();
  });
});

describe('Quittungen', () => {
  it('speichert nach der Prüfung und zeigt die Ausgabe an', async () => {
    await open('/');
    await setUp();
    await act(async () =>
      router.push({ pathname: '/quittung', params: { scanned: '1', merchant: 'REWE', category: 'groceries' } }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Speichern' }));
    expect(screen.getByText('Trage den Betrag ein, zum Beispiel 42,80.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Betrag in Euro'), '42,80');
    await fireEvent.changeText(screen.getByLabelText('Datum'), formatDate(today()));
    await fireEvent.press(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('42,80\u00A0€')).toBeTruthy();
  });
});
