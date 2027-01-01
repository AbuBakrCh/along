import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { server } from '@/server/client';

type SessionStatus = 'loading' | 'signed-in' | 'signed-out';

const SessionContext = createContext<SessionStatus>('loading');

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');

  useEffect(() => {
    // Also fires once at the start, with the sign-in saved on this phone if any.
    const { data } = server.auth.onAuthStateChange((_event, session) => {
      setStatus(session ? 'signed-in' : 'signed-out');
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext value={status}>{children}</SessionContext>;
}

export const useSessionStatus = () => use(SessionContext);
