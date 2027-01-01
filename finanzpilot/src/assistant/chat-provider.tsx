import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { loadLedger } from '@/bookkeeping/use-ledger';
import { useSession } from '@/session/session-provider';

import { createChat, type Chat } from './chat';
import { createEngine } from './engine';
import { languageModel } from './model/language-model';

const ChatContext = createContext<Chat | null>(null);

/** Der Verlauf überlebt den Wechsel zwischen Bildschirmen, aber nicht das Sperren. */
export function ChatProvider({ children }: { children: ReactNode }) {
  const { session, state } = useSession();
  const [chat] = useState(() => createChat(createEngine(() => loadLedger(session), languageModel)));
  const unlocked = state.status === 'unlocked';

  useEffect(() => {
    if (unlocked) return;
    chat.startNew();
    void languageModel.unload();
  }, [chat, unlocked]);

  return <ChatContext value={chat}>{children}</ChatContext>;
}

export function useChat() {
  const chat = use(ChatContext);
  if (!chat) throw new Error('useChat braucht einen ChatProvider.');
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  return { chat, state };
}

export function useModelState() {
  return useSyncExternalStore(languageModel.subscribe, languageModel.getState);
}
