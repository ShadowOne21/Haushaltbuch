jest.mock('@/security/secure-storage', () => ({
  secureStorage: require('@/security/memory-storage').createMemoryStorage({ biometrics: true }),
}));
jest.mock('@/database/driver', () => require('./test-driver').createTestDriver());
jest.mock('@/session/use-screen-protection', () => ({ useScreenProtection() {} }));
jest.mock('@/receipts/recognize', () => ({ recognizeLines: jest.fn(async () => []) }));
jest.mock('@/csv/files', () => ({
  pickCsvFile: jest.fn(),
  pickBackupFile: jest.fn(),
  pickTextFile: jest.fn(),
  saveFile: jest.fn(),
}));
jest.mock('@/notifications/system', () => ({
  requestPermission: jest.fn(async () => true),
  notifyNow: jest.fn(async () => {}),
  scheduleReminders: jest.fn(async () => {}),
}));
