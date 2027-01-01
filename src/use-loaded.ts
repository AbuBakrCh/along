import { useRef, useState } from 'react';
import { useAction } from '@/use-action';
import { useOnReturn } from '@/use-on-return';

/**
 * What a screen shows from the server, looked up again each time the screen or
 * the app is returned to. Undefined until it first arrives.
 */
export function useLoaded<Value>(load: () => Promise<Value>) {
  const [value, setValue] = useState<Value>();
  const { error, run } = useAction();
  const lastLoad = useRef(0);
  const reload = () =>
    run(async () => {
      const thisLoad = ++lastLoad.current;
      const loaded = await load();
      // Unless something newer has been asked for since.
      if (thisLoad === lastLoad.current) setValue(loaded);
    });
  useOnReturn(reload);

  return { value, error, reload };
}
