import { useState } from 'react';
import { useAction } from '@/use-action';
import { useOnReturn } from '@/use-on-return';

/**
 * What a screen shows from the server, looked up again each time the screen or
 * the app is returned to. Undefined until it first arrives.
 */
export function useLoaded<Value>(load: () => Promise<Value>) {
  const [value, setValue] = useState<Value>();
  const { error, run } = useAction();
  const reload = () => run(async () => setValue(await load()));
  useOnReturn(reload);

  return { value, error, reload };
}
