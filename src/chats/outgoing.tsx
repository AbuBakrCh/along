import { createContext, use, useState, type ReactNode } from 'react';
import { usePersonId } from '@/auth/session';

/** A message the person has sent that isn't among a chat's loaded ones yet. */
export type Outgoing = {
  id: string;
  text: string;
  state: 'sending' | 'sent' | 'failed';
  /** Why it failed. */
  error?: string;
};

type ByChat = Record<string, Outgoing[]>;
type Change = (change: (all: Outgoing[]) => Outgoing[]) => void;

const OutgoingContext = createContext<{
  byChat: ByChat;
  setByChat: (change: (all: ByChat) => ByChat) => void;
}>({ byChat: {}, setByChat: () => {} });

/** Keeps messages on their way while the app is open, so leaving a chat can't lose one that fails. */
export function OutgoingProvider({ children }: { children: ReactNode }) {
  const [byChat, setByChat] = useState<ByChat>({});
  return <OutgoingContext value={{ byChat, setByChat }}>{children}</OutgoingContext>;
}

/** The person's messages on their way to an Ask's chat, oldest first, and a way to change them. */
export function useOutgoing(askId: string): [Outgoing[], Change] {
  const { byChat, setByChat } = use(OutgoingContext);
  // So that nobody else who signs in on this phone gets them.
  const key = `${usePersonId()} ${askId}`;
  return [
    byChat[key] ?? [],
    (change) => setByChat((all) => ({ ...all, [key]: change(all[key] ?? []) })),
  ];
}
