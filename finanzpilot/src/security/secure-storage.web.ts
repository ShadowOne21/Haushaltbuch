import { createMemoryStorage } from './memory-storage';

/** Die Browser-Vorschau vergisst beim Neuladen alles, damit dort keine echten Daten landen. */
export const secureStorage = createMemoryStorage();
