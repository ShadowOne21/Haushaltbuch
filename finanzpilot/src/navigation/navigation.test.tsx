import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { pickCsvFile } from '@/csv/files';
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
      router.push({ pathname: '/buchung', params: { scanned: '1', merchant: 'REWE', category: 'groceries' } }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Speichern' }));
    expect(screen.getByText('Trage den Betrag ein, zum Beispiel 42,80.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Betrag in Euro'), '42,80');
    await fireEvent.changeText(screen.getByLabelText('Datum'), formatDate(today()));
    await fireEvent.press(screen.getByRole('button', { name: 'Speichern' }));
    expect((await screen.findAllByText('−42,80\u00A0€')).length).toBeGreaterThan(0);
  });
});

describe('Haushaltsbuch', () => {
  const press = async (name: string | RegExp) =>
    fireEvent.press(await screen.findByRole('button', { name }));
  const type = async (label: string, text: string) =>
    fireEvent.changeText(await screen.findByLabelText(label), text);

  async function addAccount(name: string, balance: string, kind = 'Girokonto') {
    await act(async () => router.push('/konto-bearbeiten'));
    await fireEvent.press(await screen.findByRole('radio', { name: kind }));
    await type('Name', name);
    await type('Aktueller Kontostand in Euro', balance);
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Aktueller Kontostand in Euro')).toBeNull());
  }

  it('bucht zwischen eigenen Konten um, ohne dass es als Ausgabe zählt', async () => {
    await open('/');
    await setUp();
    await addAccount('Giro', '1.000,00');
    await addAccount('Tagesgeld', '500,00', 'Tagesgeld');
    expect(await screen.findByText('1.500,00\u00A0€')).toBeTruthy();

    await act(async () => router.push('/buchung'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Umbuchung' }));
    await type('Beschreibung', 'Sparen');
    await type('Betrag in Euro', '200');
    await press('Speichern');
    expect(screen.getByText('Wähle zwei verschiedene Konten.')).toBeTruthy();
    const to = screen.getAllByRole('radio', { name: 'Tagesgeld' });
    await fireEvent.press(to[to.length - 1]);
    await press('Speichern');

    expect(await screen.findByText(/Giro nach Tagesgeld/)).toBeTruthy();
    expect(screen.getByText('1.500,00\u00A0€')).toBeTruthy();
    // Einnahmen und Ausgaben der Karte oben, erwartete Ausgaben und Rest des Monats darunter.
    expect(screen.getAllByText('0,00\u00A0€')).toHaveLength(4);
  });

  it('importiert eine Bankdatei nach der Vorschau und überspringt sie beim zweiten Mal', async () => {
    const text =
      'Buchungstag;Empfänger;Verwendungszweck;Betrag\n30.12.2026;REWE;x;-42,80\n29.12.2026;Unbekannt;y;-10,00';
    jest.mocked(pickCsvFile).mockResolvedValue(new TextEncoder().encode(text));
    await open('/');
    await setUp();
    await addAccount('Giro', '1.000,00');
    await act(async () => router.push({ pathname: '/csv-import', params: { accountId: '1' } }));
    await press('Datei auswählen');
    expect(await screen.findByText('2 neu')).toBeTruthy();
    expect(screen.getByLabelText('Kontostand laut Bank nach diesem Import')).toHaveProp('value', '1000,00');
    await type('Kontostand laut Bank nach diesem Import', '900,00');
    await press('Importieren');
    expect((await screen.findAllByText('900,00\u00A0€')).length).toBeGreaterThan(0);

    await act(async () => router.push({ pathname: '/csv-import', params: { accountId: '1' } }));
    await press('Datei auswählen');
    expect(await screen.findByText('2 schon importiert, werden übersprungen')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Importieren' })).toBeNull();
  });

  it('legt eine Unterkategorie an und zeigt eine unlesbare Datei verständlich an', async () => {
    jest.mocked(pickCsvFile).mockResolvedValue(new TextEncoder().encode('Hallo'));
    await open('/');
    await setUp();
    await act(async () => router.push('/kategorien'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Mobilität und Tanken' }));
    await type('Neue Unterkategorie von Mobilität und Tanken', 'Benzin');
    await press('Hinzufügen');
    expect(await screen.findByLabelText('Mobilität und Tanken › Benzin')).toBeTruthy();

    await act(async () => router.back());
    await addAccount('Giro', '');
    await act(async () => router.push({ pathname: '/csv-import', params: { accountId: '1' } }));
    await press('Datei auswählen');
    expect(await screen.findByText(/fehlen Spalten für Datum und Betrag/)).toBeTruthy();
  });

  it('merkt sich eine Regel und ordnet ältere Buchungen mit ein', async () => {
    await open('/');
    await setUp();
    const book = async (name: string) => {
      await act(async () => router.push('/buchung'));
      await type('Beschreibung', name);
      await type('Betrag in Euro', '5');
    };
    await book('Kiosk Eck 12');
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Betrag in Euro')).toBeNull());
    await book('Kiosk Eck 34');
    await fireEvent.press(screen.getByRole('radio', { name: 'Lebensmittel' }));
    await fireEvent(screen.getByLabelText(/Regel merken: „kiosk eck“/), 'valueChange', true);
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Betrag in Euro')).toBeNull());
    expect((await screen.findAllByText(/Lebensmittel/)).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Kategorie prüfen/)).toBeNull();
  });

  it('plant eine wiederkehrende Zahlung und findet die Buchung dazu', async () => {
    await open('/');
    await setUp();
    await act(async () => router.push('/dauerzahlung'));
    await type('Name', 'Netflix');
    await type('Betrag in Euro', '12,99');
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    await act(async () => router.push({ pathname: '/dauerzahlung', params: { id: '1' } }));
    const [bookNow] = (await screen.findAllByRole('button', { name: 'Buchung eintragen' })).reverse();
    await fireEvent.press(bookNow);
    expect(await screen.findByLabelText('Beschreibung')).toHaveProp('value', 'Netflix');
    await type('Betrag in Euro', '15,99');
    await press('Speichern');
    expect(await screen.findByText('Betrag geändert')).toBeTruthy();
    await press('Neuen Betrag übernehmen');
    await waitFor(() => expect(screen.queryByText('Betrag geändert')).toBeNull());
    expect(screen.getByText(/Gebucht: 15,99/)).toBeTruthy();
  });

  it('warnt bei einem knappen Budget in Übersicht und Neuigkeiten, aber nur einmal', async () => {
    await open('/');
    await setUp();
    await act(async () => router.push('/budget'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Lebensmittel' }));
    await type('Höchstens in Euro', '100');
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Höchstens in Euro')).toBeNull());
    await act(async () =>
      router.push({ pathname: '/buchung', params: { merchant: 'REWE', category: 'groceries', cents: '12000' } }),
    );
    await press('Speichern');
    expect(await screen.findByText(/20,00 € über dem Budget/)).toBeTruthy();
    await press(/Eine Neuigkeit/);
    expect(await screen.findByText(/Budget überschritten: Lebensmittel/)).toBeTruthy();
    await act(async () => router.back());
    await waitFor(() => expect(screen.queryByText(/Neuigkeit/)).toBeNull());
  });

  it('führt vom Sparvorschlag über Prüfung und Bestätigung zur Umbuchung', async () => {
    await open('/');
    await setUp();
    await addAccount('Giro', '1.000,00');
    await addAccount('Tagesgeld', '0', 'Tagesgeld');
    await act(async () => router.push('/sparregel'));
    await type('Betrag in Euro', '150');
    await press('Speichern');
    await act(async () => router.push('/sparautomatik'));
    const toggle = await screen.findByLabelText('Eingeschaltet');
    expect(toggle).toHaveProp('value', false);
    await fireEvent(toggle, 'valueChange', true);
    await press(/150,00.*zur Seite legen/);
    await type('Betrag in Euro', '600');
    expect(screen.getByRole('button', { name: 'Bestätigen' })).toBeDisabled();
    await type('Betrag in Euro', '200');
    await press('Bestätigen');
    expect(await screen.findByText('200,00 €')).toBeTruthy();
    await press('Ich habe überwiesen');
    expect(await screen.findByText('Umbuchung eingetragen')).toBeTruthy();
  });

  it('zeigt die Jahresübersicht und wechselt in den Monat', async () => {
    await open('/');
    await setUp();
    await act(async () => router.push({ pathname: '/buchung', params: { merchant: 'REWE', cents: '4280' } }));
    await press('Speichern');
    await waitFor(() => expect(screen.queryByLabelText('Betrag in Euro')).toBeNull());
    await act(async () => router.push('/auswertung'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Jahr' }));
    await press(/Ausgaben 42,80/);
    expect(screen.getByRole('radio', { name: 'Monat' })).toBeChecked();
  });
});
