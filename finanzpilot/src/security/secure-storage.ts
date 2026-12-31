import * as SecureStore from 'expo-secure-store';

/** Schlüsselbund (iOS) und Keystore (Android). Einträge verlassen das Gerät nicht. */
const options: SecureStore.SecureStoreOptions = {
  keychainService: 'finanzpilot',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const biometricOptions: SecureStore.SecureStoreOptions = {
  ...options,
  keychainService: 'finanzpilot-biometrie',
  requireAuthentication: true,
  authenticationPrompt: 'FinanzPilot entsperren',
};

const BIOMETRIC_KEY = 'database-key';

export const secureStorage = {
  get: (name: string) => SecureStore.getItemAsync(name, options),
  set: (name: string, value: string) => SecureStore.setItemAsync(name, value, options),
  remove: (name: string) => SecureStore.deleteItemAsync(name, options),

  /** Nur mit starker Biometrie lesbar; eine neue Biometrie macht den Eintrag ungültig. */
  biometric: {
    isAvailable: () => SecureStore.canUseBiometricAuthentication(),
    get: () => SecureStore.getItemAsync(BIOMETRIC_KEY, biometricOptions),
    set: (value: string) => SecureStore.setItemAsync(BIOMETRIC_KEY, value, biometricOptions),
    remove: () => SecureStore.deleteItemAsync(BIOMETRIC_KEY, biometricOptions),
  },
};

export type SecureStorage = typeof secureStorage;
