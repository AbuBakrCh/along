import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/** What the screen that's showing runs when it's returned to. */
const showing = new Set<() => void>();

/** Has the screen that's showing look everything up again, as if it had just been returned to. */
export const refreshShowing = () => showing.forEach((run) => run());

/**
 * Runs something each time the screen or the app is returned to, including when
 * the screen first opens, and when what it's `about` changes.
 */
export function useOnReturn(run: () => void, about?: unknown) {
  // Not useFocusEffect: it misses the Feed first opening, just after signing in.
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    run();
    showing.add(run);
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => {
      showing.delete(run);
      returns.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not each time `run` is made anew
  }, [focused, about]);
}
