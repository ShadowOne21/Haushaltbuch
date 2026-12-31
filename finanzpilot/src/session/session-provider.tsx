import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';

import * as driver from '@/database/driver';
import { secureStorage } from '@/security/secure-storage';
import { createVault } from '@/security/vault';

import { createSession, type Session } from './session';

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session] = useState(() => createSession(createVault(secureStorage), driver));

  useEffect(() => {
    void session.start();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') void session.enterBackground();
      if (next === 'active') void session.enterForeground();
    });
    return () => subscription.remove();
  }, [session]);

  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession() {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession braucht einen SessionProvider.');
  const state = useSyncExternalStore(session.subscribe, session.getState);
  return { session, state };
}
