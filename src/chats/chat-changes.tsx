import { useIsFocused } from 'expo-router';
import { createContext, use, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { usePersonId } from '@/auth/session';
import { useMyProfile } from '@/profile/my-profile';
import { listenForChanges } from '@/server/operations';

/** Changes can be missed without the phone knowing, such as when the server restarts. */
const checkAnyway = 30_000;

/** Told which Ask's chat changed, or nothing if any of them could have. */
type Listener = (askId?: string) => void;

const ListenersContext = createContext<Set<Listener>>(new Set());

/**
 * Listens for changes to the person's chats while they're signed in, for useChatChanges, and to
 * whether they may use Along.
 */
export function ChatChangesProvider({ children }: { children: ReactNode }) {
  const personId = usePersonId();
  const { checkAccess } = useMyProfile();
  const [listeners] = useState(() => new Set<Listener>());
  const onAccessChange = useEffectEvent(checkAccess);

  useEffect(() => {
    if (!personId) return;
    return listenForChanges(
      personId,
      (askId) => listeners.forEach((listener) => listener(askId)),
      () => onAccessChange(),
    );
  }, [personId, listeners]);

  return <ListenersContext value={listeners}>{children}</ListenersContext>;
}

/**
 * Runs something when a chat changes, or only one Ask's chat if it's given, and every so often in
 * case a change was missed, while the person is looking at the screen. Use it along with useOnReturn, which covers coming back to it.
 */
export function useChatChanges(run: () => void, onlyAskId?: string) {
  const listeners = use(ListenersContext);
  const focused = useIsFocused();
  const onChange = useEffectEvent((askId?: string) => {
    if (AppState.currentState !== 'active') return;
    if (!askId || !onlyAskId || askId === onlyAskId) run();
  });

  useEffect(() => {
    if (!focused) return;
    const listener: Listener = (askId) => onChange(askId);
    listeners.add(listener);
    const timer = setInterval(listener, checkAnyway);
    return () => {
      listeners.delete(listener);
      clearInterval(timer);
    };
  }, [focused, listeners]);
}

/** Gives a way to tell whichever screen is showing that a chat changed on this phone. */
export function useSayChatChanged() {
  const listeners = use(ListenersContext);
  return (askId: string) => listeners.forEach((listener) => listener(askId));
}
