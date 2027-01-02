import { createTestDatabase } from '../../jest/test-driver';
import { migrate, migrations } from './migrations';
import { createSettingsRepository } from './settings-repository';

const versionOf = (db: ReturnType<typeof createTestDatabase>) =>
  db.getFirstAsync('SELECT MAX(version) AS version FROM schema_migrations');

describe('Datenbankversionen', () => {
  it('wendet jede Änderung genau einmal an', async () => {
    const db = createTestDatabase();
    await migrate(db);
    await migrate(db);
    expect(await versionOf(db)).toEqual({ version: migrations.length });
  });

  it('ergänzt neue Änderungen und behält vorhandene Daten', async () => {
    const db = createTestDatabase();
    await migrate(db, ['CREATE TABLE a (x)']);
    await db.runAsync('INSERT INTO a VALUES (1)');
    await migrate(db, ['CREATE TABLE a (x)', 'ALTER TABLE a ADD COLUMN y']);
    expect(await db.getFirstAsync('SELECT * FROM a')).toEqual({ x: 1, y: null });
  });

  it('macht eine fehlgeschlagene Änderung vollständig rückgängig', async () => {
    const db = createTestDatabase();
    await expect(migrate(db, ['CREATE TABLE a (x); UNSINN;'])).rejects.toThrow();
    expect(await versionOf(db)).toEqual({ version: null });
    expect(
      await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'a'"),
    ).toBeNull();
  });

  it('öffnet keine Datenbank aus einer neueren App-Version', async () => {
    const db = createTestDatabase();
    await migrate(db, ['CREATE TABLE a (x)', 'CREATE TABLE b (x)']);
    await expect(migrate(db, ['CREATE TABLE a (x)'])).rejects.toThrow('neueren App-Version');
  });
});

describe('Einstellungen', () => {
  it('speichert die Sperrzeit und ignoriert ungültige Werte', async () => {
    const db = createTestDatabase();
    await migrate(db);
    const settings = createSettingsRepository(db);
    expect(await settings.getAutoLock()).toBe(60);
    await settings.setAutoLock(300);
    expect(await settings.getAutoLock()).toBe(300);
    await db.runAsync("UPDATE app_settings SET value = '999999'");
    expect(await settings.getAutoLock()).toBe(60);
  });
});
