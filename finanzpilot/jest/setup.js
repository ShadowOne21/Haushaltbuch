jest.mock('@/security/secure-storage', () => ({
  secureStorage: require('@/security/memory-storage').createMemoryStorage({ biometrics: true }),
}));
jest.mock('@/database/driver', () => require('./test-driver').createTestDriver());
jest.mock('@/session/use-screen-protection', () => ({ useScreenProtection() {} }));
jest.mock('@/receipts/recognize', () => ({ recognizeLines: jest.fn(async () => []) }));
jest.mock('@/csv/files', () => ({ pickCsvFile: jest.fn(), saveCsvFile: jest.fn() }));
