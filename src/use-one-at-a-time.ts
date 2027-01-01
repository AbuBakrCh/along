import { useRef } from 'react';

/**
 * Runs something that looks things up, but never twice at once. If it's asked for while it's
 * running, it finishes, then runs once more, as things may have changed since it started. So what
 * it finds arrives in order, however often it's asked for. Gives a promise for the last run.
 */
export function useOneAtATime() {
  const running = useRef<Promise<void>>(undefined);
  const next = useRef<() => Promise<void>>(undefined);

  async function runUntilDone() {
    let failure: { cause: unknown } | undefined;
    while (next.current) {
      const lookUp = next.current;
      next.current = undefined;
      failure = undefined;
      try {
        await lookUp();
      } catch (cause) {
        failure = { cause };
      }
    }
    running.current = undefined;
    if (failure) throw failure.cause;
  }

  return (lookUp: () => Promise<void>) => {
    next.current = lookUp;
    running.current ??= runUntilDone();
    return running.current;
  };
}
