import { toHex } from './bytes';
import { createMemoryStorage } from './memory-storage';
import { createVault } from './vault';

const PASSWORD = 'korrekt pferd batterie';
const NEXT = 'ganz anderes passwort';

function setup() {
  const storage = createMemoryStorage({ biometrics: true });
  const clock = { now: 1_000_000 };
  return { storage, clock, vault: createVault(storage, () => clock.now) };
}

async function readRecord(storage: ReturnType<typeof createMemoryStorage>) {
  return JSON.parse((await storage.get('vault'))!);
}

async function fail(vault: ReturnType<typeof createVault>, times: number) {
  for (let i = 0; i < times; i++) {
    expect((await vault.unlock('falsches passwort')).status).toBe('wrong-password');
  }
}

describe('Schlüsselverwaltung', () => {
  it('gibt mit dem richtigen Passwort denselben Schlüssel zurück', async () => {
    const { vault } = setup();
    const key = await vault.create(PASSWORD);
    expect(key).toHaveLength(32);
    expect(await vault.unlock(PASSWORD)).toEqual({ status: 'unlocked', key });
  });

  it('lehnt ein falsches Passwort ab', async () => {
    const { vault } = setup();
    await vault.create(PASSWORD);
    expect(await vault.unlock(PASSWORD + ' ')).toEqual({ status: 'wrong-password' });
  });

  it('speichert weder Passwort noch Schlüssel im Klartext', async () => {
    const { vault, storage } = setup();
    const key = await vault.create(PASSWORD);
    const stored = (await storage.get('vault'))!;
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(toHex(new TextEncoder().encode(PASSWORD)));
    expect(stored).not.toContain(toHex(key));
    expect(await storage.biometric.get()).toBeNull();
  });

  it('verwendet Argon2id mit den Werten aus RFC 9106 und jedes Mal neuem Salz', async () => {
    const { vault, storage } = setup();
    await vault.create(PASSWORD);
    const first = await readRecord(storage);
    await vault.create(PASSWORD);
    const second = await readRecord(storage);
    expect(first.kdf).toMatchObject({
      name: 'argon2id',
      memoryKiB: 65536,
      passes: 3,
      parallelism: 4,
    });
    expect(second.kdf.salt).not.toBe(first.kdf.salt);
    expect(second.wrappedKey).not.toBe(first.wrappedKey);
  });

  it('bemerkt veränderte Daten', async () => {
    const { vault, storage } = setup();
    await vault.create(PASSWORD);
    const record = await readRecord(storage);

    const flipped = (record.wrappedKey[0] === '0' ? '1' : '0') + record.wrappedKey.slice(1);
    await storage.set('vault', JSON.stringify({ ...record, wrappedKey: flipped }));
    expect((await vault.unlock(PASSWORD)).status).toBe('wrong-password');

    const weaker = { ...record, kdf: { ...record.kdf, memoryKiB: 8 } };
    await storage.set('vault', JSON.stringify(weaker));
    await expect(vault.unlock(PASSWORD)).rejects.toThrow();
  });

  it('behandelt gleich aussehende Zeichen als gleiches Passwort', async () => {
    const { vault } = setup();
    await vault.create('Gr\u00FC\u00DFe aus K\u00F6ln');
    expect((await vault.unlock('Gru\u0308\u00DFe aus Ko\u0308ln')).status).toBe('unlocked');
  });

  it('verlangt eine Mindestlänge', async () => {
    const { vault } = setup();
    await expect(vault.create('123456789')).rejects.toThrow(RangeError);
    expect(await vault.exists()).toBe(false);
  });
});

describe('Passwort ändern', () => {
  it('behält den Datenbankschlüssel und sperrt das alte Passwort aus', async () => {
    const { vault } = setup();
    const key = await vault.create(PASSWORD);
    expect(await vault.changePassword(PASSWORD, NEXT)).toBe('unlocked');
    expect((await vault.unlock(PASSWORD)).status).toBe('wrong-password');
    expect(await vault.unlock(NEXT)).toEqual({ status: 'unlocked', key });
  });

  it('ändert nichts bei falschem aktuellem Passwort', async () => {
    const { vault } = setup();
    await vault.create(PASSWORD);
    expect(await vault.changePassword('falsches passwort', NEXT)).toBe('wrong-password');
    expect((await vault.unlock(PASSWORD)).status).toBe('unlocked');
  });
});

describe('Schutz vor Ausprobieren', () => {
  it('sperrt nach fünf Fehlversuchen auch das richtige Passwort', async () => {
    const { vault, clock } = setup();
    await vault.create(PASSWORD);
    await fail(vault, 5);
    expect(await vault.unlock(PASSWORD)).toEqual({ status: 'blocked', waitMs: 30_000 });
    clock.now += 30_000;
    expect((await vault.unlock(PASSWORD)).status).toBe('unlocked');
  });

  it('verlängert die Wartezeit und beginnt nach Erfolg von vorn', async () => {
    const { vault, clock } = setup();
    await vault.create(PASSWORD);
    await fail(vault, 5);
    for (const wait of [30_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000]) {
      expect(await vault.getWaitMs()).toBe(wait);
      clock.now += wait;
      await fail(vault, 1);
    }
    clock.now += 3_600_000;
    expect((await vault.unlock(PASSWORD)).status).toBe('unlocked');
    await fail(vault, 1);
    expect(await vault.getWaitMs()).toBe(0);
  });

  it('merkt sich Fehlversuche über einen Neustart hinweg', async () => {
    const { vault, storage, clock } = setup();
    await vault.create(PASSWORD);
    await fail(vault, 5);
    expect((await createVault(storage, () => clock.now).unlock(PASSWORD)).status).toBe('blocked');
  });

  it('lässt sich durch Zurückstellen der Uhr nicht umgehen', async () => {
    const { vault, clock } = setup();
    await vault.create(PASSWORD);
    await fail(vault, 5);
    clock.now -= 500_000;
    expect(await vault.getWaitMs()).toBe(30_000);
  });
});

describe('Biometrie', () => {
  it('gibt den Schlüssel erst nach dem Einschalten frei', async () => {
    const { vault } = setup();
    const key = await vault.create(PASSWORD);
    expect(await vault.unlockWithBiometrics()).toBeNull();
    await vault.enableBiometrics(key);
    expect(await vault.unlockWithBiometrics()).toEqual(key);
    await vault.disableBiometrics();
    expect(await vault.unlockWithBiometrics()).toBeNull();
  });

  it('schaltet sich ab, wenn das Gerät den Eintrag ungültig gemacht hat', async () => {
    const { vault, storage } = setup();
    await vault.enableBiometrics(await vault.create(PASSWORD));
    await storage.biometric.remove();
    expect(await vault.unlockWithBiometrics()).toBeNull();
    expect(await vault.isBiometricEnabled()).toBe(false);
  });
});
