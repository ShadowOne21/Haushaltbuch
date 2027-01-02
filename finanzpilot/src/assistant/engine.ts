export type ChatTurn = { role: 'user' | 'assistant'; text: string };

/**
 * Beantwortet einen Chat. Hier dockt später ein KI-Modell an; Oberfläche und
 * Verlauf bleiben dabei gleich.
 */
export type AssistantEngine = {
  /** Meldet neue Textstücke über onText und endet, sobald signal abbricht. */
  reply(
    history: ChatTurn[],
    options: { onText: (chunk: string) => void; signal: AbortSignal },
  ): Promise<void>;
};
