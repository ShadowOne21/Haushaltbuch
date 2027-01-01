import type { Ledger } from '@/bookkeeping/use-ledger';
import { today } from '@/domain/date';

import { describeLedger } from './facts';
import { answerFromLedger } from './ledger-answers';
import { buildPrompt, findUnknownAmounts } from './prompt';
import { calculate, explain } from './rules';

export type ChatTurn = { role: 'user' | 'assistant'; text: string };

export type AssistantEngine = {
  /** Meldet neue Textstücke über onText und endet, sobald signal abbricht. */
  reply(
    history: ChatTurn[],
    options: {
      onText: (chunk: string) => void;
      /** Hinweis unter der Antwort. Ein neuer ersetzt den alten. */
      onNote: (note: string) => void;
      signal: AbortSignal;
    },
  ): Promise<void>;
};

export type PromptMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** Ein Sprachmodell auf dem Gerät. */
export type LanguageModel = {
  isReady(): boolean;
  complete(
    messages: PromptMessage[],
    options: { onText: (chunk: string) => void; signal: AbortSignal },
  ): Promise<void>;
};

const WORD_DELAY_MS = 18;
const AI_NOTE = 'Vom KI-Modell geschrieben. Es kann sich irren.';

/**
 * Rechenfragen und Summen beantwortet immer geprüfte Logik. Nur alles andere geht an das
 * KI-Modell, falls es geladen ist.
 */
export function createEngine(loadLedger: () => Promise<Ledger>, model: LanguageModel): AssistantEngine {
  return {
    async reply(history, { onText, onNote, signal }) {
      const questions = history.filter(({ role }) => role === 'user').map(({ text }) => text);
      const day = today();

      async function write(text: string) {
        for (const word of text.split(/(?<=\s)/)) {
          if (signal.aborted) return;
          onText(word);
          await new Promise((resolve) => setTimeout(resolve, WORD_DELAY_MS));
        }
      }

      const calculated = calculate(questions);
      if (calculated) return write(calculated);

      const ledger = await loadLedger();
      const exact = answerFromLedger(questions, ledger, day);
      if (exact) return write(exact);
      if (!model.isReady()) return write(explain(questions[questions.length - 1]));

      const facts = describeLedger(ledger, day);
      let text = '';
      onNote(AI_NOTE);
      await model.complete(buildPrompt(facts, history), {
        signal,
        onText(chunk) {
          text += chunk;
          onText(chunk);
        },
      });
      const unknown = findUnknownAmounts(text, [facts, ...questions]);
      if (unknown.length > 0) {
        onNote(
          `${AI_NOTE} Nicht in deinen Daten gefunden: ${unknown.join(', ')}. Bitte rechne das selbst nach.`,
        );
      }
    },
  };
}
