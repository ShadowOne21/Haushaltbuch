import type { AssistantEngine, ChatTurn } from './engine';

export type ChatMessage = ChatTurn & { id: number; failed?: boolean; note?: string };
export type ChatState = { messages: ChatMessage[]; answering: boolean };

const EMPTY: ChatState = { messages: [], answering: false };

/** Hält den Verlauf nur im Arbeitsspeicher und fragt die Engine. */
export function createChat(engine: AssistantEngine) {
  let state = EMPTY;
  let running: AbortController | null = null;
  let nextId = 1;
  const listeners = new Set<() => void>();

  function set(next: ChatState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function stop() {
    running?.abort();
    running = null;
    if (state.answering) set({ ...state, answering: false });
  }

  async function send(input: string) {
    const text = input.trim();
    if (text === '' || state.answering) return;

    const controller = new AbortController();
    running = controller;
    const messages: ChatMessage[] = [...state.messages, { id: nextId++, role: 'user', text }];
    const reply: ChatMessage = { id: nextId++, role: 'assistant', text: '' };
    set({ messages: [...messages, reply], answering: true });

    let received = '';
    let note: string | undefined;
    let failed = false;
    try {
      await engine.reply(
        messages.map(({ role, text: turn }) => ({ role, text: turn })),
        {
          signal: controller.signal,
          onText(chunk) {
            if (controller.signal.aborted) return;
            received += chunk;
            set({ messages: [...messages, { ...reply, text: received, note }], answering: true });
          },
          onNote(next) {
            note = next;
          },
        },
      );
    } catch {
      failed = true;
    }
    if (controller.signal.aborted) return;
    running = null;
    set({ messages: [...messages, { ...reply, text: received, note, failed }], answering: false });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    send,
    stop,
    startNew() {
      stop();
      set(EMPTY);
    },
  };
}

export type Chat = ReturnType<typeof createChat>;
