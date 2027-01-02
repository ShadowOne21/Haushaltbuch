import { createMemoryStorage } from '@/security/memory-storage';
import { createVault } from '@/security/vault';

import { createTestDriver } from '../../jest/test-driver';
import { createSession } from './session';

const PASSWORD = 'korrekt pferd batterie';

function create() {
  const storage = createMemoryStorage({ biometrics: true });
  const driver = createTestDriver();
  const clock = { now: 1_000_000 };
  const now = () => clock.now;
  const open = () => createSession(createVault(storage, now), driver, now);
  return { storage, driver, clock, open };
}

async function unlocked() {
  const context = create();
  const session = context.open();
  await session.start();
  await session.setup(PASSWORD);
  return { ...context, session, status: () => session.getState().status };
}

describe('Start', () => {
  it('verlangt beim ersten Mal ein Passwort und ist danach gesperrt', async () => {
    const { open, session } = await unlocked();
    expect(session.getState()).toMatchObject({ status: 'unlocked', biometricsEnabled: false });

    const restarted = open();
    await restarted.start();
    expect(restarted.getState().status).toBe('locked');
    expect(await restarted.unlock('falsches passwort')).toEqual({ status: 'wrong-password' });
    expect(restarted.getState().status).toBe('locked');
    expect(await restarted.unlock(PASSWORD)).toBeNull();
    expect(restarted.getState().status).toBe('unlocked');
  });

  it('beginnt neu, wenn nur der Schlüsselbund eine Neuinstallation überlebt hat', async () => {
    const { open, driver } = await unlocked();
    await driver.deleteDatabase();
    const restarted = open();
    await restarted.start();
    expect(restarted.getState().status).toBe('setup');
  });

  it('löscht nichts von selbst, wenn der Schlüssel fehlt', async () => {
    const { open, storage, driver } = await unlocked();
    await storage.remove('vault');
    const restarted = open();
    await restarted.start();
    expect(restarted.getState().status).toBe('unrecoverable');
    expect(driver.databaseExists()).toBe(true);
  });

  it('bietet kein Einrichten an, wenn der Gerätespeicher nicht lesbar ist', async () => {
    const { open, storage } = await unlocked();
    storage.get = () => Promise.reject(new Error('Keystore nicht erreichbar'));
    const restarted = open();
    await restarted.start();
    expect(restarted.getState().status).toBe('error');
  });

  it('lässt sich nicht über vorhandene Daten hinweg einrichten', async () => {
    const { session } = await unlocked();
    await session.lock();
    await expect(session.setup('neues langes passwort')).rejects.toThrow();
    expect(await session.unlock(PASSWORD)).toBeNull();
  });
});

describe('Automatische Sperre', () => {
  it('sperrt erst nach der eingestellten Zeit', async () => {
    const { session, clock, status } = await unlocked();
    await session.enterBackground();
    clock.now += 59_000;
    await session.enterForeground();
    expect(status()).toBe('unlocked');

    await session.enterBackground();
    clock.now += 60_000;
    await session.enterForeground();
    expect(status()).toBe('locked');
  });

  it('sperrt auf Wunsch sofort und behält die Einstellung', async () => {
    const { session, status } = await unlocked();
    await session.setAutoLock(0);
    await session.enterBackground();
    expect(status()).toBe('locked');
    await session.unlock(PASSWORD);
    expect(session.getState()).toMatchObject({ status: 'unlocked', autoLock: 0 });
  });

  it('lässt für die Dateiauswahl eine Minute Zeit, auch bei "Sofort"', async () => {
    const { session, clock, status } = await unlocked();
    await session.setAutoLock(0);
    await session.duringSystemDialog(() => session.enterBackground());
    clock.now += 59_000;
    await session.enterForeground();
    expect(status()).toBe('unlocked');

    await session.duringSystemDialog(() => session.enterBackground());
    clock.now += 60_000;
    await session.enterForeground();
    expect(status()).toBe('locked');
  });

  it('sperrt, wenn die Uhr zurückgestellt wurde', async () => {
    const { session, clock, status } = await unlocked();
    await session.enterBackground();
    clock.now -= 1;
    await session.enterForeground();
    expect(status()).toBe('locked');
  });

  it('gibt nach dem Sperren keine Änderungen mehr frei', async () => {
    const { session } = await unlocked();
    await session.lock();
    await expect(session.setAutoLock(0)).rejects.toThrow('gesperrt');
    await expect(session.setBiometrics(true)).rejects.toThrow('gesperrt');
  });
});

describe('Biometrie und Löschen', () => {
  it('entsperrt mit Biometrie, auch nach einer Passwortänderung', async () => {
    const { session, status } = await unlocked();
    await session.setBiometrics(true);
    expect(await session.changePassword(PASSWORD, 'neues langes passwort')).toBe('unlocked');
    await session.lock();
    expect(session.getState()).toEqual({ status: 'locked', biometricsEnabled: true });
    expect(await session.unlockWithBiometrics()).toBe(true);
    expect(status()).toBe('unlocked');
  });

  it('löscht Datenbank und Schlüssel vollständig', async () => {
    const { session, storage, driver, status } = await unlocked();
    await session.setBiometrics(true);
    await session.reset();
    expect(status()).toBe('setup');
    expect(driver.databaseExists()).toBe(false);
    expect(await storage.get('vault')).toBeNull();
    expect(await storage.biometric.get()).toBeNull();
  });
});

describe('Schlüsselwechsel', () => {
  it('ersetzt den Schlüssel und behält Passwort, Daten und Biometrie', async () => {
    const { session, open, storage } = await unlocked();
    await session.setBiometrics(true);
    await session.goals().add({ name: 'Urlaub', targetCents: 1, savedCents: 0, accountId: null, targetDate: null });
    const before = await storage.biometric.get();
    expect(await session.rotateKey('falsches passwort')).toBe('wrong-password');
    expect(await storage.biometric.get()).toBe(before);

    expect(await session.rotateKey(PASSWORD)).toBe('unlocked');
    expect(await storage.biometric.get()).not.toBe(before);
    expect(await storage.get('vault-next')).toBeNull();
    const restarted = open();
    await restarted.start();
    expect(await restarted.unlock(PASSWORD)).toBeNull();
    expect(await restarted.goals().list()).toHaveLength(1);
    await restarted.lock();
    expect(await restarted.unlockWithBiometrics()).toBe(true);
  });

  it.each(['vor', 'nach'])('verliert nichts bei einem Absturz %s dem Umschlüsseln', async (moment) => {
    const { session, open, driver, storage } = await unlocked();
    const { changeKey } = driver;
    driver.changeKey = async (db, key) => {
      if (moment === 'nach') await changeKey(db, key);
      throw new Error('Absturz');
    };
    await expect(session.rotateKey(PASSWORD)).rejects.toThrow('Absturz');
    for (let round = 0; round < 2; round++) {
      const restarted = open();
      await restarted.start();
      expect(await restarted.unlock('falsches passwort')).toEqual({ status: 'wrong-password' });
      expect(await restarted.unlock(PASSWORD)).toBeNull();
      expect(await storage.get('vault-next')).toBeNull();
    }
  });
});
