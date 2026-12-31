import type { AssistantEngine } from './engine';
import { answer } from './rules';

const WORD_DELAY_MS = 18;

/** Antwortet ohne KI-Modell nach festen Regeln und gibt den Text wortweise aus. */
export const rulesEngine: AssistantEngine = {
  async reply(history, { onText, signal }) {
    const questions = history.filter(({ role }) => role === 'user').map(({ text }) => text);
    for (const word of answer(questions).split(/(?<=\s)/)) {
      if (signal.aborted) return;
      onText(word);
      await new Promise((resolve) => setTimeout(resolve, WORD_DELAY_MS));
    }
  },
};
