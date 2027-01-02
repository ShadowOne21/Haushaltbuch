import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { useSession } from '@/session/session-provider';

import { createChat, type Chat } from './chat';
import { rulesEngine } from './rules-engine';

const ChatContext = createContext<Chat | null>(null);

/** Der Verlauf überlebt den Wechsel zwischen Bildschirmen, aber nicht das Sperren. */
export function ChatProvider({ children }: { children: ReactNode }) {
  const [chat] = useState(() => createChat(rulesEngine));
  const unlocked = useSession().state.status === 'unlocked';

  useEffect(() => {
    if (!unlocked) chat.startNew();
  }, [chat, unlocked]);

  return <ChatContext value={chat}>{children}</ChatContext>;
}

export function useChat() {
  const chat = use(ChatContext);
  if (!chat) throw new Error('useChat braucht einen ChatProvider.');
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  return { chat, state };
}
