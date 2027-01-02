/**
 * Gemma 4 E2B von Google (Apache-2.0), auf 4 Bit verkleinert. Die Adresse nennt einen festen
 * Stand, damit Größe und Prüfsumme immer dazu passen.
 */
export const modelInfo = {
  name: 'Gemma 4 E2B',
  fileName: 'gemma-4-e2b-675cff42.gguf',
  url: 'https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf',
  bytes: 3_349_516_256,
  sizeLabel: '3,3 GB',
  sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
  /** Geräte mit "6 GB" melden etwas weniger. Darunter würde das System die App beenden. */
  minMemoryBytes: 5_000_000_000,
};
