import type { SecureStorage } from './secure-storage';

/** Flüchtiger Speicher für die Browser-Vorschau und für Tests. */
export function createMemoryStorage({ biometrics = false } = {}): SecureStorage {
  const entries = new Map<string, string>();
  let biometricEntry: string | null = null;
  return {
    get: async (name) => entries.get(name) ?? null,
    set: async (name, value) => void entries.set(name, value),
    remove: async (name) => void entries.delete(name),
    biometric: {
      isAvailable: () => biometrics,
      get: async () => biometricEntry,
      set: async (value) => void (biometricEntry = value),
      remove: async () => void (biometricEntry = null),
    },
  };
}
