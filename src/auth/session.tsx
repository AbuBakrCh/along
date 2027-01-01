import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { server } from '@/server/client';

/** The id of whoever is signed in, null if nobody is, or undefined until that's known. */
type PersonId = string | null | undefined;

const SessionContext = createContext<PersonId>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [personId, setPersonId] = useState<PersonId>();

  useEffect(() => {
    // Also fires once at the start, with the sign-in saved on this phone if any.
    const { data } = server.auth.onAuthStateChange((_event, session) => {
      setPersonId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext value={personId}>{children}</SessionContext>;
}

export const usePersonId = () => use(SessionContext);
