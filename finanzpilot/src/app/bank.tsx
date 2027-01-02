import { getStringAsync } from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { REDIRECT_URL, BankError, type ApiBank } from '@/bank/api';
import { finishConnection, listBanks, removeConnection, startConnection, syncBanks } from '@/bank/sync';
import { RENEW_DAYS } from '@/bookkeeping/activity';
import { useAction } from '@/bookkeeping/use-action';
import { useLoaded } from '@/bookkeeping/use-loaded';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { pickTextFile } from '@/csv/files';
import { formatIban } from '@/domain/accounts';
import { addDays, formatDate, today } from '@/domain/date';
import { signRs256 } from '@/security/crypto';
import type { Session } from '@/session/session';
import { useSession } from '@/session/session-provider';
import { spacing } from '@/theme/tokens';

const CONTROL_PANEL = 'https://enablebanking.com';
const MAX_RESULTS = 8;

async function loadBank(session: Session) {
  const bank = session.bank();
  return {
    hasAccess: (await bank.getAccess()) !== null,
    connections: await bank.listConnections(),
    bankAccounts: await bank.listAccounts(),
    accounts: (await session.accounts().list()).filter(({ archived }) => !archived),
    lastRun: await bank.lastRun(),
  };
}
type BankData = Awaited<ReturnType<typeof loadBank>>;

export default function BankScreen() {
  const { data, failed, reload } = useLoaded(loadBank);
  return (
    <FormScreen>
      <AppText color="textMuted">
        FinanzPilot kann Umsätze und Kontostände bei deiner Bank abrufen, zum Beispiel bei der Commerzbank. Das geht
        über Enable Banking, einen zugelassenen Dienst aus Finnland. Er sieht dabei deine Umsätze. Dein Passwort gibst
        du nur auf der Seite deiner Bank ein.
      </AppText>
      {failed && <AppText color="expense">Die Bankverbindung konnte nicht geladen werden.</AppText>}
      {data && !data.hasAccess && <AccessForm onSaved={reload} />}
      {data?.hasAccess && <Connections data={data} onChanged={reload} />}
    </FormScreen>
  );
}

function AccessForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { session } = useSession();
  const { busy, error, setError, run } = useAction();
  const [appId, setAppId] = useState('');
  const validId = /^[0-9a-f-]{36}$/i.test(appId.trim());

  function pickKey() {
    void run(async () => {
      const content = await session.duringSystemDialog(pickTextFile);
      if (content === null) return;
      const privateKey = content.trim();
      if (!/^-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]+-----END (RSA )?PRIVATE KEY-----$/.test(privateKey)) {
        setError('In dieser Datei steht kein privater Schlüssel. Wähle die PEM-Datei von Enable Banking.');
        return;
      }
      await signRs256(privateKey, 'test');
      await session.bank().saveAccess({ appId: appId.trim(), privateKey });
      await onSaved();
    }, 'Mit diesem Schlüssel lässt sich nicht unterschreiben. Prüfe die Datei.');
  }

  return (
    <>
      <Card>
        <AppText variant="heading">Einmalig einrichten</AppText>
        <AppText>1. Lege bei Enable Banking ein Konto an und dort unter „API applications“ eine Anwendung mit „Production“.</AppText>
        <AppText>2. Trage als Redirect URL genau diese Adresse ein:</AppText>
        <AppText variant="bodyStrong" selectable>
          {REDIRECT_URL}
        </AppText>
        <AppText>3. Speichere die Schlüsseldatei (PEM) auf diesem Gerät.</AppText>
        <AppText>4. Verknüpfe dort über „Link accounts“ deine eigenen Konten, damit die Anwendung aktiv wird.</AppText>
        <Button
          label="Enable Banking öffnen"
          variant="secondary"
          onPress={() => void run(() => Linking.openURL(CONTROL_PANEL).then(() => {}), 'Die Seite ließ sich nicht öffnen.')}
        />
      </Card>
      <TextField
        label="Anwendungs-ID"
        placeholder="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        maxLength={40}
        value={appId}
        onChangeText={setAppId}
      />
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Schlüsseldatei auswählen" disabled={busy || !validId} onPress={pickKey} />
      <AppText variant="caption" color="textMuted">
        Der Schlüssel liegt danach verschlüsselt in der Datenbank von FinanzPilot und kommt nicht ins Backup. Lösche die
        Datei anschließend aus deinen Downloads.
      </AppText>
    </>
  );
}

const lastRunText = ({ startedAt, added, problem }: NonNullable<BankData['lastRun']>) => {
  const time = new Date(startedAt);
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return `Letzter Abruf am ${formatDate(today(time))} um ${clock} Uhr: ${problem ?? (added === 0 ? 'nichts Neues' : `${added} neu`)}`;
};

function Connections({ data, onChanged }: { data: BankData; onChanged: () => Promise<void> }) {
  const { session } = useSession();
  const { busy, error, setError, run } = useAction();
  const [banks, setBanks] = useState<ApiBank[] | null>(null);
  const [search, setSearch] = useState('');
  const [address, setAddress] = useState('');
  const { connections, bankAccounts, accounts, lastRun } = data;
  const waiting = connections.some(({ authState }) => authState !== null);
  const linked = bankAccounts.some(({ accountId }) => accountId !== null);

  /** Zeigt die genaue Meldung, wenn die Bank oder Enable Banking ablehnt. */
  const attempt = (task: () => Promise<void>) =>
    void run(async () => {
      try {
        await task();
      } catch (reason) {
        if (!(reason instanceof BankError)) throw reason;
        setError(reason.message);
      }
    }, 'Das hat nicht geklappt. Versuche es erneut.');

  async function connect(bank: ApiBank) {
    const url = await startConnection(session, bank);
    setBanks(null);
    await onChanged();
    await Linking.openURL(url);
  }

  const query = search.trim().toLowerCase();
  const found = banks?.filter(({ name }) => name.toLowerCase().includes(query)) ?? [];

  return (
    <>
      {waiting && (
        <Card>
          <AppText variant="heading">Freigabe abschließen</AppText>
          <AppText>
            Nach der Freigabe bei deiner Bank zeigt der Browser eine Seite, die nicht lädt. Das ist richtig so. Kopiere
            die Adresse aus der Adresszeile und füge sie hier ein.
          </AppText>
          <TextField label="Adresse" placeholder={`${REDIRECT_URL}?code=…`} value={address} onChangeText={setAddress} />
          <Button
            label="Aus der Zwischenablage einfügen"
            variant="secondary"
            onPress={() => attempt(async () => setAddress(await getStringAsync()))}
          />
          <Button
            label="Freigabe übernehmen"
            disabled={busy || address.trim() === ''}
            onPress={() =>
              attempt(async () => {
                if (!(await finishConnection(session, address))) {
                  setError('Diese Adresse gehört nicht zu der Freigabe. Kopiere sie vollständig aus dem Browser.');
                  return;
                }
                setAddress('');
                await onChanged();
              })
            }
          />
        </Card>
      )}
      {error && <AppText color="expense">{error}</AppText>}

      {connections
        .filter(({ sessionId }) => sessionId !== null)
        .map(({ id, bankName, country, validUntil }) => (
          <Card key={id}>
            <AppText variant="heading">{bankName}</AppText>
            <AppText color={validUntil <= addDays(today(), RENEW_DAYS) ? 'expense' : 'textMuted'}>
              {validUntil < today() ? 'Freigabe abgelaufen am' : 'Freigabe gilt bis'} {formatDate(validUntil)}
            </AppText>
            {bankAccounts
              .filter(({ connectionId }) => connectionId === id)
              .map(({ hash, name, iban, currency, accountId }) => (
                <View key={hash} style={styles.account}>
                  <AppText variant="bodyStrong">{iban ? `${name}, ${formatIban(iban)}` : name}</AppText>
                  {currency === 'EUR' ? (
                    <ChipPicker<number | null>
                      label="Gehört zu"
                      options={[
                        { value: null, label: 'Nicht abrufen' },
                        ...accounts
                          .filter((account) =>
                            bankAccounts.every((item) => item.hash === hash || item.accountId !== account.id),
                          )
                          .map((account) => ({ value: account.id, label: account.name })),
                      ]}
                      selected={accountId}
                      onSelect={(next) =>
                        attempt(async () => {
                          await session.bank().linkAccount(hash, next);
                          await onChanged();
                        })
                      }
                    />
                  ) : (
                    <AppText color="textMuted">FinanzPilot kann nur Konten in Euro abrufen.</AppText>
                  )}
                </View>
              ))}
            <Button
              label="Freigabe erneuern"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                attempt(async () => {
                  const bank = (await listBanks(session)).find((item) => item.name === bankName && item.country === country);
                  if (bank) await connect(bank);
                  else setError('Enable Banking bietet diese Bank nicht mehr an.');
                })
              }
            />
            <ConfirmButton
              label="Bank entfernen"
              confirmLabel="Ja, entfernen. Die Buchungen bleiben"
              disabled={busy}
              onConfirm={() =>
                attempt(async () => {
                  await removeConnection(session, id);
                  await onChanged();
                })
              }
            />
          </Card>
        ))}

      {linked && (
        <Button
          label={busy ? 'Bitte warten …' : 'Jetzt abrufen'}
          disabled={busy}
          onPress={() =>
            attempt(async () => {
              await syncBanks(session);
              await onChanged();
            })
          }
        />
      )}
      {lastRun && (
        <AppText variant="caption" color={lastRun.problem ? 'expense' : 'textMuted'}>
          {lastRunText(lastRun)}
        </AppText>
      )}

      {banks ? (
        <>
          <TextField label="Bank suchen" placeholder="Commerzbank" value={search} onChangeText={setSearch} />
          {found.slice(0, MAX_RESULTS).map((bank) => (
            <Button
              key={`${bank.country}|${bank.name}`}
              label={bank.name}
              variant="secondary"
              disabled={busy}
              onPress={() => attempt(() => connect(bank))}
            />
          ))}
          {found.length === 0 && <AppText>Diese Bank gibt es dort nicht.</AppText>}
          {found.length > MAX_RESULTS && (
            <AppText color="textMuted">Und {found.length - MAX_RESULTS} weitere. Gib mehr vom Namen ein.</AppText>
          )}
        </>
      ) : (
        <Button
          label="Bank hinzufügen"
          variant={connections.length > 0 ? 'secondary' : 'primary'}
          disabled={busy}
          onPress={() => attempt(async () => setBanks(await listBanks(session)))}
        />
      )}
      <AppText variant="caption" color="textMuted">
        Nach dem Entsperren ruft FinanzPilot höchstens alle sechs Stunden neue Umsätze ab, weil viele Banken nur wenige
        Abrufe am Tag erlauben.
      </AppText>
      <ConfirmButton
        label="Zugang zu Enable Banking löschen"
        confirmLabel="Ja, Zugang und Verbindungen löschen"
        disabled={busy}
        onConfirm={() =>
          attempt(async () => {
            for (const { id } of connections) await removeConnection(session, id);
            await session.bank().removeAll();
            await onChanged();
          })
        }
      />
    </>
  );
}

const styles = StyleSheet.create({ account: { gap: spacing.sm, paddingVertical: spacing.sm } });
