/** Die Browser-Vorschau zeigt keine Mitteilungen des Betriebssystems. */
export async function requestPermission(): Promise<boolean> {
  return false;
}
export async function notifyNow(): Promise<void> {}
export async function scheduleReminders(_dates: Date[]): Promise<void> {}
