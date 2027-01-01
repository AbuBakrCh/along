import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { useAction } from '@/use-action';

/**
 * What a screen shows from the server, looked up again each time the screen is
 * returned to. Undefined until it first arrives.
 */
export function useLoaded<Value>(load: () => Promise<Value>) {
  // Not useFocusEffect: it misses the Feed first opening, just after signing in.
  const focused = useIsFocused();
  const [value, setValue] = useState<Value>();
  const { error, run } = useAction();
  const reload = () => run(async () => setValue(await load()));

  useEffect(() => {
    if (focused) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the screen is returned to
  }, [focused]);

  return { value, error, reload };
}
